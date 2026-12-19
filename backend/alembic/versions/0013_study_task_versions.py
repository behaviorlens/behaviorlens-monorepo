"""The task version and title a study's participants get, fixed once someone takes part.

Revision ID: 0013
Revises: 0012
Create Date: 2026-12-15
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0013"
down_revision: str | None = "0012"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("study_tasks", sa.Column("task_version_id", sa.String(36)))
    op.add_column("study_tasks", sa.Column("title", sa.String(200)))
    op.create_foreign_key(
        "fk_study_tasks_task_version_id",
        "study_tasks",
        "task_versions",
        ["task_version_id"],
        ["id"],
    )
    # Studies people already take part in stay as they are today.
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
        WHERE study_id IN (SELECT study_id FROM participants)
        """
    )


def downgrade() -> None:
    op.drop_constraint("fk_study_tasks_task_version_id", "study_tasks", type_="foreignkey")
    op.drop_column("study_tasks", "title")
    op.drop_column("study_tasks", "task_version_id")
