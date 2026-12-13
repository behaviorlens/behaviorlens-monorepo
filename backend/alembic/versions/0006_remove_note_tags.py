"""Remove note tags: notes are text only.

Revision ID: 0006
Revises: 0005
Create Date: 2026-12-14
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision: str = "0006"
down_revision: str | None = "0005"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

JsonType = sa.JSON().with_variant(JSONB(), "postgresql")


def upgrade() -> None:
    op.drop_column("notes", "tags")


def downgrade() -> None:
    op.add_column(
        "notes", sa.Column("tags", JsonType, nullable=False, server_default=sa.text("'[]'"))
    )
