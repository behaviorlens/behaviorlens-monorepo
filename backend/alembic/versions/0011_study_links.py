"""Study links, participants' tokens and the one-time codes that open a task.

Revision ID: 0011
Revises: 0010
Create Date: 2026-12-15
"""

import secrets
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0011"
down_revision: str | None = "0010"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _fill(table: str, column: str) -> None:
    """Gives every row already there a random value of its own."""
    rows = sa.table(table, sa.column("id", sa.String), sa.column(column, sa.String))
    connection = op.get_bind()
    for (row_id,) in connection.execute(sa.select(rows.c.id)).all():
        connection.execute(
            rows.update().where(rows.c.id == row_id).values({column: secrets.token_urlsafe(32)})
        )


def upgrade() -> None:
    op.add_column("studies", sa.Column("link_token", sa.String(64)))
    _fill("studies", "link_token")
    op.add_column("participants", sa.Column("token_hash", sa.String(64)))
    _fill("participants", "token_hash")
    op.add_column("task_attempts", sa.Column("code_hash", sa.String(64)))
    op.add_column("task_attempts", sa.Column("code_expires_at", sa.DateTime(timezone=True)))
    op.alter_column("studies", "link_token", nullable=False)
    op.alter_column("participants", "token_hash", nullable=False)
    op.create_unique_constraint("uq_studies_link_token", "studies", ["link_token"])
    op.create_unique_constraint("uq_participants_token_hash", "participants", ["token_hash"])
    op.create_unique_constraint("uq_task_attempts_code_hash", "task_attempts", ["code_hash"])


def downgrade() -> None:
    op.drop_column("task_attempts", "code_expires_at")
    op.drop_column("task_attempts", "code_hash")
    op.drop_column("participants", "token_hash")
    op.drop_column("studies", "link_token")
