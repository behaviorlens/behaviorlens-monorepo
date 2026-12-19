"""The last batch a recorder marked as a checkpoint, to tell complete recordings apart.

Revision ID: 0009
Revises: 0008
Create Date: 2026-12-15
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0009"
down_revision: str | None = "0008"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("sessions", sa.Column("checkpoint_seq", sa.Integer()))


def downgrade() -> None:
    op.drop_column("sessions", "checkpoint_seq")
