"""Tasks, the studies that give them to people, and attempts at them.

GET    .../tasks                      the project's tasks, newest first
POST   .../tasks                      create one
GET    .../tasks/{task_id}            one task, at its current version
PUT    .../tasks/{task_id}            replace it; a changed definition is a new version
DELETE .../tasks/{task_id}            delete a task nothing uses
GET    .../tasks/{task_id}/versions   every version, newest first
GET    .../studies                    the project's studies, newest first
POST   .../studies                    create one, as a draft
GET    .../studies/{study_id}         one study
PUT    .../studies/{study_id}         replace it, open it or close it
DELETE .../studies/{study_id}         delete a study nobody has taken part in
GET    .../attempts                   attempts with their results, newest first
GET    .../attempts/{attempt_id}/evaluations   every result an attempt has had

(All under /api/v1/projects/{project_ref}.)

Attempts are read-only here: they come from recordings. The criteria format is in
app/criteria.py.
"""

import json
from collections.abc import Iterable
from typing import Annotated, Any, Literal, cast

from fastapi import APIRouter, Query, Response
from pydantic import BaseModel, Field, StringConstraints, field_validator
from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, aliased

from app.auth import AuthError, CurrentUser, Db, MemberProject
from app.collab import iso, new_id, now, username_of, users_by_id
from app.criteria import Criteria
from app.evaluations import latest_evaluation_ids
from app.evaluator import Outcome
from app.models import (
    Participant,
    Project,
    RecordedSession,
    SessionSignal,
    Study,
    StudyTask,
    Task,
    TaskAttempt,
    TaskEvaluation,
    TaskVersion,
    User,
)
from app.projects_api import origin_of
from app.signals import SignalKind
from app.study_tasks import assigned_tasks, starts_on_allowed_site

router = APIRouter(prefix="/api/v1/projects/{project_ref}", tags=["studies"])

StudyStatus = Literal["draft", "open", "closed"]

Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
Limit = Annotated[int, Query(ge=1, le=200)]
Offset = Annotated[int, Query(ge=0)]


class TaskBody(BaseModel):
    title: Title
    instructions: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=5000)
    ]
    start_url: str = Field(max_length=2048)
    success_criteria: Criteria
    failure_criteria: Criteria | None = None
    time_limit_seconds: int | None = Field(default=None, ge=10, le=7200)

    @field_validator("start_url")
    @classmethod
    def _start_url(cls, value: str) -> str:
        origin_of(value)
        return value.strip()


class TaskDefinition(BaseModel):
    """What an attempt is given and graded against."""

    version: int
    instructions: str
    start_url: str
    success_criteria: Criteria
    failure_criteria: Criteria | None
    time_limit_seconds: int | None


class TaskOut(TaskDefinition):
    id: str
    title: str
    created_by: str
    created_at: str
    updated_at: str


class TaskList(BaseModel):
    total: int
    items: list[TaskOut]


class TaskVersionOut(TaskDefinition):
    created_by: str
    created_at: str


class TaskVersionList(BaseModel):
    total: int
    items: list[TaskVersionOut]


class StudyCreate(BaseModel):
    name: Title
    consent_text: Annotated[str, StringConstraints(strip_whitespace=True, max_length=20_000)] = ""
    # In the order participants get them.
    task_ids: list[str] = Field(default_factory=list, max_length=20)


class StudyUpdate(StudyCreate):
    status: StudyStatus


class StudyOut(BaseModel):
    id: str
    name: str
    consent_text: str
    status: str
    # The participants' link is the dashboard's /study/<link_token>.
    link_token: str
    task_ids: list[str]
    # The version of each task that participants get, in the same order. Null until someone
    # takes part: the study then still follows its tasks.
    task_versions: list[int | None]
    participant_count: int
    created_by: str
    created_at: str
    updated_at: str


class StudyList(BaseModel):
    total: int
    items: list[StudyOut]


