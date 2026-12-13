"""One owner per project; other owners become admins.

A project's owner is now the one user who created it. Each project keeps its
earliest owner; any other owner becomes an admin, and unused owner invitations
become admin invitations. Roles are text, so the schema does not change.

Revision ID: 0007
Revises: 0006
Create Date: 2026-12-14
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0007"
down_revision: str | None = "0006"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

memberships = sa.table(
    "memberships",
    sa.column("id", sa.Uuid()),
    sa.column("project_id", sa.Uuid()),
    sa.column("role", sa.String()),
    sa.column("created_at", sa.DateTime(timezone=True)),
)
invitations = sa.table("invitations", sa.column("role", sa.String()))


def upgrade() -> None:
    connection = op.get_bind()
    owners = connection.execute(
        sa.select(memberships.c.id, memberships.c.project_id)
        .where(memberships.c.role == "owner")
        .order_by(memberships.c.project_id, memberships.c.created_at, memberships.c.id)
    ).all()
    kept: set[object] = set()
    demoted = []
    for membership_id, project_id in owners:
        if project_id in kept:
            demoted.append(membership_id)
        else:
            kept.add(project_id)
    if demoted:
        connection.execute(
            sa.update(memberships).where(memberships.c.id.in_(demoted)).values(role="admin")
        )
    connection.execute(
        sa.update(invitations).where(invitations.c.role == "owner").values(role="admin")
    )


def downgrade() -> None:
    connection = op.get_bind()
    connection.execute(
        sa.update(memberships).where(memberships.c.role == "admin").values(role="owner")
    )
    connection.execute(
        sa.update(invitations).where(invitations.c.role == "admin").values(role="owner")
    )
