from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, update

from app import seed as seed_module
from app.auth import CSRF_HEADER
from app.config import get_settings
from app.models import AuthSession, Invitation, Membership, User
from tests.conftest import Harness

ACCOUNT = {
    "username": "Ada_L",
    "email": "Ada@Example.test",
    "display_name": " Ada Lovelace ",
    "password": "correct horse battery",
}


def _register(client: TestClient, **overrides) -> dict:
    response = client.post("/api/v1/auth/register", json={**ACCOUNT, **overrides})
    assert response.status_code == 201, response.text
    return response.json()


def _csrf(client: TestClient) -> dict[str, str]:
    return {CSRF_HEADER: client.get("/api/v1/me").json()["csrf_token"]}


def test_register_signs_in_and_normalizes_the_account(harness: Harness) -> None:
    client = harness.anonymous()
    body = _register(client)
    assert body["user"] == {
        "username": "ada_l",
        "display_name": "Ada Lovelace",
        "email": "ada@example.test",
        "avatar_url": None,
    }
    assert body["projects"] == []
    me = client.get("/api/v1/me")
    assert me.status_code == 200
    assert me.json()["user"]["username"] == "ada_l"
    with harness.make_session() as db:
        stored = db.scalars(select(User).where(User.username == "ada_l")).one()
        assert ACCOUNT["password"] not in stored.password_hash
        assert stored.password_hash.startswith("$argon2id$")


def test_session_cookie_is_http_only_and_only_its_hash_is_stored(harness: Harness) -> None:
    client = harness.anonymous()
    response = client.post("/api/v1/auth/register", json=ACCOUNT)
    settings = get_settings()
    cookies = response.headers.get_list("set-cookie")
    session_cookie = next(c for c in cookies if c.startswith(f"{settings.session_cookie_name}="))
    csrf_cookie = next(c for c in cookies if c.startswith(f"{settings.csrf_cookie_name}="))
    assert "httponly" in session_cookie.lower()
    assert "samesite=lax" in session_cookie.lower()
    assert "httponly" not in csrf_cookie.lower()
    token = client.cookies.get(settings.session_cookie_name)
    assert token
    with harness.make_session() as db:
        hashes = db.scalars(select(AuthSession.token_hash)).all()
    assert token not in hashes


@pytest.mark.parametrize(
    ("overrides", "status", "code"),
    [
        ({"email": "other@example.test"}, 409, "USERNAME_TAKEN"),
        ({"username": "ADA_L", "email": "other@example.test"}, 409, "USERNAME_TAKEN"),
        ({"username": "someone-else"}, 409, "EMAIL_TAKEN"),
    ],
)
def test_register_rejects_a_taken_username_or_email(
    harness: Harness, overrides: dict, status: int, code: str
) -> None:
    _register(harness.anonymous())
    response = harness.anonymous().post("/api/v1/auth/register", json={**ACCOUNT, **overrides})
    assert response.status_code == status
    assert response.json()["errorCode"] == code


@pytest.mark.parametrize(
    "overrides",
    [
        {"username": "has space"},
        {"username": "ab"},
        {"username": "dot.name"},
        {"email": "not-an-email"},
        {"password": "short"},
        {"display_name": "   "},
    ],
)
def test_register_validates_its_fields(harness: Harness, overrides: dict) -> None:
    response = harness.anonymous().post("/api/v1/auth/register", json={**ACCOUNT, **overrides})
    assert response.status_code == 422


@pytest.mark.parametrize("name", ["ada_l", "ADA_L", "ada@example.test", " Ada@Example.test "])
def test_login_accepts_username_or_email(harness: Harness, name: str) -> None:
    _register(harness.anonymous())
    client = harness.anonymous()
    response = client.post(
        "/api/v1/auth/login", json={"username": name, "password": ACCOUNT["password"]}
    )
    assert response.status_code == 200
    assert client.get("/api/v1/me").json()["user"]["username"] == "ada_l"


@pytest.mark.parametrize(
    "credentials",
    [
        {"username": "ada_l", "password": "wrong password"},
        {"username": "nobody", "password": ACCOUNT["password"]},
        # The harness user has no usable password hash at all.
        {"username": "reviewer", "password": "!"},
    ],
)
def test_login_rejects_wrong_credentials_the_same_way(harness: Harness, credentials: dict) -> None:
    _register(harness.anonymous())
    client = harness.anonymous()
    response = client.post("/api/v1/auth/login", json=credentials)
    assert response.status_code == 401
    assert response.json()["errorCode"] == "INVALID_CREDENTIALS"
    assert client.get("/api/v1/me").status_code == 401


def test_me_lists_the_projects_the_user_belongs_to(harness: Harness) -> None:
    body = harness.client.get("/api/v1/me").json()
    assert body["user"]["username"] == "reviewer"
    assert [(project["slug"], project["role"]) for project in body["projects"]] == [
        ("shop", "owner")
    ]
    assert body["projects"][0]["id"] == harness.project_id


def test_signed_out_requests_answer_401(harness: Harness) -> None:
    response = harness.anonymous().get("/api/v1/me")
    assert response.status_code == 401
    assert response.json()["errorCode"] == "NOT_SIGNED_IN"


def test_logout_ends_the_session(harness: Harness) -> None:
    client = harness.anonymous()
    _register(client)
    token = client.cookies.get(get_settings().session_cookie_name)
    assert client.post("/api/v1/auth/logout", headers=_csrf(client)).status_code == 204
    assert client.get("/api/v1/me").status_code == 401
    # The cookie value is dead on the server, not only cleared in the browser.
    replayed = harness.anonymous()
    replayed.cookies.set(get_settings().session_cookie_name, token)
    assert replayed.get("/api/v1/me").status_code == 401