class Evidence(BaseModel):
    """A recorded event that a result or a signal rests on."""

    chunk_seq: int
    event_index: int
    timestamp_ms: int
    # Where the replay shows it.
    replay_time_ms: int


class CheckOut(BaseModel):
    # success | failure: which criteria the rule is part of.
    criteria: str
    path: str
    description: str
    met: bool
    evidence: Evidence | None


class EvaluationOut(BaseModel):
    # success | failure | inconclusive | technical_interruption
    outcome: str
    reason: str
    recording_complete: bool
    checks: list[CheckOut]
    # The task version it was graded against.
    task_version: int
    evaluator_version: int
    evaluated_at: str


class EvaluationList(BaseModel):
    total: int
    items: list[EvaluationOut]


class AttemptOut(BaseModel):
    id: str
    task_id: str
    task_title: str
    task_version: int
    study_id: str | None
    participant_id: str | None
    session_id: str | None
    started_at: str
    ended_at: str | None
    # done | gave_up | time_limit | abandoned | interrupted; null while it runs. How it
    # ended, not whether it succeeded.
    end_reason: str | None
    # Which version of the site it ran on, if it was reported.
    variant: str | None
    # Null until it has ended and been graded.
    evaluation: EvaluationOut | None
    # How many signals of each kind it has. They never decide the outcome. Null until its
    # session has closed and been looked at; .../sessions/{id}/signals has the details.
    signals: dict[SignalKind, int] | None


class AttemptList(BaseModel):
    total: int
    items: list[AttemptOut]


# Tasks


def _definition(body: TaskBody) -> dict[str, Any]:
    """The part of a task that is versioned, as its columns. The title is not: renaming
    a task does not change what it asks or how it is graded."""
    return {
        "instructions": body.instructions,
        "start_url": body.start_url,
        "success_criteria": body.success_criteria.model_dump(),
        "failure_criteria": body.failure_criteria.model_dump() if body.failure_criteria else None,
        "time_limit_seconds": body.time_limit_seconds,
    }


def _same_definition(version: TaskVersion, definition: dict[str, Any]) -> bool:
    stored = {name: getattr(version, name) for name in definition}
    # Compared as JSON: Python holds 1 and True to be equal, criteria do not.
    return json.dumps(stored, sort_keys=True) == json.dumps(definition, sort_keys=True)


def _definition_fields(version: TaskVersion) -> dict[str, Any]:
    return {
        "version": version.version,
        "instructions": version.instructions,
        "start_url": version.start_url,
        "success_criteria": version.success_criteria,
        "failure_criteria": version.failure_criteria,
        "time_limit_seconds": version.time_limit_seconds,
    }


def _task_out(task: Task, version: TaskVersion, users: dict[Any, User]) -> TaskOut:
    return TaskOut(
        id=task.id,
        title=task.title,
        created_by=username_of(users, task.created_by_id),
        created_at=iso(task.created_at),
        updated_at=iso(task.updated_at),
        **_definition_fields(version),
    )


def _tasks_with_versions(project: Project):
    return (
        select(Task, TaskVersion)
        .join(
            TaskVersion,
            (TaskVersion.task_id == Task.id) & (TaskVersion.version == Task.current_version),
        )
        .where(Task.project_id == project.id)
    )


def _task(db: Session, project: Project, task_id: str) -> tuple[Task, TaskVersion]:
    row = db.execute(_tasks_with_versions(project).where(Task.id == task_id)).one_or_none()
    if row is None:
        raise AuthError(404, "TASK_NOT_FOUND", "This task no longer exists.")
    return row[0], row[1]


def _one_task_out(db: Session, task: Task, version: TaskVersion) -> TaskOut:
    return _task_out(task, version, users_by_id(db, [task.created_by_id]))


