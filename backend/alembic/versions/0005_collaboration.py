"""Collaboration: notes, replies, mentions, the inbox, bookmarks, reviews and Saved Filters.

Revision ID: 0005
Revises: 0004
Create Date: 2026-11-13
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision: str = "0005"
down_revision: str | None = "0004"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

JsonType = sa.JSON().with_variant(JSONB(), "postgresql")


def _fk(column: str, target: str, ondelete: str, nullable: bool = False, **kw) -> sa.Column:
    kind = sa.String(64) if target == "sessions.id" else sa.Uuid()
    if target in ("notes.id", "note_replies.id"):
        kind = sa.String(36)
    return sa.Column(
        column, kind, sa.ForeignKey(target, ondelete=ondelete), nullable=nullable, **kw
    )


def _project() -> sa.Column:
    return _fk("project_id", "projects.id", "CASCADE")


def _time(name: str, nullable: bool = False) -> sa.Column:
    return sa.Column(name, sa.DateTime(timezone=True), nullable=nullable)


def _stamped(name: str = "created_at") -> sa.Column:
    return sa.Column(name, sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False)


def upgrade() -> None:
    op.create_table(
        "notes",
        sa.Column("id", sa.String(36), primary_key=True),
        _project(),
        _fk("session_id", "sessions.id", "CASCADE"),
        _fk("author_id", "users.id", "SET NULL", nullable=True),
        sa.Column("text", sa.Text(), nullable=False),
        sa.Column("tags", JsonType, nullable=False),
        sa.Column("replay_time_ms", sa.BigInteger(), nullable=False),
        _time("created_at"),
        _time("updated_at"),
    )
    op.create_index("ix_notes_project_id", "notes", ["project_id"])
    op.create_index("ix_notes_session", "notes", ["session_id", "created_at"])

    op.create_table(
        "note_replies",
        sa.Column("id", sa.String(36), primary_key=True),
        _project(),
        _fk("note_id", "notes.id", "CASCADE"),
        _fk("author_id", "users.id", "SET NULL", nullable=True),
        sa.Column("text", sa.Text(), nullable=False),
        _fk("reply_to_id", "note_replies.id", "SET NULL", nullable=True),
        sa.Column("origin_inbox_item_id", sa.String(36)),
        _time("created_at"),
        _time("updated_at"),
        _time("deleted_at", nullable=True),
    )
    op.create_index("ix_note_replies_project_id", "note_replies", ["project_id"])
    op.create_index("ix_note_replies_note", "note_replies", ["note_id", "created_at"])

    op.create_table(
        "note_mentions",
        sa.Column("id", sa.BigInteger(), primary_key=True),
        _project(),
        _fk("note_id", "notes.id", "CASCADE"),
        _fk("reply_id", "note_replies.id", "CASCADE", nullable=True),
        _fk("user_id", "users.id", "CASCADE"),
    )
    op.create_index("ix_note_mentions_note_id", "note_mentions", ["note_id"])

    op.create_table(
        "inbox_items",
        sa.Column("id", sa.String(36), primary_key=True),
        _project(),
        _fk("user_id", "users.id", "CASCADE"),
        _fk("note_id", "notes.id", "CASCADE"),
        _fk("reply_id", "note_replies.id", "CASCADE", nullable=True),
        sa.Column("category", sa.String(16), nullable=False),
        sa.Column("read", sa.Boolean(), nullable=False),
        sa.Column("flagged", sa.Boolean(), nullable=False),
        _time("occurred_at"),
    )
    op.create_index("ix_inbox_items_note_id", "inbox_items", ["note_id"])
    op.create_index("ix_inbox_items_user", "inbox_items", ["project_id", "user_id", "occurred_at"])

    for table in ("bookmarks", "entered_sessions"):
        op.create_table(
            table,
            _fk("session_id", "sessions.id", "CASCADE", primary_key=True),
            _fk("user_id", "users.id", "CASCADE", primary_key=True),
            _project(),
            _stamped(),
        )
        op.create_index(f"ix_{table}_project_id", table, ["project_id"])

    op.create_table(
        "reviews",
        _fk("session_id", "sessions.id", "CASCADE", primary_key=True),
        _project(),
        sa.Column("review_status", sa.String(16), nullable=False),
        sa.Column("priority", sa.String(16), nullable=False),
        _fk("reviewer_id", "users.id", "SET NULL", nullable=True),
        _fk("created_by_id", "users.id", "SET NULL", nullable=True),
        _fk("updated_by_id", "users.id", "SET NULL", nullable=True),
        _time("created_at"),
        _time("updated_at"),
    )
    op.create_index("ix_reviews_project_id", "reviews", ["project_id"])

    op.create_table(
        "saved_filters",
        sa.Column("id", sa.String(36), primary_key=True),
        _project(),
        _fk("user_id", "users.id", "CASCADE"),
        sa.Column("name", sa.String(100), nullable=False),
        sa.Column("filters", JsonType, nullable=False),
        _time("created_at"),
        _time("updated_at"),
    )
    op.create_index(
        "ix_saved_filters_user", "saved_filters", ["project_id", "user_id", "created_at"]
    )


def downgrade() -> None:
    for table in (
        "saved_filters",
        "reviews",
        "entered_sessions",
        "bookmarks",
        "inbox_items",
        "note_mentions",
        "note_replies",
        "notes",
    ):
        op.drop_table(table)
