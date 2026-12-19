"""Taking part in a study. No account: whoever holds the study's link can take part.

GET  /api/v1/study-links/{token}                what the study asks, and how far one has got
POST /api/v1/study-links/{token}/participants   agree to the consent text and join
POST /api/v1/study-links/{token}/attempts       open a task: its address with a one-time code
POST /api/v1/study-links/{token}/attempts/{id}/tab-closed   the task's tab was closed

Joining answers a participant token, which the study page keeps and sends back in the
X-BL-Participant header. Neither it nor the study's link ever goes to the site under
test. That site only gets the code, which the recorder takes out of the address before it
records anything and exchanges for the attempt (POST /ingest/v1/attempts/redeem).
"""

import hashlib
import secrets
import uuid
from collections.abc import Callable
from datetime import timedelta
from typing import Annotated, Literal
from urllib.parse import urlsplit, urlunsplit

from fastapi import APIRouter, Depends, Header, Request
from pydantic import BaseModel, Field
from sqlalchemy import delete, func, select, update
from sqlalchemy.orm import Session

from app.auth import AttemptLimiter, AuthError, Db, client_address, token_hash, too_many_attempts
from app.collab import new_id, now
from app.models import Participant, Project, Study, StudyTask, Task, TaskAttempt, TaskVersion
from app.ratelimit import RateLimiter, get_rate_limiter
from app.session_lifecycle import get_enqueue_evaluation
from app.study_tasks import AssignedTask, assigned_tasks, fix_versions, starts_on_allowed_site

router = APIRouter(prefix="/api/v1/study-links/{token}", tags=["participants"])

CODE_PARAMETER = "bl_code"
# Long enough for a slow page; the code is used as soon as the page opens.
CODE_LIFETIME = timedelta(minutes=10)
# Ends the participant chose or ran into. One that merely stopped can be started again.
FINAL_REASONS = ("done", "gave_up", "time_limit")

Limiter = Annotated[RateLimiter, Depends(get_rate_limiter)]
ParticipantToken = Annotated[str | None, Header(alias="X-BL-Participant")]


class StudyStep(BaseModel):
    id: str
    title: str
    instructions: str
    time_limit_seconds: int | None
    # todo | running | finished. Never whether it went well: that could steer the next task.
    state: Literal["todo", "running", "finished"]


class StudyInvitation(BaseModel):
    name: str
    consent_text: str
    # Sent back on joining, so people agree to the text they read.
    consent_version: str
    # Whether the participant token sent along belongs to this study.
    joined: bool
    tasks: list[StudyStep]


class JoinRequest(BaseModel):
    consent_version: str


class Joined(BaseModel):
    participant_token: str


class StartRequest(BaseModel):
    task_id: str


class Started(BaseModel):
    # The task's start address, with the one-time code.
    start_url: str
    # What tab-closed takes.
    attempt_id: str


class TabClosed(BaseModel):
    # Milliseconds since 1970, by the participant's clock like the recording's own times.
    closed_at_ms: int = Field(ge=0, lt=10**14)


def _study(db: Session, limiter: RateLimiter, token: str, lock: bool = False) -> Study:
    query = select(Study).where(Study.link_token == token)
    study = db.scalar(query.with_for_update() if lock else query)
    if study is None or study.status == "draft":
        raise AuthError(404, "STUDY_LINK_INVALID", "This study link is not valid.")
    if not limiter.allow(f"study:{study.id}"):
        raise too_many_attempts()
    return study


def _participant(db: Session, study: Study, token: str | None) -> Participant | None:
    if not token:
        return None
    return db.scalar(
        select(Participant).where(
            Participant.token_hash == token_hash(token), Participant.study_id == study.id
        )
    )


def _check_open(study: Study) -> None:
    if study.status != "open":
        raise AuthError(409, "STUDY_CLOSED", "This study is not taking participants any more.")