@router.get("/tasks", response_model=TaskList, operation_id="listTasks")
def list_tasks(project: MemberProject, db: Db, limit: Limit = 100, offset: Offset = 0) -> TaskList:
    total = db.scalar(select(func.count()).select_from(Task).where(Task.project_id == project.id))
    rows = db.execute(
        _tasks_with_versions(project)
        .order_by(Task.created_at.desc(), Task.id)
        .limit(limit)
        .offset(offset)
    ).all()
    users = users_by_id(db, [task.created_by_id for task, _ in rows])
    return TaskList(
        total=total or 0, items=[_task_out(task, version, users) for task, version in rows]
    )


@router.post("/tasks", response_model=TaskOut, status_code=201, operation_id="createTask")
def create_task(body: TaskBody, project: MemberProject, user: CurrentUser, db: Db) -> TaskOut:
    moment = now()
    task = Task(
        id=new_id(),
        project_id=project.id,
        title=body.title,
        current_version=1,
        created_by_id=user.id,
        created_at=moment,
        updated_at=moment,
    )
    db.add(task)
    db.flush()
    version = TaskVersion(
        id=new_id(),
        project_id=project.id,
        task_id=task.id,
        version=1,
        created_by_id=user.id,
        created_at=moment,
        **_definition(body),
    )
    db.add(version)
    db.commit()
    return _one_task_out(db, task, version)


@router.get("/tasks/{task_id}", response_model=TaskOut, operation_id="getTask")
def get_task(task_id: str, project: MemberProject, db: Db) -> TaskOut:
    return _one_task_out(db, *_task(db, project, task_id))


@router.put("/tasks/{task_id}", response_model=TaskOut, operation_id="updateTask")
def update_task(
    task_id: str, body: TaskBody, project: MemberProject, user: CurrentUser, db: Db
) -> TaskOut:
    task, version = _task(db, project, task_id)
    moment = now()
    definition = _definition(body)
    if not _same_definition(version, definition):
        version = TaskVersion(
            id=new_id(),
            project_id=project.id,
            task_id=task.id,
            version=task.current_version + 1,
            created_by_id=user.id,
            created_at=moment,
            **definition,
        )
        db.add(version)
        task.current_version = version.version
        task.updated_at = moment
    if task.title != body.title:
        task.title = body.title
        task.updated_at = moment
    try:
        db.commit()
    except IntegrityError as error:
        # Someone else stored this version number at the same moment.
        db.rollback()
        raise AuthError(
            409, "TASK_CHANGED", "Someone else just changed this task. Reload it and try again."
        ) from error
    return _one_task_out(db, task, version)


@router.delete("/tasks/{task_id}", status_code=204, operation_id="deleteTask")
def delete_task(task_id: str, project: MemberProject, db: Db) -> Response:
    task, _ = _task(db, project, task_id)
    in_use = AuthError(
        409, "TASK_IN_USE", "This task is part of a study or has attempts, so it cannot be deleted."
    )
    attempted = (
        select(TaskAttempt.id)
        .join(TaskVersion, TaskVersion.id == TaskAttempt.task_version_id)
        .where(TaskVersion.task_id == task.id)
    )
    in_study = select(StudyTask.study_id).where(StudyTask.task_id == task.id)
    if db.scalar(attempted.limit(1)) or db.scalar(in_study.limit(1)):
        raise in_use
    try:
        db.execute(delete(TaskVersion).where(TaskVersion.task_id == task.id))
        db.delete(task)
        db.commit()
    except IntegrityError as error:
        # It was put to use at the same moment.
        db.rollback()
        raise in_use from error
    return Response(status_code=204)


@router.get(
    "/tasks/{task_id}/versions", response_model=TaskVersionList, operation_id="listTaskVersions"
)
def list_task_versions(task_id: str, project: MemberProject, db: Db) -> TaskVersionList:
    task, _ = _task(db, project, task_id)
    versions = db.scalars(
        select(TaskVersion)
        .where(TaskVersion.task_id == task.id)
        .order_by(TaskVersion.version.desc())
    ).all()
    users = users_by_id(db, [version.created_by_id for version in versions])
    return TaskVersionList(
        total=len(versions),
        items=[
            TaskVersionOut(
                created_by=username_of(users, version.created_by_id),
                created_at=iso(version.created_at),
                **_definition_fields(version),
            )
            for version in versions
        ],
    )


