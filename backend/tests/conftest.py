from collections.abc import Iterator
from dataclasses import dataclass, field

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.auth import CSRF_HEADER, start_session
from app.config import get_settings
from app.db import get_db
from app.models import Base, Membership, Organization, Project, User
from app.ratelimit import (
    AllowAllAuthRateLimiter,
    AllowAllRateLimiter,
    get_auth_rate_limiter,
    get_rate_limiter,
)
from app.session_lifecycle import get_enqueue, get_enqueue_evaluation
from app.storage import MemoryObjectStore, get_object_store

PROJECT_KEY = "pk_test_project"
PROJECT_ORIGIN = "http://shop.test"
OTHER_PROJECT_KEY = "pk_other_project"


@dataclass
class Harness:
    # Signed in as "reviewer", an owner of the "shop" project.
    client: TestClient
    make_session: sessionmaker[Session]
    store: MemoryObjectStore
    project_id: str
    app: FastAPI
    enqueued: list[str] = field(default_factory=list)
    # Sessions queued for grading; nothing grades them unless the test does.
    evaluations: list[str] = field(default_factory=list)

    def anonymous(self) -> TestClient:
        """A client with no sign-in."""
        return TestClient(self.app)

    def signed_in(
        self, username: str, project: str | None = None, role: str = "member"
    ) -> TestClient:
        """A client signed in as a new user, optionally a member of the project slug."""
        with self.make_session() as db:
            client = _signed_in_client(self.app, db, username, project, role)
            db.commit()
        return client


def _signed_in_client(
    app: FastAPI, db: Session, username: str, project: str | None, role: str
) -> TestClient:
    # "!" is not an argon2 hash, so nobody can log in as this user with a password.
    user = User(
        username=username,
        email=f"{username}@example.test",
        display_name=username.title(),
        password_hash="!",
    )
    db.add(user)
    db.flush()
    if project:
        project_id = db.scalars(select(Project.id).where(Project.slug == project)).one()
        db.add(Membership(project_id=project_id, user_id=user.id, role=role))
    session, token = start_session(db, user)
    client = TestClient(app, headers={CSRF_HEADER: session.csrf_token})
    client.cookies.set(get_settings().session_cookie_name, token)
    return client


@pytest.fixture
def harness(monkeypatch: pytest.MonkeyPatch) -> Iterator[Harness]:
    """An app on in-memory SQLite and object storage, with two projects ("shop" and
    "other") and a client signed in as an owner of "shop"."""
    engine = create_engine(
        "sqlite+pysqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    make_session = sessionmaker(bind=engine, expire_on_commit=False)
    with make_session() as db:
        organization = Organization(name="Test", slug="test")
        db.add(organization)
        db.flush()
        project = Project(
            organization_id=organization.id,
            name="Shop",
            slug="shop",
            site_url=PROJECT_ORIGIN,
            ingest_key=PROJECT_KEY,
            allowed_origins=[PROJECT_ORIGIN],
        )
        db.add(project)
        db.add(
            Project(
                organization_id=organization.id,
                name="Other",
                slug="other",
                site_url="http://other.test",
                ingest_key=OTHER_PROJECT_KEY,
                allowed_origins=["http://other.test"],
            )
        )
        db.commit()
        project_id = str(project.id)

    from app import seed, tasks
    from app.main import create_app

    store = MemoryObjectStore()
    app = create_app()
    with make_session() as db:
        client = _signed_in_client(app, db, "reviewer", "shop", "owner")
        db.commit()
    harness = Harness(
        client=client, make_session=make_session, store=store, project_id=project_id, app=app
    )

    def override_db() -> Iterator[Session]:
        with make_session() as db:
            yield db

    app.dependency_overrides[get_db] = override_db
    app.dependency_overrides[get_object_store] = lambda: store
    app.dependency_overrides[get_rate_limiter] = AllowAllRateLimiter
    app.dependency_overrides[get_auth_rate_limiter] = AllowAllAuthRateLimiter
    app.dependency_overrides[get_enqueue] = lambda: harness.enqueued.append
    app.dependency_overrides[get_enqueue_evaluation] = lambda: harness.evaluations.append
    # Background jobs reach the same database and store.
    monkeypatch.setattr(tasks, "get_sessionmaker", lambda: make_session)
    monkeypatch.setattr(tasks, "get_object_store", lambda: store)
    # The seed stores the demo accounts' pictures there too.
    monkeypatch.setattr(seed, "get_object_store", lambda: store)
    yield harness
    engine.dispose()