def _check_recorded(db: Session, study: Study, tasks: list[AssignedTask]) -> None:
    """Nobody is sent to a site that is not the project's: nothing there would be recorded."""
    project = db.get_one(Project, study.project_id)
    if not all(starts_on_allowed_site(project, task.version) for task in tasks):
        raise AuthError(
            409,
            "STUDY_UNAVAILABLE",
            "This study cannot be used right now. Please tell the person who sent you the link.",
        )


def _consent_version(study: Study) -> str:
    return hashlib.sha256(study.consent_text.encode()).hexdigest()[:16]


def _ended_reasons(db: Session, participant: Participant) -> dict[str, list[str | None]]:
    """How the participant's attempts at each task ended; None while one runs."""
    found: dict[str, list[str | None]] = {}
    for task_id, reason in db.execute(
        select(TaskVersion.task_id, TaskAttempt.end_reason)
        .join(TaskAttempt, TaskAttempt.task_version_id == TaskVersion.id)
        .where(TaskAttempt.participant_id == participant.id)
    ):
        found.setdefault(task_id, []).append(reason)
    return found


def _state(reasons: list[str | None]) -> Literal["todo", "running", "finished"]:
    if any(reason in FINAL_REASONS for reason in reasons):
        return "finished"
    return "running" if None in reasons else "todo"


def _with_code(start_url: str, code: str) -> str:
    parts = urlsplit(start_url)
    query = f"{parts.query}&" if parts.query else ""
    return urlunsplit(parts._replace(query=f"{query}{CODE_PARAMETER}={code}"))


@router.get("", response_model=StudyInvitation, operation_id="getStudyInvitation")
def get_study_invitation(
    token: str, db: Db, limiter: Limiter, participant_token: ParticipantToken = None
) -> StudyInvitation:
    study = _study(db, limiter, token)
    participant = _participant(db, study, participant_token)
    if participant is None:
        _check_open(study)
    reasons = _ended_reasons(db, participant) if participant else {}
    return StudyInvitation(
        name=study.name,
        consent_text=study.consent_text,
        consent_version=_consent_version(study),
        joined=participant is not None,
        tasks=[
            StudyStep(
                id=task.task_id,
                title=task.title,
                instructions=task.version.instructions,
                time_limit_seconds=task.version.time_limit_seconds,
                state=_state(reasons.get(task.task_id, [])),
            )
            for task in assigned_tasks(db, study.id)
        ],
    )


@router.post("/participants", response_model=Joined, status_code=201, operation_id="joinStudy")
def join_study(
    token: str,
    body: JoinRequest,
    request: Request,
    db: Db,
    limiter: Limiter,
    attempts: AttemptLimiter,
) -> Joined:
    if not attempts.allow_client(client_address(request)):
        raise too_many_attempts()
    # Locked like an edit of the study is, so the text cannot change under the answer.
    study = _study(db, limiter, token, lock=True)
    _check_open(study)
    if body.consent_version != _consent_version(study):
        raise AuthError(
            409, "CONSENT_CHANGED", "The consent text has just changed. Please read it again."
        )
    tasks = assigned_tasks(db, study.id)
    _check_recorded(db, study, tasks)
    # From the first participant on, everyone gets these.
    fix_versions(db, study.id, tasks)
    secret = secrets.token_urlsafe(32)
    db.add(
        Participant(
            id=new_id(),
            project_id=study.project_id,
            study_id=study.id,
            token_hash=token_hash(secret),
            consented_at=now(),
        )
    )
    db.commit()
    return Joined(participant_token=secret)


