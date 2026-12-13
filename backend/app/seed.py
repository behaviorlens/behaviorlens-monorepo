"""Create the demo organization, its projects and the demo accounts if they do not exist.

Run with: python -m app.seed

The demo reviewer signs in to the dashboard with BL_DEMO_USERNAME and BL_DEMO_PASSWORD
(see app/config.py for the defaults). In development the seed also adds the accounts in
DEMO_TEAM, which share that password, and the Partner Site project, so memberships and
roles can be tried without setting them up by hand. These accounts have a published
password, so they are created in development only.

Running it again creates only what is missing, and puts every seeded membership back
with its seeded role: removing or promoting a seeded account lasts until the next run.
It never changes an existing account's password or name, but puts each demo account's
picture back: it uploads the photo in app/seed_avatars to object storage, where the
API serves it (app/avatars.py). Storage may still be starting on a fresh stack, so the
first upload waits for it up to PHOTO_STORE_WAIT_SECONDS once per run; if it never
answers, the accounts keep whatever picture they had.
"""

import logging
import time
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import hash_password
from app.avatars import avatar_key, avatar_url
from app.config import get_settings
from app.db import get_sessionmaker
from app.models import Membership, Organization, Project, User
from app.storage import ObjectStore, get_object_store

logger = logging.getLogger(__name__)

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
# Development only: a second project, owned by demo-owner, where the demo reviewer is an admin.
PARTNER_SITE_SLUG = "partner-site"
PARTNER_SITE_KEY = "pk_partner_site_local"

# Development only: the demo reviewer's teammates, as (username, display name,
# {project slug: role}). The demo reviewer owns every project but Partner Site, where it
# is an admin; a project has exactly one owner.
# Each demo account's picture: <username>.jpg here, an Unsplash portrait (see CREDITS.md).
DEMO_AVATAR_DIR = Path(__file__).parent / "seed_avatars"

DEMO_TEAM = [
    ("demo-owner", "Alex Kim", {DEMO_PROJECT_SLUG: "admin", PARTNER_SITE_SLUG: "owner"}),
    ("demo-member", "Sam Lee", {DEMO_PROJECT_SLUG: "member", PARTNER_SITE_SLUG: "member"}),
    ("demo-viewer", "Riley Park", {DEMO_PROJECT_SLUG: "member"}),
    ("demo-outsider", "Jordan Diaz", {}),
]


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


def _seed_partner_site(session: Session, organization: Organization) -> Project:
    project = session.scalar(select(Project).where(Project.slug == PARTNER_SITE_SLUG))
    if project is None:
        project = Project(
            organization_id=organization.id,
            name="Partner Site",
            slug=PARTNER_SITE_SLUG,
            site_url="http://localhost:5174",
            ingest_key=PARTNER_SITE_KEY,
            allowed_origins=DEMO_ORIGINS,
        )
        session.add(project)
        session.flush()
    return project


# How long one seed run waits for object storage before giving up on the demo photos.
# Compose starts the API once SeaweedFS has started, not once it answers, so on a
# fresh stack the first upload can come too early.
PHOTO_STORE_WAIT_SECONDS = 30.0


class _PhotoStore:
    """Object storage for the demo photos during one seed run. The first uploads retry
    until PHOTO_STORE_WAIT_SECONDS have passed; after that, storage that still fails is
    skipped for the rest of the run, as where there is none (CI's API job)."""

    def __init__(self, wait_seconds: float = PHOTO_STORE_WAIT_SECONDS) -> None:
        self._store: ObjectStore = get_object_store()
        self._deadline = time.monotonic() + wait_seconds
        self._given_up = False

    def put(self, key: str, data: bytes) -> bool:
        if self._given_up:
            return False
        delay = 0.5
        while True:
            try:
                self._store.put(key, data)
                return True
            except Exception:
                if time.monotonic() + delay > self._deadline:
                    logger.warning(
                        "Object storage did not answer; demo photos are not stored",
                        exc_info=True,
                    )
                    self._given_up = True
                    return False
                time.sleep(delay)
                delay = min(delay * 2, 4.0)


def _seed_account(
    session: Session, username: str, display_name: str, password_hash: str, photos: _PhotoStore
) -> User:
    user = session.scalar(select(User).where(User.username == username))
    if user is None:
        user = User(
            username=username,
            email=f"{username}@behaviorlens.test",
            display_name=display_name,
            password_hash=password_hash,
        )
        session.add(user)
        session.flush()
    _seed_avatar(user, photos)
    return user


def _seed_avatar(user: User, photos: _PhotoStore) -> None:
    """Stores the account's demo photo and points its avatar_url at the API's copy."""
    photo = DEMO_AVATAR_DIR / f"{user.username}.jpg"
    if photo.is_file() and photos.put(avatar_key(user.id), photo.read_bytes()):
        user.avatar_url = avatar_url(user.id)


def _seed_membership(session: Session, project: Project, user: User, role: str) -> None:
    membership = session.scalar(
        select(Membership).where(Membership.project_id == project.id, Membership.user_id == user.id)
    )
    if membership is None:
        session.add(Membership(project_id=project.id, user_id=user.id, role=role))
    else:
        membership.role = role


def _seed_demo_users(session: Session, organization: Organization, projects: list[Project]) -> bool:
    """Adds the demo reviewer, its teammates and Partner Site. Development only."""
    settings = get_settings()
    if settings.environment != "development":
        return False
    password_hash = hash_password(settings.demo_password)
    photos = _PhotoStore()
    reviewer = _seed_account(
        session, settings.demo_username, "Demo Reviewer", password_hash, photos
    )
    for project in projects:
        _seed_membership(session, project, reviewer, "owner")
    partner_site = _seed_partner_site(session, organization)
    _seed_membership(session, partner_site, reviewer, "admin")
    by_slug = {project.slug: project for project in [*projects, partner_site]}
    for username, display_name, roles in DEMO_TEAM:
        user = _seed_account(session, username, display_name, password_hash, photos)
        for slug, role in roles.items():
            _seed_membership(session, by_slug[slug], user, role)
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
        seeded_user = _seed_demo_users(
            session, organization, [project, load_test, agent_experiments]
        )
        session.commit()
        return seeded_user


if __name__ == "__main__":
    with_user = seed()
    print("Seeded demo organization and projects.")
    if with_user:
        usernames = [get_settings().demo_username, *(username for username, _, _ in DEMO_TEAM)]
        print(f"Demo accounts: {', '.join(usernames)} (password: BL_DEMO_PASSWORD).")
    else:
        print("Not in development: no demo accounts were created.")