def test_writes_need_the_csrf_header(harness: Harness) -> None:
    client = harness.anonymous()
    _register(client)
    missing = client.post("/api/v1/auth/logout")
    assert missing.status_code == 403
    assert missing.json()["errorCode"] == "CSRF_TOKEN_REQUIRED"
    assert client.post("/api/v1/auth/logout", headers={CSRF_HEADER: "wrong"}).status_code == 403
    assert client.get("/api/v1/me").status_code == 200


def test_expired_session_is_signed_out(harness: Harness) -> None:
    with harness.make_session() as db:
        db.execute(update(AuthSession).values(expires_at=datetime.now(UTC) - timedelta(seconds=1)))
        db.commit()
    assert harness.client.get("/api/v1/me").status_code == 401
    assert harness.client.get("/api/v1/projects/shop/sessions").status_code == 401


def test_invitation_adds_a_member_once(harness: Harness) -> None:
    created = harness.client.post("/api/v1/projects/shop/invitations", json={})
    assert created.status_code == 201
    invitation = created.json()
    assert invitation["role"] == "member"
    assert invitation["project"] == "shop"
    with harness.make_session() as db:
        assert invitation["token"] not in db.scalars(select(Invitation.token_hash)).all()

    newcomer = harness.signed_in("newcomer")
    assert newcomer.get("/api/v1/projects/shop/sessions").status_code == 404
    accept = f"/api/v1/auth/invitations/{invitation['token']}/accept"
    accepted = newcomer.post(accept)
    assert accepted.status_code == 200
    assert accepted.json()["project"] == {
        "id": harness.project_id,
        "slug": "shop",
        "name": "Shop",
        "role": "member",
    }
    assert newcomer.get("/api/v1/projects/shop/sessions").status_code == 200
    # Accepting again as the same member is harmless; nobody else can reuse the link.
    assert newcomer.post(accept).status_code == 200
    second = harness.signed_in("second")
    refused = second.post(accept)
    assert refused.status_code == 404
    assert refused.json()["errorCode"] == "INVITATION_INVALID"
    assert second.get("/api/v1/projects/shop/sessions").status_code == 404


def test_invitation_can_grant_ownership(harness: Harness) -> None:
    token = harness.client.post("/api/v1/projects/shop/invitations", json={"role": "owner"}).json()[
        "token"
    ]
    co_owner = harness.signed_in("co-owner")
    assert co_owner.post(f"/api/v1/auth/invitations/{token}/accept").status_code == 200
    assert co_owner.post("/api/v1/projects/shop/invitations", json={}).status_code == 201


def test_only_owners_create_invitations(harness: Harness) -> None:
    member = harness.signed_in("member", "shop")
    response = member.post("/api/v1/projects/shop/invitations", json={})
    assert response.status_code == 403
    assert response.json()["errorCode"] == "OWNER_REQUIRED"
    outsider = harness.signed_in("outsider")
    assert outsider.post("/api/v1/projects/shop/invitations", json={}).status_code == 404
    assert harness.anonymous().post("/api/v1/projects/shop/invitations", json={}).status_code == 401


def test_expired_or_unknown_invitation_is_refused(harness: Harness) -> None:
    token = harness.client.post("/api/v1/projects/shop/invitations", json={}).json()["token"]
    with harness.make_session() as db:
        db.execute(update(Invitation).values(expires_at=datetime.now(UTC) - timedelta(seconds=1)))
        db.commit()
    newcomer = harness.signed_in("newcomer")
    assert newcomer.post(f"/api/v1/auth/invitations/{token}/accept").status_code == 404
    assert newcomer.post("/api/v1/auth/invitations/unknown/accept").status_code == 404
    assert harness.anonymous().post(f"/api/v1/auth/invitations/{token}/accept").status_code == 401


def test_seed_creates_a_demo_reviewer_who_can_sign_in(
    harness: Harness, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(seed_module, "get_sessionmaker", lambda: harness.make_session)
    assert seed_module.seed() is True
    assert seed_module.seed() is True  # running it again changes nothing
    settings = get_settings()
    client = harness.anonymous()
    response = client.post(
        "/api/v1/auth/login",
        json={"username": settings.demo_username, "password": settings.demo_password},
    )
    assert response.status_code == 200
    assert sorted(
        (project["slug"], project["role"]) for project in response.json()["projects"]
    ) == [("agent-experiments", "owner"), ("demo-shop", "owner"), ("load-test", "owner")]
    assert client.get("/api/v1/projects/demo-shop/sessions").status_code == 200
    assert client.get("/api/v1/projects/agent-experiments/sessions").status_code == 200
    experiments = client.get("/api/v1/projects/agent-experiments").json()
    assert experiments["name"] == "Agent Experiments"
    assert experiments["ingest_key"] == seed_module.AGENT_EXPERIMENTS_KEY
    with harness.make_session() as db:
        assert len(db.scalars(select(Membership)).all()) == 4  # the harness reviewer + three


def test_seed_creates_no_demo_reviewer_outside_development(
    harness: Harness, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(seed_module, "get_sessionmaker", lambda: harness.make_session)
    monkeypatch.setattr(get_settings(), "environment", "production")
    assert seed_module.seed() is False
    with harness.make_session() as db:
        usernames = db.scalars(select(User.username)).all()
    assert get_settings().demo_username not in usernames
