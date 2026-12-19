"""Tasks with versioned criteria, studies, participants and attempts.

Revision ID: 0008
Revises: 0007
Create Date: 2026-12-15
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision: str = "0008"
down_revision: str | None = "0007"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

JsonType = sa.JSON().with_variant(JSONB(), "postgresql")


def _id() -> sa.Column:
    return sa.Column("id", sa.String(36), primary_key=True)


def _ref(column: str, target: str, ondelete: str | None = None, **kw) -> sa.Column:
    kw.setdefault("nullable", False)
    return sa.Column(column, sa.String(36), sa.ForeignKey(target, ondelete=ondelete), **kw)


def _project() -> sa.Column:
    return sa.Column(
        "project_id", sa.Uuid(), sa.ForeignKey("projects.id", ondelete="CASCADE"), nullable=False
    )


def _created_by() -> sa.Column:
    return sa.Column("created_by_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="SET NULL"))


def _time(name: str, nullable: bool = False) -> sa.Column:
    return sa.Column(name, sa.DateTime(timezone=True), nullable=nullable)


def upgrade() -> None:
    op.create_table(
        "tasks",
        _id(),
        _project(),
        sa.Column("title", sa.String(200), nullable=False),
        sa.Column("current_version", sa.Integer(), nullable=False),
        _created_by(),
        _time("created_at"),
        _time("updated_at"),
    )
    op.create_table(
        "task_versions",
        _id(),
        _project(),
        _ref("task_id", "tasks.id", "CASCADE"),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("instructions", sa.Text(), nullable=False),
        sa.Column("start_url", sa.String(2048), nullable=False),
        sa.Column("success_criteria", JsonType, nullable=False),
        sa.Column("failure_criteria", JsonType),
        sa.Column("time_limit_seconds", sa.Integer()),
        _created_by(),
        _time("created_at"),
        sa.UniqueConstraint("task_id", "version", name="uq_task_versions_version"),
    )
    op.create_table(
        "studies",
        _id(),
        _project(),
        sa.Column("name", sa.String(200), nullable=False),
        sa.Column("consent_text", sa.Text(), nullable=False),
        sa.Column("status", sa.String(16), nullable=False),
        _created_by(),
        _time("created_at"),
        _time("updated_at"),
    )
    op.create_table(
        "study_tasks",
        _ref("study_id", "studies.id", "CASCADE", primary_key=True),
        _ref("task_id", "tasks.id", primary_key=True),
        _project(),
        sa.Column("position", sa.Integer(), nullable=False),
    )
    op.create_index("ix_study_tasks_task_id", "study_tasks", ["task_id"])
    op.create_table(
        "participants",
        _id(),
        _project(),
        _ref("study_id", "studies.id"),
        _time("consented_at"),
    )
    op.create_index("ix_participants_study_id", "participants", ["study_id"])
    op.create_table(
        "task_attempts",
        _id(),
        _project(),
        _ref("task_version_id", "task_versions.id"),
        _ref("study_id", "studies.id", nullable=True),
        _ref("participant_id", "participants.id", nullable=True),
        sa.Column("session_id", sa.String(64), sa.ForeignKey("sessions.id", ondelete="CASCADE")),
        _time("started_at"),
        _time("ended_at", nullable=True),
        sa.Column("end_reason", sa.String(16)),
    )
    for column in ("task_version_id", "study_id", "participant_id", "session_id"):
        op.create_index(f"ix_task_attempts_{column}", "task_attempts", [column])
    op.create_index("ix_task_attempts_started", "task_attempts", ["project_id", "started_at"])
    for table in ("tasks", "task_versions", "studies", "study_tasks", "participants"):
        op.create_index(f"ix_{table}_project_id", table, ["project_id"])


def downgrade() -> None:
    for table in (
        "task_attempts",
        "participants",
        "study_tasks",
        "studies",
        "task_versions",
        "tasks",
    ):
        op.drop_table(table)
