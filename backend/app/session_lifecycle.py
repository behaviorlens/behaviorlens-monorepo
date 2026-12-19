"""Closing sessions and handing them to the worker for processing."""

import logging
from collections.abc import Callable
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.attempts import close_open_attempts
from app.models import RecordedSession

logger = logging.getLogger(__name__)


def enqueue_processing(session_id: str) -> None:
    from app.tasks import process_session

    process_session.delay(session_id)


def get_enqueue() -> Callable[[str], None]:
    """FastAPI dependency so tests can replace the Celery hand-off."""
    return enqueue_processing


def enqueue_evaluation(session_id: str) -> None:
    from app.tasks import evaluate_attempts

    try:
        evaluate_attempts.delay(session_id)
    except Exception:
        # The recording is stored; the evaluate_pending job grades it within a minute.
        logger.exception("Queueing the evaluation of session %s failed", session_id)


def get_enqueue_evaluation() -> Callable[[str], None]:
    """FastAPI dependency, as get_enqueue."""
    return enqueue_evaluation


def close_session(db: Session, session: RecordedSession, now: datetime | None = None) -> bool:
    """Marks an active session completed, and ends what was still under way in it.
    Returns True if it changed."""
    if session.status != "active":
        return False
    session.status = "completed"
    session.ended_at = now or datetime.now(UTC)
    session.processing_state = "pending"
    # A person who stops has left the task; an agent that stops without saying why broke
    # down, which is not a failure of the persona it was playing.
    close_open_attempts(db, session, "interrupted" if session.source == "persona" else "abandoned")
    return True


def close_idle_sessions(db: Session, idle_seconds: int, now: datetime | None = None) -> list[str]:
    """Closes sessions with no new events for `idle_seconds`. Returns their ids."""
    now = now or datetime.now(UTC)
    cutoff = now - timedelta(seconds=idle_seconds)
    idle = db.scalars(
        select(RecordedSession).where(
            RecordedSession.status == "active", RecordedSession.last_received_at < cutoff
        )
    ).all()
    closed = [session.id for session in idle if close_session(db, session, now)]
    db.commit()
    return closed
