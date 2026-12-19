"""Sessions no longer keep the page the visitor came from.

Revision ID: 0015
Revises: 0014
Create Date: 2026-12-18
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0015"
down_revision: str | None = "0014"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.drop_column("sessions", "referrer")


def downgrade() -> None:
    op.add_column("sessions", sa.Column("referrer", sa.String(4096)))
