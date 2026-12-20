"""Read API for the dashboard: session list, stats, replay and signals, plus the AI Summary
routes, which only say that the feature is not available yet.

Rows keep the shape the dashboard used with its mock data, so the frontend's
service functions only change where they fetch from. Every route takes its
project from `MemberProject`, so only signed-in members of a project reach it.
"""

import gzip
import json
from collections import defaultdict
from datetime import UTC, date, datetime, time
from typing import Annotated, Any, Literal, cast

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel
from sqlalchemy import Select, func, or_, select
from sqlalchemy.orm import Session

from app.auth import AuthError, MemberProject
from app.collab import ProjectSession
from app.config import get_settings
from app.db import get_db
from app.evaluations import latest_evaluation_ids
from app.evaluator import Outcome
from app.geo import resolve_session_country
from app.ingest import REPLAY_TOO_LARGE_CODE
from app.models import (
    Project,
    RecordedSession,
    SessionChunk,
    SessionSignal,
    Study,
    Task,
    TaskAttempt,
    TaskEvaluation,
    TaskVersion,
)
from app.signals import SignalKind
from app.storage import ObjectStore, get_object_store
from app.studies_api import Evidence

router = APIRouter(prefix="/api/v1/projects/{project_ref}", tags=["sessions"])

SortOption = Literal["newest", "oldest", "events_desc", "events_asc"]


class SessionRow(BaseModel):
    id: str
    username: str | None
    url: str | None
    page_title: str | None
    user_agent: str | None
    country: str | None = None
    started_at: str
    duration_s: int
    # Activity Log entries, the number the dashboard labels "events".
    event_count: int
    raw_event_count: int
    status: str
    source: str
    task_id: str | None
    study_id: str | None
    persona_run_id: str | None
    processing_state: str


class SessionAttempt(BaseModel):
    """A task attempted during a session, for the list's study pill and outcome filter."""

    id: str
    task_id: str
    task_title: str
    # Null for an agent's attempt outside a study.
    study_id: str | None
    study_name: str | None
    ended: bool
    # Null until it has ended and been graded.
    outcome: Outcome | None


class SessionListRow(SessionRow):
    # In the order they were started; empty for an ordinary visit.
    attempts: list[SessionAttempt]


class SessionList(BaseModel):
    total: int
    sessions: list[SessionListRow]


class StatsTotals(BaseModel):
    total: int
    active: int
    completed: int
    limit_reached: int
    pending_flush: int
    avg_event_count: int
    avg_duration_s: int


class StatsDay(BaseModel):
    day: str
    total: int


class StatsPage(BaseModel):
    url: str
    page_title: str | None
    sessions: int
    avg_event_count: int
    avg_duration_s: int


class SessionStatsResponse(BaseModel):
    totals: StatsTotals
    timeseries: list[StatsDay]
    topPages: list[StatsPage]


def _duration_s(session: RecordedSession) -> int:
    if session.first_event_ms is None or session.last_event_ms is None:
        return 0
    return max(0, round((session.last_event_ms - session.first_event_ms) / 1000))


def _row(session: RecordedSession) -> dict[str, Any]:
    started = session.started_at
    # SQLite (tests) returns naive datetimes; they are stored as UTC.
    started = started.astimezone(UTC) if started.tzinfo else started.replace(tzinfo=UTC)
    return {
        "id": session.id,
        "username": session.username,
        "url": session.url,
        "page_title": session.page_title,
        "user_agent": session.user_agent,
        "country": resolve_session_country(session.browser_info),
        # ISO 8601 in UTC with "Z", so browsers convert it to the viewer's time zone.
        "started_at": started.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "duration_s": _duration_s(session),
        "event_count": session.activity_count,
        "raw_event_count": session.event_count,
        "status": session.status,
        "source": session.source,
        "task_id": session.task_id,
        "study_id": session.study_id,
        "persona_run_id": session.persona_run_id,
        "processing_state": session.processing_state,
    }


def _parse_day(value: str | None, end: bool) -> datetime | None:
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(value)
    except ValueError:
        return None
    if len(value) <= 10:  # a plain date covers the whole day
        parsed = datetime.combine(date.fromisoformat(value), time.max if end else time.min)
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=UTC)


def _filtered(
    project: Project,
    q: str | None,
    status: str | None,
    site_path: str | None,
    username: str | None,
    min_events: int | None,
    date_from: str | None,
    date_to: str | None,
    source: str | None,
) -> Select:
    query = select(RecordedSession).where(RecordedSession.project_id == project.id)
    if status and status != "all":
        query = query.where(RecordedSession.status == status)
    if source:
        query = query.where(RecordedSession.source == source)
    if site_path:
        query = query.where(RecordedSession.url.ilike(f"%{site_path}%"))
    if username:
        query = query.where(RecordedSession.username.ilike(f"%{username}%"))
    if min_events:
        query = query.where(RecordedSession.activity_count >= min_events)
    start = _parse_day(date_from, end=False)
    if start:
        query = query.where(RecordedSession.started_at >= start)
    finish = _parse_day(date_to, end=True)
    if finish:
        query = query.where(RecordedSession.started_at <= finish)
    if q and q.strip():
        term = f"%{q.strip()}%"
        query = query.where(
            or_(
                RecordedSession.id.ilike(term),
                RecordedSession.url.ilike(term),
                RecordedSession.page_title.ilike(term),
                RecordedSession.username.ilike(term),
                RecordedSession.user_agent.ilike(term),
                RecordedSession.status.ilike(term),
            )
        )
    return query