# Studies


def _studies_out(db: Session, studies: Iterable[Study]) -> list[StudyOut]:
    studies = list(studies)
    ids = [study.id for study in studies]
    tasks: dict[str, list[tuple[str, int | None]]] = {study_id: [] for study_id in ids}
    for study_id, task_id, version in db.execute(
        select(StudyTask.study_id, StudyTask.task_id, TaskVersion.version)
        .outerjoin(TaskVersion, TaskVersion.id == StudyTask.task_version_id)
        .where(StudyTask.study_id.in_(ids))
        .order_by(StudyTask.position)
    ):
        tasks[study_id].append((task_id, version))
    participants = {
        study_id: count
        for study_id, count in db.execute(
            select(Participant.study_id, func.count())
            .where(Participant.study_id.in_(ids))
            .group_by(Participant.study_id)
        )
    }
    users = users_by_id(db, [study.created_by_id for study in studies])
    return [
        StudyOut(
            id=study.id,
            name=study.name,
            consent_text=study.consent_text,
            status=study.status,
            link_token=study.link_token,
            task_ids=[task_id for task_id, _ in tasks[study.id]],
            task_versions=[version for _, version in tasks[study.id]],
            participant_count=participants.get(study.id, 0),
            created_by=username_of(users, study.created_by_id),
            created_at=iso(study.created_at),
            updated_at=iso(study.updated_at),
        )
        for study in studies
    ]


def _study(db: Session, project: Project, study_id: str, lock: bool = False) -> Study:
    study = db.get(Study, study_id, with_for_update=lock)
    if study is None or study.project_id != project.id:
        raise AuthError(404, "STUDY_NOT_FOUND", "This study no longer exists.")
    return study


def _study_task_ids(db: Session, study: Study) -> list[str]:
    return list(
        db.scalars(
            select(StudyTask.task_id)
            .where(StudyTask.study_id == study.id)
            .order_by(StudyTask.position)
        )
    )


def _set_tasks(db: Session, project: Project, study: Study, task_ids: list[str]) -> None:
    if len(set(task_ids)) != len(task_ids):
        raise AuthError(422, "STUDY_TASK_REPEATED", "A study can include each task once.")
    found = db.scalar(
        select(func.count())
        .select_from(Task)
        .where(Task.project_id == project.id, Task.id.in_(task_ids))
    )
    if found != len(task_ids):
        raise AuthError(422, "STUDY_TASK_UNKNOWN", "A task in this study no longer exists.")
    db.execute(delete(StudyTask).where(StudyTask.study_id == study.id))
    db.add_all(
        StudyTask(study_id=study.id, task_id=task_id, project_id=project.id, position=position)
        for position, task_id in enumerate(task_ids)
    )


def _check_can_open(db: Session, project: Project, study: Study, body: StudyUpdate) -> None:
    """A study takes participants once they can agree to it, have something to do, and
    would be recorded doing it."""
    if not body.consent_text:
        raise AuthError(422, "STUDY_NOT_READY", "Write the consent text before opening the study.")
    if not body.task_ids:
        raise AuthError(422, "STUDY_NOT_READY", "Add a task before opening the study.")
    for task in assigned_tasks(db, study.id):
        if not starts_on_allowed_site(project, task.version):
            raise AuthError(
                422,
                "STUDY_NOT_READY",
                f"“{task.title}” starts on a site that is not in this project's allowed "
                "origins, so visits there would not be recorded.",
            )


def _has_participants(db: Session, study: Study) -> bool:
    query = select(Participant.id).where(Participant.study_id == study.id).limit(1)
    return db.scalar(query) is not None


