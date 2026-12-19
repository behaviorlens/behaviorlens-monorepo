"""Task attempts as the recordings report them.

The recording itself says when an attempt starts and ends, with custom events:

    bl.task.start   {attemptId, taskId, variant?}
    bl.task.variant {attemptId, taskId, variant}    the site named its version later
    bl.task.end     {attemptId, taskId, reason}

A person's attempt exists before its recording: it is created when they open a task
from a study. An agent's attempt is created by its first mark, because the runner that
controls the agent starts it. Attempts are only ever bound to one session.

Marks can arrive late, twice or out of order, so each one is applied on its own and
applying it again changes nothing.
"""

import re
from collections.abc import Iterator
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.evaluator import END_TAG, START_TAG
from app.models import Project, RecordedSession, SessionChunk, Task, TaskAttempt, TaskVersion

# How a recording can say an attempt ended. "abandoned" is ours: nothing said so.
REPORTED_REASONS = ("done", "gave_up", "time_limit", "interrupted")

VARIANT_TAG = "bl.task.variant"

# The study page looks twice a second whether a task's tab is closed, but a browser may let
# a page in the background look only once a second. Both times are by the same clock.
TAB_CLOSED_WITHIN_MS = 3000

ID_PATTERN = re.compile(r"^[0-9a-f]{36}$")
# Keep equal to VARIANT_PATTERN in the recorder (recorder/src/core/variant.js).
VARIANT_PATTERN = re.compile(r"^[a-z0-9][a-z0-9,_-]{0,63}$")


def _marks(events: list[dict[str, Any]]) -> Iterator[tuple[str, dict[str, Any], datetime]]:
    for event in events:
        data = event.get("data")
        if event.get("type") != 5 or not isinstance(data, dict):
            continue
        tag, payload, stamp = data.get("tag"), data.get("payload"), event.get("timestamp")
        if tag not in (START_TAG, VARIANT_TAG, END_TAG) or not isinstance(payload, dict):
            continue
        if not isinstance(stamp, int):
            continue
        try:
            moment = datetime.fromtimestamp(stamp / 1000, UTC)
        except (OverflowError, OSError, ValueError):
            continue
        yield tag, payload, moment


def _attempt_of(
    db: Session,
    project: Project,
    session: RecordedSession,
    payload: dict[str, Any],
    moment: datetime,
) -> TaskAttempt | None:
    """The attempt a mark is about, bound to this session; None if it is not ours to
    touch. Recordings come from browsers, so nothing in the payload is trusted."""
    attempt_id, task_id = payload.get("attemptId"), payload.get("taskId")
    if not isinstance(attempt_id, str) or not ID_PATTERN.match(attempt_id):
        return None
    attempt = db.get(TaskAttempt, attempt_id)
    if attempt is not None:
        if attempt.project_id != project.id or attempt.session_id not in (None, session.id):
            return None
        if attempt.session_id is None:
            attempt.session_id = session.id
            attempt.started_at = moment
        return attempt
    if session.source != "persona" or not isinstance(task_id, str):
        return None
    version_id = db.scalar(
        select(TaskVersion.id)
        .join(
            Task, (Task.id == TaskVersion.task_id) & (Task.current_version == TaskVersion.version)
        )
        .where(Task.id == task_id, Task.project_id == project.id)
    )
    if version_id is None:
        return None
    attempt = TaskAttempt(
        id=attempt_id,
        project_id=project.id,
        task_version_id=version_id,
        session_id=session.id,
        started_at=moment,
    )
    db.add(attempt)
    return attempt


def apply_marks(
    db: Session, project: Project, session: RecordedSession, events: list[dict[str, Any]]
) -> bool:
    """Starts and ends the attempts a batch reports, and says whether any ended. The
    caller commits."""
    any_ended = False
    for tag, payload, moment in _marks(events):
        # The attempt refers to the session, which may be new in this batch.
        db.flush()
        attempt = _attempt_of(db, project, session, payload, moment)
        if attempt is None:
            continue
        if tag in (START_TAG, VARIANT_TAG):
            if tag == START_TAG:
                attempt.started_at = moment
            variant = payload.get("variant")
            if isinstance(variant, str) and VARIANT_PATTERN.match(variant):
                attempt.variant = variant
        elif payload.get("reason") in REPORTED_REASONS and attempt.end_reason in (
            None,
            "abandoned",
        ):
            # A reported end replaces our own guess, if it was only slow to arrive.
            attempt.end_reason = payload["reason"]
            attempt.ended_at = moment
            any_ended = True
    return any_ended


def close_open_attempts(db: Session, session: RecordedSession, reason: str) -> None:
    """Ends the attempts a closing session leaves open, at its last recorded event."""
    last = session.last_event_ms
    ended_at = datetime.fromtimestamp(last / 1000, UTC) if last else session.last_received_at
    for attempt in db.scalars(
        select(TaskAttempt).where(
            TaskAttempt.session_id == session.id,
            # A session that reopened and closes again moves the end of a guess.
            or_(TaskAttempt.end_reason.is_(None), TaskAttempt.end_reason == "abandoned"),
        )
    ):
        attempt.end_reason = reason
        attempt.ended_at = ended_at


def has_every_batch_to(db: Session, session_id: str, seq: int) -> bool:
    """Whether batches 0 to `seq` of a session have all arrived."""
    count = db.scalar(
        select(func.count()).where(SessionChunk.session_id == session_id, SessionChunk.seq <= seq)
    )
    return count == seq + 1


def _newest_batch(db: Session, session: RecordedSession) -> int | None:
    """The newest batch's number, or None when one before it is missing."""
    if session.status in ("limit_reached", "expired"):
        return None
    count, last = db.execute(
        select(func.count(), func.max(SessionChunk.seq)).where(
            SessionChunk.session_id == session.id
        )
    ).one()
    return last if last is not None and count == last + 1 else None


def is_confirmed_complete(db: Session, session: RecordedSession) -> bool:
    """Whether every event the recorder saw is here: none is missing up to the newest batch,
    and that one ended the recording. Either it is a checkpoint, which the recorder sends
    only when it is sure, or it came from a page that went away just when the study page saw
    the task's tab closed. Without the study page, closing a tab looks like reloading it, and
    what followed a reload may have been lost."""
    newest = _newest_batch(db, session)
    if newest is None:
        return False
    if newest == session.checkpoint_seq:
        return True
    if newest != session.exit_seq or session.exit_ms is None:
        return False
    closed = select(TaskAttempt.id).where(
        TaskAttempt.session_id == session.id,
        TaskAttempt.tab_closed_ms.between(
            session.exit_ms - TAB_CLOSED_WITHIN_MS, session.exit_ms + TAB_CLOSED_WITHIN_MS
        ),
    )
    return db.scalar(closed.limit(1)) is not None


def seems_complete(db: Session, session: RecordedSession) -> bool:
    """As is_confirmed_complete, but takes a page that went away for the end of the visit.
    For ordinary visits, where nobody can confirm it. Never for an attempt's outcome."""
    newest = _newest_batch(db, session)
    return newest is not None and newest in (session.checkpoint_seq, session.exit_seq)
