"""When a page went away that may have ended the visit, and when a task's tab was closed.

Revision ID: 0014
Revises: 0013
Create Date: 2026-12-16
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0014"
down_revision: str | None = "0013"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("sessions", sa.Column("exit_seq", sa.Integer()))
    op.add_column("sessions", sa.Column("exit_ms", sa.BigInteger()))
    op.add_column("task_attempts", sa.Column("tab_closed_ms", sa.BigInteger()))


def downgrade() -> None:
    op.drop_column("task_attempts", "tab_closed_ms")
    op.drop_column("sessions", "exit_ms")
    op.drop_column("sessions", "exit_seq")
