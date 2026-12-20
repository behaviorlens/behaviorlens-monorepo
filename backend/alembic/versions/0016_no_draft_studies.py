"""Studies are created open: there are no drafts, and every study keeps its tasks' versions.

Deletes the drafts. Nobody can have taken part in one.

Revision ID: 0016
Revises: 0015
Create Date: 2026-12-20
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0016"
down_revision: str | None = "0015"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # Their study_tasks go with them.
    op.execute("DELETE FROM studies WHERE status = 'draft'")
    # Studies opened before opening fixed the versions, and that nobody has joined yet.
    op.execute(
        """
        UPDATE study_tasks SET
            task_version_id = (
                SELECT task_versions.id FROM task_versions
                JOIN tasks ON tasks.id = task_versions.task_id
                    AND tasks.current_version = task_versions.version
                WHERE tasks.id = study_tasks.task_id
            ),
            title = (SELECT tasks.title FROM tasks WHERE tasks.id = study_tasks.task_id)
        WHERE task_version_id IS NULL
        """
    )
    op.alter_column("study_tasks", "task_version_id", existing_type=sa.String(36), nullable=False)
    op.alter_column("study_tasks", "title", existing_type=sa.String(200), nullable=False)


def downgrade() -> None:
    # The deleted drafts do not come back.
    op.alter_column("study_tasks", "title", existing_type=sa.String(200), nullable=True)
    op.alter_column("study_tasks", "task_version_id", existing_type=sa.String(36), nullable=True)
