"""Grading results, and the site variant an attempt ran on.

Revision ID: 0010
Revises: 0009
Create Date: 2026-12-15
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision: str = "0010"
down_revision: str | None = "0009"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

JsonType = sa.JSON().with_variant(JSONB(), "postgresql")


def upgrade() -> None:
    op.add_column("task_attempts", sa.Column("variant", sa.String(64)))
    op.create_table(
        "task_evaluations",
        sa.Column("id", sa.BigInteger(), primary_key=True),
        sa.Column(
            "project_id",
            sa.Uuid(),
            sa.ForeignKey("projects.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "attempt_id",
            sa.String(36),
            sa.ForeignKey("task_attempts.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "task_version_id", sa.String(36), sa.ForeignKey("task_versions.id"), nullable=False
        ),
        sa.Column("evaluator_version", sa.Integer(), nullable=False),
        sa.Column("outcome", sa.String(32), nullable=False),
        sa.Column("reason", sa.String(32), nullable=False),
        sa.Column("recording_complete", sa.Boolean(), nullable=False),
        sa.Column("checks", JsonType, nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_task_evaluations_project_id", "task_evaluations", ["project_id"])
    op.create_index("ix_task_evaluations_attempt_id", "task_evaluations", ["attempt_id"])


def downgrade() -> None:
    op.drop_table("task_evaluations")
    op.drop_column("task_attempts", "variant")
