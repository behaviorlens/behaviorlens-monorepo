"""Receives recorded rrweb events from the recorder (snippet or agent bridge).

POST /ingest/v1/sessions/{session_id}/events   one batch of events
POST /ingest/v1/sessions/{session_id}/end      the recorder stopped; close the session now

Authentication is the project's public ingest key (X-BL-Project-Key header or
`key` in the body). Browser requests must also come from one of the project's
allowed origins. Batches are idempotent on (session, seq), so retries are safe.
"""

import gzip
import json
import re
import zlib
from collections.abc import Callable
from datetime import UTC, datetime
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, Header, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, ValidationError
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.attempts import apply_marks, close_open_attempts, has_every_batch_to
from app.config import get_settings
from app.db import get_db
from app.evaluations import has_ended_attempts
from app.geo import extract_country_code
from app.models import Project, RecordedSession, SessionChunk
from app.participants_api import redeem_code
from app.ratelimit import RateLimiter, get_rate_limiter
from app.session_lifecycle import close_session, get_enqueue, get_enqueue_evaluation
from app.storage import ObjectStore, chunk_key, get_object_store

router = APIRouter(prefix="/ingest/v1", tags=["ingest"])

SESSION_ID_PATTERN = re.compile(r"^[A-Za-z0-9_-]{8,64}$")
REPLAY_TOO_LARGE_CODE = "BEHAVIORLENS_REPLAY_TOO_LARGE"


class Viewport(BaseModel):
    width: int | None = None
    height: int | None = None


class IngestMeta(BaseModel):
    url: str | None = Field(default=None, max_length=4096)
    title: str | None = Field(default=None, max_length=1024)
    userAgent: str | None = Field(default=None, max_length=1024)
    language: str | None = Field(default=None, max_length=64)
    platform: str | None = Field(default=None, max_length=128)
    timezone: str | None = Field(default=None, max_length=128)
    viewport: Viewport | None = None
    screen: Viewport | None = None
    source: Literal["human", "persona"] = "human"
    username: str | None = Field(default=None, max_length=200)
    taskId: str | None = Field(default=None, max_length=64)
    studyId: str | None = Field(default=None, max_length=64)
    personaRunId: str | None = Field(default=None, max_length=64)


class IngestBatch(BaseModel):
    key: str | None = None
    seq: int = Field(ge=0, le=1_000_000)
    # The recording ends here: everything in it is in batches 0 to this one.
    checkpoint: bool = False
    # The page went away at this time and may have ended the visit: its tab was closed, or
    # only reloaded.
    exitAt: int | None = Field(default=None, ge=0, lt=10**14)
    meta: IngestMeta | None = None
    events: list[dict[str, Any]] = Field(max_length=20_000)


class EndRequest(BaseModel):
    key: str | None = None


def _error(status: int, code: str, message: str) -> JSONResponse:
    return JSONResponse(status_code=status, content={"errorCode": code, "message": message})


def _decode_body(raw: bytes, encoding: str | None, limit: int) -> bytes:
    if (encoding or "").lower() != "gzip":
        return raw
    decompressor = zlib.decompressobj(16 + zlib.MAX_WBITS)
    data = decompressor.decompress(raw, limit + 1)
    if len(data) > limit or decompressor.unconsumed_tail:
        raise OverflowError
    return data


def _authorize(
    db: Session, key: str | None, origin: str | None
) -> tuple[Project | None, JSONResponse | None]:
    if not key:
        return None, _error(401, "MISSING_KEY", "A project ingest key is required.")
    project = db.scalar(select(Project).where(Project.ingest_key == key))
    if project is None:
        return None, _error(401, "INVALID_KEY", "Unknown project ingest key.")
    # Server-side senders (the agent bridge) send no Origin header.
    if origin and origin.rstrip("/") not in {item.rstrip("/") for item in project.allowed_origins}:
        return None, _error(403, "ORIGIN_NOT_ALLOWED", f"Origin {origin} may not record here.")
    return project, None


def _ms_to_datetime(value: int | None, fallback: datetime) -> datetime:
    if value is None:
        return fallback
    try:
        return datetime.fromtimestamp(value / 1000, UTC)
    except (OverflowError, OSError, ValueError):
        return fallback


def _event_bounds(events: list[dict[str, Any]]) -> tuple[int | None, int | None]:
    # A stamp no clock would give (beyond the year 5000) is ignored, not stored.
    stamps = [
        event["timestamp"]
        for event in events
        if isinstance(event.get("timestamp"), int) and 0 <= event["timestamp"] < 10**14
    ]
    return (min(stamps), max(stamps)) if stamps else (None, None)


def _apply_meta(
    session: RecordedSession, meta: IngestMeta, first: bool, country_code: str | None = None
) -> None:
    if first:
        session.url = meta.url
        session.page_title = meta.title
        session.user_agent = meta.userAgent
        session.source = meta.source
        session.task_id = meta.taskId
        session.study_id = meta.studyId
        session.persona_run_id = meta.personaRunId
        browser_info: dict[str, Any] = {
            "language": meta.language,
            "platform": meta.platform,
            "timezone": meta.timezone,
            "viewport": meta.viewport.model_dump() if meta.viewport else None,
            "screen": meta.screen.model_dump() if meta.screen else None,
        }
        if country_code:
            browser_info["country_code"] = country_code
        session.browser_info = browser_info
    if meta.username:
        session.username = meta.username
    if meta.taskId and not session.task_id:
        session.task_id = meta.taskId


