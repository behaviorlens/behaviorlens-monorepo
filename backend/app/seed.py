"""Create the demo organization, its projects and the demo reviewer if they do not exist.

Run with: python -m app.seed

The demo reviewer signs in to the dashboard with BL_DEMO_USERNAME and BL_DEMO_PASSWORD
(see app/config.py for the defaults). That account has a published password, so it is
created in development only.
"""

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import hash_password
from app.config import get_settings
from app.db import get_sessionmaker
from app.models import Membership, Organization, Project, User

DEMO_ORG_SLUG = "demo"
DEMO_PROJECT_SLUG = "demo-shop"
# Public ingest key the demo shop's snippet uses. Public by design (it sits in a
# script tag), so it is fine to commit.
DEMO_INGEST_KEY = "pk_demo_shop_local"
DEMO_ORIGINS = ["http://localhost:5174", "http://127.0.0.1:5174"]
# Separate project for `npm run load:ingest`, so load tests never fill the demo dashboard.
LOAD_TEST_SLUG = "load-test"
LOAD_TEST_KEY = "pk_load_test_local"
# Shared destination for local agent experiments, separate from demo-shop visits.
AGENT_EXPERIMENTS_SLUG = "agent-experiments"
AGENT_EXPERIMENTS_KEY = "pk_agent_experiments_local"


def seed_agent_experiments(session: Session, organization: Organization) -> Project:
    """Create the experiments project without overwriting existing project settings."""
    project = session.scalar(
        select(Project).where(
            Project.organization_id == organization.id, Project.slug == AGENT_EXPERIMENTS_SLUG
        )
    )
    if project is None:
        project = Project(
            organization_id=organization.id,
            name="Agent Experiments",
            slug=AGENT_EXPERIMENTS_SLUG,
            site_url="http://localhost:9999",
            ingest_key=AGENT_EXPERIMENTS_KEY,
            allowed_origins=["http://localhost:9999", "http://127.0.0.1:9999"],
        )
        session.add(project)
        session.flush()
    return project


def _seed_demo_user(session: Session, projects: list[Project]) -> bool:
    """Adds the demo reviewer as an owner of the demo projects. Development only."""
    settings = get_settings()
    if settings.environment != "development":
        return False
    user = session.scalar(select(User).where(User.username == settings.demo_username))
    if user is None:
        user = User(
            username=settings.demo_username,
            email=f"{settings.demo_username}@behaviorlens.test",
            display_name="Demo Reviewer",
            password_hash=hash_password(settings.demo_password),
        )
        session.add(user)
        session.flush()
    for project in projects:
        membership = session.scalar(
            select(Membership).where(
                Membership.project_id == project.id, Membership.user_id == user.id
            )
        )
        if membership is None:
            session.add(Membership(project_id=project.id, user_id=user.id, role="owner"))
    return True


def seed() -> bool:
    """Returns whether the demo reviewer was seeded."""
    with get_sessionmaker()() as session:
        organization = session.scalar(
            select(Organization).where(Organization.slug == DEMO_ORG_SLUG)
        )
        if organization is None:
            organization = Organization(name="Demo Team", slug=DEMO_ORG_SLUG)
            session.add(organization)
            session.flush()

        project = session.scalar(
            select(Project).where(
                Project.organization_id == organization.id, Project.slug == DEMO_PROJECT_SLUG
            )
        )
        if project is None:
            project = Project(
                organization_id=organization.id,
                name="Demo Shop",
                slug=DEMO_PROJECT_SLUG,
                site_url="http://localhost:5174",
                ingest_key=DEMO_INGEST_KEY,
                allowed_origins=DEMO_ORIGINS,
            )
            session.add(project)
        else:
            project.ingest_key = DEMO_INGEST_KEY
            project.allowed_origins = DEMO_ORIGINS

        load_test = session.scalar(
            select(Project).where(
                Project.organization_id == organization.id, Project.slug == LOAD_TEST_SLUG
            )
        )
        if load_test is None:
            load_test = Project(
                organization_id=organization.id,
                name="Load Test",
                slug=LOAD_TEST_SLUG,
                site_url="http://localhost:5174",
                ingest_key=LOAD_TEST_KEY,
                allowed_origins=DEMO_ORIGINS,
                retention_days=7,
            )
            session.add(load_test)
        session.flush()
        agent_experiments = seed_agent_experiments(session, organization)
        seeded_user = _seed_demo_user(session, [project, load_test, agent_experiments])
        session.commit()
        return seeded_user


if __name__ == "__main__":
    with_user = seed()
    print("Seeded demo organization and projects.")
    if with_user:
        print(f"Demo reviewer: {get_settings().demo_username} (password: BL_DEMO_PASSWORD).")
    else:
        print("Not in development: no demo reviewer was created.")
