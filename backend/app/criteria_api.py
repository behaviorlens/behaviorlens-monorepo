"""Writing a task's criteria from a recorded session.

GET    .../sessions/{session_id}/recorded-rules   rules the recording meets, to choose from
POST   .../sessions/{session_id}/try-criteria     what criteria would say about it

(All under /api/v1/projects/{project_ref}.)

Neither stores anything: trying criteria never changes a task or an attempt's result.
"""

from typing import Annotated, Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.attempts import is_confirmed_complete, seems_complete
from app.auth import AuthError, Db, MemberProject
from app.collab import ProjectSession
from app.config import get_settings
from app.criteria import Criteria, CustomEvent, InteractionOccurred, PropertyMatch, UrlMatches
from app.evaluations import checks_of, evidence_of, load_batches
from app.evaluator import (
    Evaluation,
    Outcome,
    Recording,
    describe,
    evaluate,
    evaluate_visit,
    recorded_rules,
)
from app.ingest import REPLAY_TOO_LARGE_CODE
from app.models import RecordedSession, Task, TaskAttempt, TaskVersion
from app.storage import ObjectStore, get_object_store
from app.studies_api import CheckOut

router = APIRouter(prefix="/api/v1/projects/{project_ref}", tags=["studies"])

Store = Annotated[ObjectStore, Depends(get_object_store)]

# More than anyone would scroll through.
MAX_RULES = 500


class RecordedRule(BaseModel):
    rule: Annotated[UrlMatches | InteractionOccurred | CustomEvent, Field(discriminator="type")]
    description: str
    # What the element was called, such as "Add to cart". Null when it had no name.
    element: str | None
    # What the site reported with a custom event. Left out of `rule`, to be added as needed.
    properties: list[PropertyMatch]
    # Where the replay first shows it.
    replay_time_ms: int


class RecordedRuleList(BaseModel):
    total: int
    items: list[RecordedRule]


class TryCriteria(BaseModel):
    success_criteria: Criteria
    failure_criteria: Criteria | None = None
    time_limit_seconds: int | None = Field(default=None, ge=10, le=7200)


class Trial(BaseModel):
    # The attempt it is about; null for a visit without one, taken as a whole.
    attempt_id: str | None
    task_title: str | None
    outcome: Outcome
    reason: str
    recording_complete: bool
    checks: list[CheckOut]


class TrialList(BaseModel):
    # attempts: the session's ended attempts; visit: it has none, so the whole visit.
    scope: Literal["attempts", "visit"]
    items: list[Trial]


def _batches(db: Db, store: ObjectStore, session: RecordedSession):
    if session.status == "expired":
        raise AuthError(
            409, "RECORDING_EXPIRED", "This session's recording is no longer kept. Choose another."
        )
    if session.byte_size > get_settings().max_replay_bytes:
        raise AuthError(413, REPLAY_TOO_LARGE_CODE, "This recording is too large. Choose another.")
    return load_batches(db, store, session.id)


@router.get(
    "/sessions/{session_id}/recorded-rules",
    response_model=RecordedRuleList,
    operation_id="listRecordedRules",
)
def list_recorded_rules(session: ProjectSession, db: Db, store: Store) -> RecordedRuleList:
    """The pages, interactions and site events of a recording, as rules it meets. Each
    different one once, where it first happened."""
    found = recorded_rules(_batches(db, store, session))
    items = []
    for rule, element, moment in found[:MAX_RULES]:
        properties: list[PropertyMatch] = []
        if isinstance(rule, CustomEvent):
            properties = rule.properties
            rule = CustomEvent(type="custom_event", name=rule.name)
        items.append(
            RecordedRule(
                rule=rule,
                description=describe(rule),
                element=element,
                properties=properties,
                replay_time_ms=evidence_of(moment, session)["replay_time_ms"],
            )
        )
    return RecordedRuleList(total=len(found), items=items)


@router.post(
    "/sessions/{session_id}/try-criteria", response_model=TrialList, operation_id="tryCriteria"
)
def try_criteria(
    body: TryCriteria, project: MemberProject, session: ProjectSession, db: Db, store: Store
) -> TrialList:
    def trial(result: Evaluation, attempt_id: str | None, title: str | None) -> Trial:
        return Trial(
            attempt_id=attempt_id,
            task_title=title,
            outcome=result.outcome,
            reason=result.reason,
            recording_complete=result.complete,
            checks=[CheckOut.model_validate(check) for check in checks_of(result, session)],
        )

    attempts = db.execute(
        select(TaskAttempt.id, TaskAttempt.end_reason, Task.title)
        .join(TaskVersion, TaskVersion.id == TaskAttempt.task_version_id)
        .join(Task, Task.id == TaskVersion.task_id)
        .where(
            TaskAttempt.project_id == project.id,
            TaskAttempt.session_id == session.id,
            TaskAttempt.end_reason.is_not(None),
        )
        .order_by(TaskAttempt.started_at, TaskAttempt.id)
    ).all()
    # An attempt gets the answer that grading it would give.
    complete = is_confirmed_complete if attempts else seems_complete
    recording = Recording(_batches(db, store, session), complete(db, session))
    asked = (body.success_criteria, body.failure_criteria, body.time_limit_seconds, recording)
    if not attempts:
        return TrialList(scope="visit", items=[trial(evaluate_visit(*asked), None, None)])
    return TrialList(
        scope="attempts",
        items=[
            trial(evaluate(*asked, attempt_id, end_reason or ""), attempt_id, title)
            for attempt_id, end_reason, title in attempts
        ],
    )