@router.post("/attempts", response_model=Started, status_code=201, operation_id="startStudyTask")
def start_study_task(
    token: str,
    body: StartRequest,
    db: Db,
    limiter: Limiter,
    participant_token: ParticipantToken = None,
) -> Started:
    study = _study(db, limiter, token)
    participant = _participant(db, study, participant_token)
    if participant is None:
        raise AuthError(403, "NOT_A_PARTICIPANT", "Agree to take part before starting a task.")
    _check_open(study)
    task = next((t for t in assigned_tasks(db, study.id) if t.task_id == body.task_id), None)
    if task is None:
        raise AuthError(404, "TASK_NOT_FOUND", "This task is not part of the study.")
    if _state(_ended_reasons(db, participant).get(body.task_id, [])) == "finished":
        raise AuthError(409, "TASK_FINISHED", "You have already finished this task.")
    # The project's sites may have changed since they joined.
    _check_recorded(db, study, [task])
    # Opened before but never recorded: this start takes its place.
    db.execute(
        delete(TaskAttempt).where(
            TaskAttempt.participant_id == participant.id,
            TaskAttempt.session_id.is_(None),
            TaskAttempt.task_version_id.in_(
                select(TaskVersion.id).where(TaskVersion.task_id == body.task_id)
            ),
        )
    )
    code = secrets.token_urlsafe(24)
    moment = now()
    attempt_id = new_id()
    db.add(
        TaskAttempt(
            id=attempt_id,
            project_id=study.project_id,
            task_version_id=task.version.id,
            study_id=study.id,
            participant_id=participant.id,
            started_at=moment,
            code_hash=token_hash(code),
            code_expires_at=moment + CODE_LIFETIME,
        )
    )
    db.commit()
    return Started(start_url=_with_code(task.version.start_url, code), attempt_id=attempt_id)


@router.post("/attempts/{attempt_id}/tab-closed", status_code=204, operation_id="reportTabClosed")
def report_tab_closed(
    token: str,
    attempt_id: str,
    body: TabClosed,
    db: Db,
    limiter: Limiter,
    evaluate: Annotated[Callable[[str], None], Depends(get_enqueue_evaluation)],
    participant_token: ParticipantToken = None,
) -> None:
    """The study page saw that the task's tab is closed. The recorder cannot tell that from a
    reload, so this is what confirms that someone left; see app/attempts.py."""
    study = _study(db, limiter, token)
    participant = _participant(db, study, participant_token)
    if participant is None:
        raise AuthError(403, "NOT_A_PARTICIPANT", "Agree to take part before starting a task.")
    attempt = db.get(TaskAttempt, attempt_id)
    if attempt is None or attempt.participant_id != participant.id:
        raise AuthError(404, "ATTEMPT_NOT_FOUND", "There is no such attempt.")
    attempt.tab_closed_ms = body.closed_at_ms
    session_id, ended = attempt.session_id, attempt.end_reason is not None
    db.commit()
    # Usually it is still open. A report that was delayed can change its result.
    if session_id and ended:
        evaluate(session_id)


def redeem_code(
    db: Session, project_id: uuid.UUID, code: str
) -> tuple[TaskAttempt, TaskVersion, str] | None:
    """The attempt a code stands for, what it asks and its task's title, once. None if the
    code is unknown, used or too old."""
    redeemed = db.execute(
        update(TaskAttempt)
        .where(
            TaskAttempt.code_hash == token_hash(code),
            TaskAttempt.project_id == project_id,
            TaskAttempt.code_expires_at > now(),
        )
        .values(code_hash=None, code_expires_at=None)
        .returning(TaskAttempt.id)
        .execution_options(synchronize_session=False)
    ).scalar_one_or_none()
    if redeemed is None:
        return None
    row = db.execute(
        select(TaskAttempt, TaskVersion, func.coalesce(StudyTask.title, Task.title))
        .join(TaskVersion, TaskVersion.id == TaskAttempt.task_version_id)
        .join(Task, Task.id == TaskVersion.task_id)
        .outerjoin(
            StudyTask,
            (StudyTask.study_id == TaskAttempt.study_id) & (StudyTask.task_id == Task.id),
        )
        .where(TaskAttempt.id == redeemed)
    ).one()
    db.commit()
    return row[0], row[1], row[2]
