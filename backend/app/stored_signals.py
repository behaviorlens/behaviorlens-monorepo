"""Finds the signals in stored recordings and keeps them.

It happens when a session closes. A batch that arrives later reopens the session, and its
next close looks again. `unseen_sessions` finds whatever that missed. Unlike results of
attempts, a session's signals are replaced: they only describe its recording.
"""

from datetime import UTC, datetime

from sqlalchemy import delete, or_, select
from sqlalchemy.orm import Session

from app.attempts import seems_complete
from app.evaluations import evidence_of, load_batches
from app.models import RecordedSession, SessionChunk, SessionSignal, TaskAttempt
from app.signals import SIGNALS_VERSION, detect_signals
from app.storage import ObjectStore

# A signal's count says how many there were; this many are enough to look at.
MAX_EVENTS = 50
CLOSED = ("completed", "limit_reached")


def _milliseconds(moment: datetime) -> int:
    # SQLite (tests) returns naive datetimes; they are stored as UTC.
    aware = moment if moment.tzinfo else moment.replace(tzinfo=UTC)
    return round(aware.timestamp() * 1000)


def _left_at(db: Session, session: RecordedSession) -> int | None:
    """When the visitor left, in their own clock; None if it is not known.

    The recorder's last batch goes out as they leave, even when nothing happened since the
    one before it. The batch that arrived soonest after its events shows how far that
    clock is from ours."""
    if session.source == "persona" or not seems_complete(db, session):
        # An agent does not leave: the program that runs it stops.
        return None
    chunks = db.execute(
        select(SessionChunk.received_at, SessionChunk.last_event_ms)
        .where(SessionChunk.session_id == session.id)
        .order_by(SessionChunk.seq)
    ).all()
    delays = [_milliseconds(received) - last for received, last in chunks if last is not None]
    if not delays:
        return None
    return _milliseconds(chunks[-1][0]) - min(delays)


def store_signals(db: Session, store: ObjectStore, session_id: str) -> int | None:
    """Looks for signals in a closed session. Returns how many there are, or None if the
    session is not there to look at."""
    # Locked until the result is stored, so a batch arriving meanwhile waits and then marks
    # the session as not looked at.
    session = db.scalars(
        select(RecordedSession)
        .where(RecordedSession.id == session_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    ).one_or_none()
    if session is None or session.status not in CLOSED:
        db.rollback()
        return None
    found = detect_signals(load_batches(db, store, session_id), _left_at(db, session))
    # The recording names the attempt, and recordings come from browsers.
    attempts = set(
        db.scalars(select(TaskAttempt.id).where(TaskAttempt.session_id == session_id)).all()
    )
    db.execute(delete(SessionSignal).where(SessionSignal.session_id == session_id))
    db.add_all(
        SessionSignal(
            project_id=session.project_id,
            session_id=session_id,
            attempt_id=signal.attempt_id if signal.attempt_id in attempts else None,
            kind=signal.kind,
            start_ms=signal.start,
            end_ms=signal.end,
            count=signal.count,
            page_url=signal.page_url,
            events=[evidence_of(moment, session) for moment in signal.events[:MAX_EVENTS]],
        )
        for signal in found
    )
    session.signals_version = SIGNALS_VERSION
    db.commit()
    return len(found)


def unseen_sessions(db: Session, limit: int = 200) -> list[str]:
    """Closed sessions this version has not looked at: recorded before it, or a job was
    missed."""
    return list(
        db.scalars(
            select(RecordedSession.id)
            .where(
                RecordedSession.status.in_(CLOSED),
                or_(
                    RecordedSession.signals_version.is_(None),
                    RecordedSession.signals_version != SIGNALS_VERSION,
                ),
            )
            .order_by(RecordedSession.started_at.desc())
            .limit(limit)
        )
    )
