"""Helpers the collaboration routes share: ids, timestamps, and looking things up
inside one project."""

import secrets
import uuid
from collections.abc import Iterable
from datetime import UTC, datetime
from typing import Annotated

from fastapi import Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import Db, MemberProject
from app.models import Membership, Project, RecordedSession, User


def new_id() -> str:
    """36 hexadecimal characters, the id format the dashboard uses."""
    return secrets.token_hex(18)


def now() -> datetime:
    return datetime.now(UTC)


def iso(value: datetime) -> str:
    """ISO 8601 in UTC with milliseconds and a trailing Z."""
    # SQLite (tests) returns naive datetimes; they are stored as UTC.
    value = value if value.tzinfo else value.replace(tzinfo=UTC)
    return value.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


def project_session(session_id: str, project: MemberProject, db: Db) -> RecordedSession:
    """The session in the URL, if it belongs to the project in the URL."""
    session = db.get(RecordedSession, session_id)
    if session is None or session.project_id != project.id:
        raise HTTPException(status_code=404, detail="Session not found")
    return session


ProjectSession = Annotated[RecordedSession, Depends(project_session)]


def session_in_project(db: Session, project: Project, session_id: str) -> RecordedSession:
    session = db.get(RecordedSession, session_id)
    if session is None or session.project_id != project.id:
        raise HTTPException(status_code=404, detail="Session not found")
    return session


def users_by_id(db: Session, ids: Iterable[uuid.UUID | None]) -> dict[uuid.UUID, User]:
    wanted = {value for value in ids if value is not None}
    if not wanted:
        return {}
    return {user.id: user for user in db.scalars(select(User).where(User.id.in_(wanted)))}


def username_of(users: dict[uuid.UUID, User], user_id: uuid.UUID | None) -> str:
    user = users.get(user_id) if user_id else None
    return user.username if user else ""


def members_by_username(db: Session, project: Project) -> dict[str, User]:
    """The project's members, by username. Only members can be mentioned or assigned."""
    rows = db.scalars(
        select(User)
        .join(Membership, Membership.user_id == User.id)
        .where(Membership.project_id == project.id)
    )
    return {user.username: user for user in rows}