@router.post("/sessions/{session_id}/events", status_code=202)
async def ingest_events(
    session_id: str,
    request: Request,
    db: Annotated[Session, Depends(get_db)],
    store: Annotated[ObjectStore, Depends(get_object_store)],
    limiter: Annotated[RateLimiter, Depends(get_rate_limiter)],
    evaluate: Annotated[Callable[[str], None], Depends(get_enqueue_evaluation)],
    x_bl_project_key: Annotated[str | None, Header()] = None,
    content_encoding: Annotated[str | None, Header()] = None,
    origin: Annotated[str | None, Header()] = None,
):
    settings = get_settings()
    if not SESSION_ID_PATTERN.match(session_id):
        return _error(422, "INVALID_SESSION_ID", "Session ids are 8-64 letters, digits, - or _.")

    raw = await request.body()
    if len(raw) > settings.max_batch_bytes:
        return _error(413, "BATCH_TOO_LARGE", "This batch is larger than the ingest limit.")
    try:
        body = _decode_body(raw, content_encoding, settings.max_batch_decoded_bytes)
        batch = IngestBatch.model_validate(json.loads(body))
    except OverflowError:
        return _error(413, "BATCH_TOO_LARGE", "This batch is larger than the ingest limit.")
    except (ValueError, zlib.error, ValidationError) as exc:
        return _error(400, "INVALID_BATCH", f"The batch could not be read: {exc}"[:500])

    country_code = extract_country_code(request.headers)
    # Database, Redis and S3 calls are blocking; keep them off the event loop.
    return await run_in_threadpool(
        _store_batch,
        db,
        store,
        limiter,
        evaluate,
        session_id,
        batch,
        x_bl_project_key,
        origin,
        country_code,
    )


def _answer(db: Session, session_id: str, seq: int, *, accepted: bool) -> dict[str, Any]:
    """`complete` tells the recorder whether every batch up to this one is here, which it
    needs before telling a participant that their recording is saved."""
    return {
        "accepted": accepted,
        "duplicate": not accepted,
        "sessionId": session_id,
        "seq": seq,
        "complete": has_every_batch_to(db, session_id, seq),
    }


def _store_batch(
    db: Session,
    store: ObjectStore,
    limiter: RateLimiter,
    evaluate: Callable[[str], None],
    session_id: str,
    batch: IngestBatch,
    header_key: str | None,
    origin: str | None,
    country_code: str | None = None,
    *,
    again: bool = False,
):
    settings = get_settings()
    project, failure = _authorize(db, header_key or batch.key, origin)
    if failure:
        return failure
    assert project is not None
    if not limiter.allow(str(project.id)):
        return _error(429, "RATE_LIMITED", "Too many batches for this project; retry shortly.")

    # Locked, so that batches arriving together are counted one after the other.
    session = db.get(RecordedSession, session_id, with_for_update=True)
    if session is not None and session.project_id != project.id:
        return _error(403, "SESSION_PROJECT_MISMATCH", "This session belongs to another project.")
    if session is not None and session.status == "limit_reached":
        return _error(413, REPLAY_TOO_LARGE_CODE, "This session reached its storage limit.")
    duplicate = db.scalar(
        select(SessionChunk.id).where(
            SessionChunk.session_id == session_id, SessionChunk.seq == batch.seq
        )
    )
    if duplicate is not None:
        return _answer(db, session_id, batch.seq, accepted=False)

    payload = gzip.compress(json.dumps(batch.events, separators=(",", ":")).encode())
    if session is not None and session.byte_size + len(payload) > settings.max_session_bytes:
        session.status = "limit_reached"
        session.processing_state = "pending"
        # The rest of the visit is not recorded, which is not the visitor's doing.
        close_open_attempts(db, session, "interrupted")
        db.commit()
        if has_ended_attempts(db, session_id):
            evaluate(session_id)
        return _error(413, REPLAY_TOO_LARGE_CODE, "This session reached its storage limit.")

    now = datetime.now(UTC)
    first_ms, last_ms = _event_bounds(batch.events)
    key = chunk_key(project.id, session_id, batch.seq)
    store.put(key, payload)

    if session is None:
        session = RecordedSession(
            id=session_id,
            project_id=project.id,
            source="human",
            browser_info={"country_code": country_code} if country_code else {},
            status="active",
            processing_state="pending",
            first_event_ms=first_ms,
            last_event_ms=last_ms,
            started_at=_ms_to_datetime(first_ms, now),
            first_received_at=now,
            last_received_at=now,
            event_count=0,
            chunk_count=0,
            byte_size=0,
        )
        db.add(session)
        if batch.meta:
            _apply_meta(session, batch.meta, first=True, country_code=country_code)
    else:
        if batch.meta:
            _apply_meta(session, batch.meta, first=session.url is None)
        if first_ms is not None and (
            session.first_event_ms is None or first_ms < session.first_event_ms
        ):
            session.first_event_ms = first_ms
            session.started_at = _ms_to_datetime(first_ms, session.started_at)
        if last_ms is not None and (
            session.last_event_ms is None or last_ms > session.last_event_ms
        ):
            session.last_event_ms = last_ms
        if session.status == "completed":
            # More events after a close (for example a late retry): reopen it.
            session.status = "active"
            session.ended_at = None
        session.last_received_at = now
        # Its signals were found without this batch.
        session.signals_version = None

    if batch.checkpoint:
        session.checkpoint_seq = max(batch.seq, session.checkpoint_seq or 0)
    if batch.exitAt is not None and (session.exit_seq is None or batch.seq > session.exit_seq):
        session.exit_seq, session.exit_ms = batch.seq, batch.exitAt
    session.event_count += len(batch.events)
    session.chunk_count += 1
    session.byte_size += len(payload)
    db.add(
        SessionChunk(
            session_id=session_id,
            seq=batch.seq,
            object_key=key,
            byte_size=len(payload),
            event_count=len(batch.events),
            first_event_ms=first_ms,
            last_event_ms=last_ms,
            received_at=now,
        )
    )
    try:
        # A batch that arrives after later ones can fill a gap in an attempt already graded.
        newest = db.scalar(
            select(func.max(SessionChunk.seq)).where(
                SessionChunk.session_id == session_id, SessionChunk.seq != batch.seq
            )
        )
        any_ended = apply_marks(db, project, session, batch.events)
        db.commit()
    except IntegrityError:
        # Another request stored something first: a retry of this batch, or a different batch
        # of a session that is new to both. The second look finds out which, and keeps this
        # batch if it is not there yet.
        db.rollback()
        if again:
            raise
        return _store_batch(
            db,
            store,
            limiter,
            evaluate,
            session_id,
            batch,
            header_key,
            origin,
            country_code,
            again=True,
        )
    if any_ended or (
        newest is not None and batch.seq < newest and has_ended_attempts(db, session_id)
    ):
        evaluate(session_id)
    return _answer(db, session_id, batch.seq, accepted=True)


