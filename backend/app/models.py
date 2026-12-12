import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    JSON,
    BigInteger,
    Boolean,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship

# JSONB on Postgres, plain JSON elsewhere (tests run on SQLite).
JsonType = JSON().with_variant(JSONB(), "postgresql")


class Base(DeclarativeBase):
    pass


class TimestampMixin:
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )


class Organization(TimestampMixin, Base):
    """A team that owns projects (a university group, a company)."""

    __tablename__ = "organizations"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    slug: Mapped[str] = mapped_column(String(100), nullable=False, unique=True)

    projects: Mapped[list["Project"]] = relationship(back_populates="organization")


class Project(TimestampMixin, Base):
    """One website being studied. Sessions, tasks and personas belong to a project."""

    __tablename__ = "projects"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    organization_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    # Unique across organizations: dashboard and API URLs name a project by its slug alone.
    slug: Mapped[str] = mapped_column(String(100), nullable=False, unique=True)
    site_url: Mapped[str] = mapped_column(String(2048), nullable=False)
    # Public key embedded in the recorder snippet; safe to expose.
    ingest_key: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)
    # Browser origins allowed to send recordings with this key.
    allowed_origins: Mapped[list[str]] = mapped_column(JsonType, nullable=False, default=list)
    retention_days: Mapped[int] = mapped_column(Integer, nullable=False, default=90)

    organization: Mapped[Organization] = relationship(back_populates="projects")


class User(TimestampMixin, Base):
    """A person who signs in to the dashboard."""

    __tablename__ = "users"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    # Lower-case handle, fixed once chosen: notes, reviews and mentions name people by it.
    username: Mapped[str] = mapped_column(String(32), nullable=False, unique=True)
    email: Mapped[str] = mapped_column(String(320), nullable=False, unique=True)
    display_name: Mapped[str] = mapped_column(String(200), nullable=False)
    avatar_url: Mapped[str | None] = mapped_column(String(2048))
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)


class Membership(TimestampMixin, Base):
    """Lets a user see one project. Owners also manage its members and settings."""

    __tablename__ = "memberships"
    __table_args__ = (
        UniqueConstraint("project_id", "user_id", name="uq_memberships_project_user"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    project_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("projects.id", ondelete="CASCADE"), nullable=False
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    # owner | member
    role: Mapped[str] = mapped_column(String(16), nullable=False, default="member")


class Invitation(TimestampMixin, Base):
    """A single-use link that adds whoever accepts it to a project."""

    __tablename__ = "invitations"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    project_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True
    )
    role: Mapped[str] = mapped_column(String(16), nullable=False, default="member")
    # SHA-256 of the token in the link; the token itself is shown once and never stored.
    token_hash: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)
    created_by: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL")
    )
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    accepted_by: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL")
    )
    accepted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class AuthSession(Base):
    """One dashboard sign-in. The browser holds an opaque cookie; this row is its record."""

    __tablename__ = "auth_sessions"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    # SHA-256 of the cookie value, so a copy of this table cannot be replayed as cookies.
    token_hash: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)
    # Writes must send this back in the X-BL-CSRF header.
    csrf_token: Mapped[str] = mapped_column(String(64), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)


class RecordedSession(TimestampMixin, Base):
    """One recorded visit: a human with the snippet, or a persona run with the agent loader."""

    __tablename__ = "sessions"
    __table_args__ = (
        Index("ix_sessions_project_started", "project_id", "started_at"),
        Index("ix_sessions_status_last_received", "status", "last_received_at"),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    project_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("projects.id", ondelete="CASCADE"), nullable=False
    )
    source: Mapped[str] = mapped_column(String(16), nullable=False, default="human")
    persona_run_id: Mapped[str | None] = mapped_column(String(64))
    task_id: Mapped[str | None] = mapped_column(String(64))
    study_id: Mapped[str | None] = mapped_column(String(64))
    username: Mapped[str | None] = mapped_column(String(200))

    url: Mapped[str | None] = mapped_column(String(4096))
    referrer: Mapped[str | None] = mapped_column(String(4096))
    page_title: Mapped[str | None] = mapped_column(String(1024))
    user_agent: Mapped[str | None] = mapped_column(String(1024))
    browser_info: Mapped[dict[str, Any]] = mapped_column(JsonType, nullable=False, default=dict)

    # active -> completed (closed after idle or an explicit end) | limit_reached | expired
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="active")
    # pending -> processing -> ready | failed (post-processing of a closed session)
    processing_state: Mapped[str] = mapped_column(String(16), nullable=False, default="pending")

    # Client clock (rrweb timestamps, ms since epoch) and server receive times.
    first_event_ms: Mapped[int | None] = mapped_column(BigInteger)
    last_event_ms: Mapped[int | None] = mapped_column(BigInteger)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    first_received_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    last_received_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    event_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    # Activity Log entries (clicks, input runs, scroll runs, selections): what the
    # dashboard shows as the session's events. Kept current while the session is
    # active by the refresh_activity_counts job; activity_counted_at says up to when.
    activity_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    activity_counted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    chunk_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    byte_size: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)

    chunks: Mapped[list["SessionChunk"]] = relationship(
        back_populates="session", order_by="SessionChunk.seq", cascade="all, delete-orphan"
    )
    stats: Mapped["SessionStats | None"] = relationship(
        back_populates="session", cascade="all, delete-orphan", uselist=False
    )


