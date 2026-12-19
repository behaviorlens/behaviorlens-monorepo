"""Signals found in recordings, and which detectors have looked at a session.

Revision ID: 0012
Revises: 0011
Create Date: 2026-12-15
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision: str = "0012"
down_revision: str | None = "0011"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

JsonType = sa.JSON().with_variant(JSONB(), "postgresql")


def upgrade() -> None:
    op.add_column("sessions", sa.Column("signals_version", sa.Integer()))
    op.create_table(
        "session_signals",
        sa.Column("id", sa.BigInteger(), primary_key=True),
        sa.Column(
            "project_id",
            sa.Uuid(),
            sa.ForeignKey("projects.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "session_id",
            sa.String(64),
            sa.ForeignKey("sessions.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "attempt_id", sa.String(36), sa.ForeignKey("task_attempts.id", ondelete="SET NULL")
        ),
        sa.Column("kind", sa.String(16), nullable=False),
        sa.Column("start_ms", sa.BigInteger(), nullable=False),
        sa.Column("end_ms", sa.BigInteger(), nullable=False),
        sa.Column("count", sa.Integer(), nullable=False),
        sa.Column("page_url", sa.Text()),
        sa.Column("events", JsonType, nullable=False),
    )
    for column in ("project_id", "session_id", "attempt_id"):
        op.create_index(f"ix_session_signals_{column}", "session_signals", [column])


def downgrade() -> None:
    op.drop_table("session_signals")
    op.drop_column("sessions", "signals_version")