def _sorted(query: Select, sort: SortOption) -> Select:
    if sort == "oldest":
        return query.order_by(RecordedSession.started_at.asc(), RecordedSession.id)
    if sort == "events_desc":
        return query.order_by(
            RecordedSession.activity_count.desc(), RecordedSession.started_at.desc()
        )
    if sort == "events_asc":
        return query.order_by(
            RecordedSession.activity_count.asc(), RecordedSession.started_at.desc()
        )
    return query.order_by(RecordedSession.started_at.desc(), RecordedSession.id)


class SessionFilters:
    def __init__(
        self,
        q: str | None = None,
        status: str | None = None,
        site_path: str | None = None,
        username: str | None = None,
        min_events: Annotated[int | None, Query(ge=0)] = None,
        date_from: str | None = None,
        date_to: str | None = None,
        source: Literal["human", "persona"] | None = None,
    ) -> None:
        self.values = {
            "q": q,
            "status": status,
            "site_path": site_path,
            "username": username,
            "min_events": min_events,
            "date_from": date_from,
            "date_to": date_to,
            "source": source,
        }


def _attempts_of(db: Session, session_ids: list[str]) -> dict[str, list[SessionAttempt]]:
    found: dict[str, list[SessionAttempt]] = defaultdict(list)
    rows = db.execute(
        select(TaskAttempt, Task, Study.name, TaskEvaluation.outcome)
        .join(TaskVersion, TaskVersion.id == TaskAttempt.task_version_id)
        .join(Task, Task.id == TaskVersion.task_id)
        .outerjoin(Study, Study.id == TaskAttempt.study_id)
        .outerjoin(
            TaskEvaluation,
            (TaskEvaluation.attempt_id == TaskAttempt.id)
            & TaskEvaluation.id.in_(latest_evaluation_ids()),
        )
        .where(TaskAttempt.session_id.in_(session_ids))
        .order_by(TaskAttempt.started_at, TaskAttempt.id)
    )
    for attempt, task, study_name, outcome in rows:
        found[str(attempt.session_id)].append(
            SessionAttempt(
                id=attempt.id,
                task_id=task.id,
                task_title=task.title,
                study_id=attempt.study_id,
                study_name=study_name,
                ended=attempt.end_reason is not None,
                outcome=cast(Outcome | None, outcome),
            )
        )
    return found