class SessionChunk(Base):
    """One uploaded batch of rrweb events, stored gzip-compressed in object storage."""

    __tablename__ = "session_chunks"
    __table_args__ = (UniqueConstraint("session_id", "seq"),)

    id: Mapped[int] = mapped_column(
        BigInteger().with_variant(Integer(), "sqlite"), primary_key=True
    )
    session_id: Mapped[str] = mapped_column(
        ForeignKey("sessions.id", ondelete="CASCADE"), nullable=False
    )
    seq: Mapped[int] = mapped_column(Integer, nullable=False)
    object_key: Mapped[str] = mapped_column(String(512), nullable=False)
    byte_size: Mapped[int] = mapped_column(Integer, nullable=False)
    event_count: Mapped[int] = mapped_column(Integer, nullable=False)
    first_event_ms: Mapped[int | None] = mapped_column(BigInteger)
    last_event_ms: Mapped[int | None] = mapped_column(BigInteger)
    received_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)

    session: Mapped[RecordedSession] = relationship(back_populates="chunks")


class SessionStats(Base):
    """Numbers computed once a session closes."""

    __tablename__ = "session_stats"

    session_id: Mapped[str] = mapped_column(
        ForeignKey("sessions.id", ondelete="CASCADE"), primary_key=True
    )
    duration_ms: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    page_view_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    page_views: Mapped[list[str]] = mapped_column(JsonType, nullable=False, default=list)
    click_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    input_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    scroll_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    interaction_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    computed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    session: Mapped[RecordedSession] = relationship(back_populates="stats")


# Collaboration. Every table carries project_id, so a query can never cross projects by
# accident. Note, reply, inbox and Saved Filter ids are 36 hexadecimal characters, the
# id format the dashboard already uses for sessions.


class Note(Base):
    """A note a member left on a session at a moment of its replay. Every member sees it."""

    __tablename__ = "notes"
    __table_args__ = (Index("ix_notes_session", "session_id", "created_at"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    project_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True
    )
    session_id: Mapped[str] = mapped_column(
        ForeignKey("sessions.id", ondelete="CASCADE"), nullable=False
    )
    author_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    text: Mapped[str] = mapped_column(Text, nullable=False, default="")
    # A subset of the dashboard's six fixed tags. A session's tags are its notes' tags.
    tags: Mapped[list[str]] = mapped_column(JsonType, nullable=False, default=list)
    replay_time_ms: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    # Changes only when the text is edited.
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)


class NoteReply(Base):
    """A reply in a note's thread, optionally to another reply."""

    __tablename__ = "note_replies"
    __table_args__ = (Index("ix_note_replies_note", "note_id", "created_at"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    project_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True
    )
    note_id: Mapped[str] = mapped_column(ForeignKey("notes.id", ondelete="CASCADE"), nullable=False)
    author_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    text: Mapped[str] = mapped_column(Text, nullable=False)
    reply_to_id: Mapped[str | None] = mapped_column(
        ForeignKey("note_replies.id", ondelete="SET NULL")
    )
    # The inbox item the author was reading when they replied, if any.
    origin_inbox_item_id: Mapped[str | None] = mapped_column(String(36))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    # A deleted reply stays as a row, so replies to it can still say what they answered.
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class NoteMention(Base):
    """A member named with @username in a note (reply_id is null) or in a reply."""

    __tablename__ = "note_mentions"

    id: Mapped[int] = mapped_column(
        BigInteger().with_variant(Integer(), "sqlite"), primary_key=True
    )
    project_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("projects.id", ondelete="CASCADE"), nullable=False
    )
    note_id: Mapped[str] = mapped_column(
        ForeignKey("notes.id", ondelete="CASCADE"), nullable=False, index=True
    )
    reply_id: Mapped[str | None] = mapped_column(ForeignKey("note_replies.id", ondelete="CASCADE"))
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )


class InboxItem(Base):
    """One row of one member's Mentions & Notes list: a note or reply, and why they see it."""

    __tablename__ = "inbox_items"
    __table_args__ = (Index("ix_inbox_items_user", "project_id", "user_id", "occurred_at"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    project_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("projects.id", ondelete="CASCADE"), nullable=False
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    note_id: Mapped[str] = mapped_column(
        ForeignKey("notes.id", ondelete="CASCADE"), nullable=False, index=True
    )
    reply_id: Mapped[str | None] = mapped_column(ForeignKey("note_replies.id", ondelete="CASCADE"))
    # mention: someone named this member | thread: a reply in a thread they are part of
    # | my_note: they wrote it
    category: Mapped[str] = mapped_column(String(16), nullable=False)
    read: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    flagged: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)


class Bookmark(Base):
    """A member's own bookmark on a session."""

    __tablename__ = "bookmarks"

    session_id: Mapped[str] = mapped_column(
        ForeignKey("sessions.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    project_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )


class EnteredSession(Base):
    """A member has opened this session."""

    __tablename__ = "entered_sessions"

    session_id: Mapped[str] = mapped_column(
        ForeignKey("sessions.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    project_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )


class Review(Base):
    """A session's place in the review queue. One per session, shared by the project."""

    __tablename__ = "reviews"

    session_id: Mapped[str] = mapped_column(
        ForeignKey("sessions.id", ondelete="CASCADE"), primary_key=True
    )
    project_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True
    )
    # in_review | resolved
    review_status: Mapped[str] = mapped_column(String(16), nullable=False, default="in_review")
    # low | medium | high | critical
    priority: Mapped[str] = mapped_column(String(16), nullable=False, default="medium")
    reviewer_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL")
    )
    created_by_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL")
    )
    updated_by_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL")
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)


class SavedFilter(Base):
    """A member's own named set of session-list filters."""

    __tablename__ = "saved_filters"
    __table_args__ = (Index("ix_saved_filters_user", "project_id", "user_id", "created_at"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    project_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("projects.id", ondelete="CASCADE"), nullable=False
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    # The dashboard's filter values, stored as it sent them.
    filters: Mapped[dict[str, Any]] = mapped_column(JsonType, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