@router.get("/studies", response_model=StudyList, operation_id="listStudies")
def list_studies(
    project: MemberProject, db: Db, limit: Limit = 100, offset: Offset = 0
) -> StudyList:
    total = db.scalar(select(func.count()).select_from(Study).where(Study.project_id == project.id))
    studies = db.scalars(
        select(Study)
        .where(Study.project_id == project.id)
        .order_by(Study.created_at.desc(), Study.id)
        .limit(limit)
        .offset(offset)
    ).all()
    return StudyList(total=total or 0, items=_studies_out(db, studies))


@router.post("/studies", response_model=StudyOut, status_code=201, operation_id="createStudy")
def create_study(body: StudyCreate, project: MemberProject, user: CurrentUser, db: Db) -> StudyOut:
    moment = now()
    study = Study(
        id=new_id(),
        project_id=project.id,
        name=body.name,
        consent_text=body.consent_text,
        status="draft",
        created_by_id=user.id,
        created_at=moment,
        updated_at=moment,
    )
    db.add(study)
    db.flush()
    _set_tasks(db, project, study, body.task_ids)
    db.commit()
    return _studies_out(db, [study])[0]


@router.get("/studies/{study_id}", response_model=StudyOut, operation_id="getStudy")
def get_study(study_id: str, project: MemberProject, db: Db) -> StudyOut:
    return _studies_out(db, [_study(db, project, study_id)])[0]


@router.put("/studies/{study_id}", response_model=StudyOut, operation_id="updateStudy")
def update_study(study_id: str, body: StudyUpdate, project: MemberProject, db: Db) -> StudyOut:
    study = _study(db, project, study_id, lock=True)
    tasks_changed = _study_task_ids(db, study) != body.task_ids
    # What people agreed to and were asked to do stays as it was once someone took part.
    fixed_part_changed = (
        tasks_changed or study.consent_text != body.consent_text or body.status == "draft"
    )
    if fixed_part_changed and _has_participants(db, study):
        raise AuthError(
            409,
            "STUDY_HAS_PARTICIPANTS",
            "People have taken part in this study, so its tasks and consent text are fixed. "
            "You can still rename it, close it or open it again.",
        )
    if tasks_changed:
        _set_tasks(db, project, study, body.task_ids)
    if body.status == "open":
        _check_can_open(db, project, study, body)
    study.name = body.name
    study.consent_text = body.consent_text
    study.status = body.status
    study.updated_at = now()
    db.commit()
    return _studies_out(db, [study])[0]


@router.delete("/studies/{study_id}", status_code=204, operation_id="deleteStudy")
def delete_study(study_id: str, project: MemberProject, db: Db) -> Response:
    study = _study(db, project, study_id, lock=True)
    if _has_participants(db, study):
        raise AuthError(
            409,
            "STUDY_HAS_PARTICIPANTS",
            "People have taken part in this study, so it cannot be deleted. Close it instead.",
        )
    db.execute(delete(StudyTask).where(StudyTask.study_id == study.id))
    db.delete(study)
    db.commit()
    return Response(status_code=204)


# Attempts


def _evaluation_out(evaluation: TaskEvaluation, version: int) -> EvaluationOut:
    return EvaluationOut(
        outcome=evaluation.outcome,
        reason=evaluation.reason,
        recording_complete=evaluation.recording_complete,
        checks=[CheckOut.model_validate(check) for check in evaluation.checks],
        task_version=version,
        evaluator_version=evaluation.evaluator_version,
        evaluated_at=iso(evaluation.created_at),
    )