@router.get("/sessions", response_model=SessionList, operation_id="listSessions")
def list_sessions(
    project: MemberProject,
    db: Annotated[Session, Depends(get_db)],
    filters: Annotated[SessionFilters, Depends()],
    limit: Annotated[int, Query(ge=1, le=1000)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
    sort: SortOption = "newest",
) -> dict[str, Any]:
    query = _filtered(project, **filters.values)
    total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
    sessions = db.scalars(_sorted(query, sort).limit(limit).offset(offset)).all()
    attempts = _attempts_of(db, [session.id for session in sessions])
    return {
        "total": total,
        "sessions": [
            {**_row(session), "attempts": attempts.get(session.id, [])} for session in sessions
        ],
    }


@router.get("/sessions/stats", response_model=SessionStatsResponse, operation_id="getSessionStats")
def session_stats(
    project: MemberProject,
    db: Annotated[Session, Depends(get_db)],
    filters: Annotated[SessionFilters, Depends()],
) -> dict[str, Any]:
    sessions = db.scalars(_filtered(project, **filters.values)).all()
    total = len(sessions)
    by_status: dict[str, int] = defaultdict(int)
    by_day: dict[str, int] = defaultdict(int)
    pages: dict[str, dict[str, Any]] = {}
    events = 0
    duration = 0
    for session in sessions:
        by_status[session.status] += 1
        events += session.activity_count
        seconds = _duration_s(session)
        duration += seconds
        by_day[session.started_at.strftime("%Y-%m-%d")] += 1
        url = session.url or ""
        page = pages.setdefault(
            url,
            {
                "url": url,
                "page_title": session.page_title,
                "sessions": 0,
                "events": 0,
                "duration": 0,
            },
        )
        page["sessions"] += 1
        page["events"] += session.activity_count
        page["duration"] += seconds
    top_pages = sorted(pages.values(), key=lambda page: page["sessions"], reverse=True)[:10]
    return {
        "totals": {
            "total": total,
            "active": by_status["active"],
            "completed": by_status["completed"],
            "limit_reached": by_status["limit_reached"],
            "pending_flush": by_status["pending_flush"],
            "avg_event_count": round(events / total) if total else 0,
            "avg_duration_s": round(duration / total) if total else 0,
        },
        "timeseries": [{"day": day, "total": count} for day, count in sorted(by_day.items())],
        "topPages": [
            {
                "url": page["url"],
                "page_title": page["page_title"],
                "sessions": page["sessions"],
                "avg_event_count": round(page["events"] / page["sessions"]),
                "avg_duration_s": round(page["duration"] / page["sessions"]),
            }
            for page in top_pages
        ],
    }


def _json_array_body(chunk: bytes) -> bytes:
    """`[a,b,c]` -> `a,b,c` without re-parsing the events."""
    text = chunk.strip()
    return text[1:-1].strip() if text.startswith(b"[") and text.endswith(b"]") else b""


@router.get(
    "/sessions/{session_id}/replay",
    operation_id="getReplay",
    responses={200: {"description": "Session metadata and every recorded rrweb event."}},
)
async def get_replay(
    project: MemberProject,
    session_id: str,
    db: Annotated[Session, Depends(get_db)],
    store: Annotated[ObjectStore, Depends(get_object_store)],
) -> Response:
    return await run_in_threadpool(_build_replay, db, store, project, session_id)


def _build_replay(db: Session, store: ObjectStore, project: Project, session_id: str) -> Response:
    session = db.get(RecordedSession, session_id)
    if session is None or session.project_id != project.id:
        raise HTTPException(status_code=404, detail="Session not found")
    if session.byte_size > get_settings().max_replay_bytes:
        return JSONResponse(
            status_code=413,
            content={"errorCode": REPLAY_TOO_LARGE_CODE, "message": "This replay is too large."},
        )
    chunks = db.scalars(
        select(SessionChunk).where(SessionChunk.session_id == session_id).order_by(SessionChunk.seq)
    ).all()
    # Chunks are concatenated as stored text: no decode/re-encode of every event.
    parts = [_json_array_body(gzip.decompress(store.get(chunk.object_key))) for chunk in chunks]
    events = b",".join(part for part in parts if part)
    meta = {**_row(session), "browser_info": session.browser_info}
    head = json.dumps(
        {
            "session_id": session.id,
            "event_count": session.activity_count,
            "raw_event_count": session.event_count,
            "meta": meta,
        },
        separators=(",", ":"),
    ).encode()
    body = head[:-1] + b',"events":[' + events + b"]}"
    return Response(content=body, media_type="application/json")


class SignalOut(BaseModel):
    """A moment that suggests trouble. Something to look at, never a verdict."""

    kind: SignalKind
    # The attempt it happened in, if any.
    attempt_id: str | None
    # The page that was open when it was over.
    page_url: str | None
    # Where the replay shows it, and for how long.
    replay_time_ms: int
    duration_ms: int
    # How many clicks; 1 for the other kinds.
    count: int
    # The recorded events it rests on; the first 50, if there are more.
    events: list[Evidence]


class SignalList(BaseModel):
    # False until the session has closed and been looked at, so that no signals "yet" is
    # not shown as none.
    ready: bool
    items: list[SignalOut]


@router.get(
    "/sessions/{session_id}/signals",
    response_model=SignalList,
    operation_id="listSessionSignals",
)
def list_session_signals(
    session: ProjectSession, db: Annotated[Session, Depends(get_db)]
) -> SignalList:
    """The session's signals, in the order they began."""
    if session.signals_version is None:
        return SignalList(ready=False, items=[])
    rows = db.scalars(
        select(SessionSignal)
        .where(SessionSignal.session_id == session.id)
        .order_by(SessionSignal.start_ms, SessionSignal.id)
    )
    return SignalList(
        ready=True,
        items=[
            SignalOut(
                kind=cast(SignalKind, row.kind),
                attempt_id=row.attempt_id,
                page_url=row.page_url,
                replay_time_ms=max(0, row.start_ms - (session.first_event_ms or 0)),
                duration_ms=row.end_ms - row.start_ms,
                count=row.count,
                events=[Evidence.model_validate(event) for event in row.events],
            )
            for row in rows
        ],
    )


# AI Summary. Generation arrives with recommendations in a later phase; until then the
# dashboard's card reads this flag and shows a "not available" state instead of offering
# an action that cannot work.


class AiSummaryState(BaseModel):
    available: bool
    message: str


AI_SUMMARY_MESSAGE = "AI Summary is not available yet."


@router.get(
    "/sessions/{session_id}/ai-summary",
    response_model=AiSummaryState,
    operation_id="getSessionAiSummary",
)
def get_session_ai_summary(session: ProjectSession) -> AiSummaryState:
    return AiSummaryState(available=False, message=AI_SUMMARY_MESSAGE)


def _ai_summary_unavailable() -> AuthError:
    return AuthError(503, "AI_SUMMARY_UNAVAILABLE", AI_SUMMARY_MESSAGE)


@router.post(
    "/sessions/{session_id}/ai-summary",
    response_model=AiSummaryState,
    operation_id="createSessionAiSummary",
)
def create_session_ai_summary(session: ProjectSession) -> AiSummaryState:
    raise _ai_summary_unavailable()


@router.put(
    "/sessions/{session_id}/ai-summary",
    response_model=AiSummaryState,
    operation_id="regenerateSessionAiSummary",
)
def regenerate_session_ai_summary(session: ProjectSession) -> AiSummaryState:
    raise _ai_summary_unavailable()