class RedeemRequest(BaseModel):
    key: str | None = None
    code: str = Field(min_length=1, max_length=64)


class RedeemedAttempt(BaseModel):
    """What the recorder needs to record a participant's attempt and show its task."""

    attempt_id: str
    task_id: str
    title: str
    instructions: str
    time_limit_seconds: int | None


@router.post("/attempts/redeem", response_model=RedeemedAttempt)
def redeem_attempt(
    body: RedeemRequest,
    db: Annotated[Session, Depends(get_db)],
    limiter: Annotated[RateLimiter, Depends(get_rate_limiter)],
    origin: Annotated[str | None, Header()] = None,
):
    """Exchanges the one-time code in a participant's address for their attempt."""
    project, failure = _authorize(db, body.key, origin)
    if failure:
        return failure
    assert project is not None
    if not limiter.allow(str(project.id)):
        return _error(429, "RATE_LIMITED", "Too many requests.")
    redeemed = redeem_code(db, project.id, body.code)
    if redeemed is None:
        return _error(404, "CODE_INVALID", "This code is not valid any more.")
    attempt, version, title = redeemed
    return RedeemedAttempt(
        attempt_id=attempt.id,
        task_id=version.task_id,
        title=title,
        instructions=version.instructions,
        time_limit_seconds=version.time_limit_seconds,
    )


@router.post("/sessions/{session_id}/end")
async def end_session(
    session_id: str,
    request: Request,
    db: Annotated[Session, Depends(get_db)],
    enqueue: Annotated[Callable[[str], None], Depends(get_enqueue)],
    evaluate: Annotated[Callable[[str], None], Depends(get_enqueue_evaluation)],
    x_bl_project_key: Annotated[str | None, Header()] = None,
    origin: Annotated[str | None, Header()] = None,
):
    raw = await request.body()
    try:
        body = EndRequest.model_validate(json.loads(raw or b"{}"))
    except (ValueError, ValidationError):
        body = EndRequest()
    return await run_in_threadpool(
        _end_session, db, enqueue, evaluate, session_id, x_bl_project_key or body.key, origin
    )


def _end_session(
    db: Session,
    enqueue: Callable[[str], None],
    evaluate: Callable[[str], None],
    session_id: str,
    key: str | None,
    origin: str | None,
):
    project, failure = _authorize(db, key, origin)
    if failure:
        return failure
    assert project is not None
    session = db.get(RecordedSession, session_id, with_for_update=True)
    if session is None or session.project_id != project.id:
        return _error(404, "SESSION_NOT_FOUND", "No such session for this project.")
    if close_session(db, session):
        db.commit()
        enqueue(session_id)
        if has_ended_attempts(db, session_id):
            evaluate(session_id)
    return {"sessionId": session_id, "status": session.status}
