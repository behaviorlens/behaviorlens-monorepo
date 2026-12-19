"""Runs the evaluator on stored recordings and keeps its results.

An attempt is graded against the task version it ran under, and then against the task's
current version if that is a later one, so a change to the criteria grades earlier attempts
again without losing how they did by the rules of their time. Each different result is a
new row; none is changed or removed, and the newest row, always for the current version, is
the attempt's result.

Grading starts when an attempt's end arrives, when a late batch fills a gap, and when a
session closes. `pending_sessions` finds whatever those missed.
"""

import gzip
import json
import logging
from typing import Any

from sqlalchemy import exists, func, or_, select
from sqlalchemy.orm import Session, aliased

from app.attempts import is_confirmed_complete
from app.collab import now
from app.criteria import Criteria
from app.evaluator import EVALUATOR_VERSION, Evaluation, Moment, Recording, evaluate
from app.models import (
    RecordedSession,
    SessionChunk,
    Task,
    TaskAttempt,
    TaskEvaluation,
    TaskVersion,
)
from app.storage import ObjectStore

logger = logging.getLogger(__name__)


def load_batches(
    db: Session, store: ObjectStore, session_id: str
) -> list[tuple[int, list[dict[str, Any]]]]:
    chunks = db.scalars(
        select(SessionChunk).where(SessionChunk.session_id == session_id).order_by(SessionChunk.seq)
    ).all()
    return [
        (chunk.seq, json.loads(gzip.decompress(store.get(chunk.object_key)))) for chunk in chunks
    ]


def evidence_of(moment: Moment, session: RecordedSession) -> dict[str, int]:
    """Where a recorded event is: in storage, in time and in the replay."""
    return {
        "chunk_seq": moment.seq,
        "event_index": moment.index,
        "timestamp_ms": moment.timestamp,
        "replay_time_ms": max(0, moment.timestamp - (session.first_event_ms or 0)),
    }


def checks_of(evaluation: Evaluation, session: RecordedSession) -> list[dict[str, Any]]:
    return [
        {
            "criteria": check.criteria,
            "path": check.path,
            "description": check.description,
            "met": check.evidence is not None,
            "evidence": evidence_of(check.evidence, session) if check.evidence else None,
        }
        for check in evaluation.checks
    ]


def latest_evaluation_ids():
    """The id of each attempt's newest evaluation."""
    return select(func.max(TaskEvaluation.id)).group_by(TaskEvaluation.attempt_id)


def _versions_of(db: Session, attempt: TaskAttempt) -> list[TaskVersion]:
    """The version the attempt ran under, then its task's current one if that is another."""
    ran_under = db.get_one(TaskVersion, attempt.task_version_id)
    current = db.scalars(
        select(TaskVersion)
        .join(Task, Task.id == TaskVersion.task_id)
        .where(Task.id == ran_under.task_id, TaskVersion.version == Task.current_version)
    ).one()
    return [ran_under] if current.id == ran_under.id else [ran_under, current]


def _latest_for(db: Session, attempt: TaskAttempt, version: TaskVersion) -> TaskEvaluation | None:
    return db.scalars(
        select(TaskEvaluation)
        .where(
            TaskEvaluation.attempt_id == attempt.id,
            TaskEvaluation.task_version_id == version.id,
        )
        .order_by(TaskEvaluation.id.desc())
        .limit(1)
    ).one_or_none()


def evaluate_session(db: Session, store: ObjectStore, session_id: str) -> int:
    """Grades the session's ended attempts. Returns how many results changed."""
    # Locked before anything else is read: of two jobs for one session, the second must see
    # all that the first saw, and must not add the same result again.
    attempts = db.scalars(
        select(TaskAttempt)
        .where(TaskAttempt.session_id == session_id, TaskAttempt.end_reason.is_not(None))
        .order_by(TaskAttempt.id)
        .with_for_update()
    ).all()
    session = db.get(RecordedSession, session_id)
    # Without its recording an attempt keeps the result it has.
    if not attempts or session is None or session.status == "expired":
        return 0
    recording = Recording(load_batches(db, store, session_id), is_confirmed_complete(db, session))
    changed = 0
    for attempt in attempts:
        added = False
        for version in _versions_of(db, attempt):
            result = evaluate(
                Criteria.model_validate(version.success_criteria),
                Criteria.model_validate(version.failure_criteria)
                if version.failure_criteria
                else None,
                version.time_limit_seconds,
                recording,
                attempt.id,
                attempt.end_reason or "",
            )
            new = {
                "task_version_id": version.id,
                "evaluator_version": EVALUATOR_VERSION,
                "outcome": result.outcome,
                "reason": result.reason,
                "recording_complete": result.complete,
                "checks": checks_of(result, session),
            }
            latest = _latest_for(db, attempt, version)
            same = latest is not None and all(getattr(latest, name) == new[name] for name in new)
            # A new row for the earlier version needs one for the current after it, even an
            # unchanged one: the newest row is the attempt's result.
            if same and not added:
                continue
            db.add(
                TaskEvaluation(
                    project_id=attempt.project_id, attempt_id=attempt.id, created_at=now(), **new
                )
            )
            db.flush()
            added = True
        changed += added
    db.commit()
    return changed


def has_ended_attempts(db: Session, session_id: str) -> bool:
    query = select(TaskAttempt.id).where(
        TaskAttempt.session_id == session_id, TaskAttempt.end_reason.is_not(None)
    )
    return db.scalar(query.limit(1)) is not None


def pending_sessions(db: Session, limit: int = 200) -> list[str]:
    """Sessions with an ended attempt that has no result yet from this evaluator for the
    version it ran under or its task's current one: a job was missed, the task changed, or
    we did."""
    ran_under = aliased(TaskVersion)
    current = aliased(TaskVersion)

    def graded_for(version: type[TaskVersion]):
        return exists().where(
            TaskEvaluation.attempt_id == TaskAttempt.id,
            TaskEvaluation.task_version_id == version.id,
            TaskEvaluation.evaluator_version == EVALUATOR_VERSION,
        )

    return list(
        db.scalars(
            select(RecordedSession.id)
            .join(TaskAttempt, TaskAttempt.session_id == RecordedSession.id)
            .join(ran_under, ran_under.id == TaskAttempt.task_version_id)
            .join(Task, Task.id == ran_under.task_id)
            .join(
                current,
                (current.task_id == Task.id) & (current.version == Task.current_version),
            )
            .where(
                TaskAttempt.end_reason.is_not(None),
                RecordedSession.status != "expired",
                or_(~graded_for(ran_under), ~graded_for(current)),
            )
            .distinct()
            .limit(limit)
        )
    )