def _signal_counts(db: Session, attempts: list[TaskAttempt]) -> dict[str, dict[SignalKind, int]]:
    """Each attempt's signals by kind; attempts not looked at yet are left out."""
    counts: dict[str, dict[SignalKind, int]] = {
        attempt_id: {}
        for attempt_id in db.scalars(
            select(TaskAttempt.id)
            .join(RecordedSession, RecordedSession.id == TaskAttempt.session_id)
            .where(
                TaskAttempt.id.in_([attempt.id for attempt in attempts]),
                RecordedSession.signals_version.is_not(None),
            )
        )
    }
    found = db.execute(
        select(SessionSignal.attempt_id, SessionSignal.kind, func.count())
        .where(SessionSignal.attempt_id.in_(list(counts)))
        .group_by(SessionSignal.attempt_id, SessionSignal.kind)
    )
    for attempt_id, kind, count in found:
        counts[str(attempt_id)][cast(SignalKind, kind)] = count
    return counts


@router.get("/attempts", response_model=AttemptList, operation_id="listAttempts")
def list_attempts(
    project: MemberProject,
    db: Db,
    task_id: str | None = None,
    study_id: str | None = None,
    session_id: str | None = None,
    outcome: Outcome | None = None,
    limit: Limit = 100,
    offset: Offset = 0,
) -> AttemptList:
    graded_against = aliased(TaskVersion)
    query = (
        select(TaskAttempt, TaskVersion.version, Task, TaskEvaluation, graded_against.version)
        .join(TaskVersion, TaskVersion.id == TaskAttempt.task_version_id)
        .join(Task, Task.id == TaskVersion.task_id)
        .outerjoin(
            TaskEvaluation,
            (TaskEvaluation.attempt_id == TaskAttempt.id)
            & TaskEvaluation.id.in_(latest_evaluation_ids()),
        )
        .outerjoin(graded_against, graded_against.id == TaskEvaluation.task_version_id)
        .where(TaskAttempt.project_id == project.id)
    )
    if task_id:
        query = query.where(Task.id == task_id)
    if study_id:
        query = query.where(TaskAttempt.study_id == study_id)
    if session_id:
        query = query.where(TaskAttempt.session_id == session_id)
    if outcome:
        query = query.where(TaskEvaluation.outcome == outcome)
    total = db.scalar(
        select(func.count()).select_from(query.with_only_columns(TaskAttempt.id).subquery())
    )
    rows = db.execute(
        query.order_by(TaskAttempt.started_at.desc(), TaskAttempt.id).limit(limit).offset(offset)
    ).all()
    signals = _signal_counts(db, [attempt for attempt, *_ in rows])
    return AttemptList(
        total=total or 0,
        items=[
            AttemptOut(
                id=attempt.id,
                task_id=task.id,
                task_title=task.title,
                task_version=version,
                study_id=attempt.study_id,
                participant_id=attempt.participant_id,
                session_id=attempt.session_id,
                started_at=iso(attempt.started_at),
                ended_at=iso(attempt.ended_at) if attempt.ended_at else None,
                end_reason=attempt.end_reason,
                variant=attempt.variant,
                evaluation=_evaluation_out(evaluation, graded) if evaluation else None,
                signals=signals.get(attempt.id),
            )
            for attempt, version, task, evaluation, graded in rows
        ],
    )


@router.get(
    "/attempts/{attempt_id}/evaluations",
    response_model=EvaluationList,
    operation_id="listAttemptEvaluations",
)
def list_attempt_evaluations(attempt_id: str, project: MemberProject, db: Db) -> EvaluationList:
    """Every result the attempt has had, newest first."""
    attempt = db.get(TaskAttempt, attempt_id)
    if attempt is None or attempt.project_id != project.id:
        raise AuthError(404, "ATTEMPT_NOT_FOUND", "This attempt no longer exists.")
    rows = db.execute(
        select(TaskEvaluation, TaskVersion.version)
        .join(TaskVersion, TaskVersion.id == TaskEvaluation.task_version_id)
        .where(TaskEvaluation.attempt_id == attempt.id)
        .order_by(TaskEvaluation.id.desc())
    ).all()
    return EvaluationList(
        total=len(rows),
        items=[_evaluation_out(evaluation, version) for evaluation, version in rows],
    )
