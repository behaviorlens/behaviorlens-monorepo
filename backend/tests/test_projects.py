import pytest
from sqlalchemy import select

from app.models import Note, Organization, Project, RecordedSession, SavedFilter
from app.projects_api import slug_from_name
from app.ratelimit import get_auth_rate_limiter
from tests.conftest import OTHER_PROJECT_KEY, PROJECT_KEY, PROJECT_ORIGIN, Harness

SETTINGS = {
    "name": "Shop renamed",
    "site_url": "https://shop.example.test/start",
    "allowed_origins": ["https://Shop.example.test/", "http://localhost:5174"],
    "retention_days": 30,
}


def _batch(harness: Harness, key: str, origin: str):
    return harness.anonymous().post(
        "/ingest/v1/sessions/0123456789abcdef0123456789abcdef0123/events",
        json={"seq": 0, "events": []},
        headers={"X-BL-Project-Key": key, "Origin": origin},
    )


def test_create_project_makes_the_creator_its_owner(harness: Harness) -> None:
    founder = harness.signed_in("founder")
    created = founder.post(
        "/api/v1/projects", json={"name": "  My Store! ", "site_url": "https://store.example.test"}
    )
    assert created.status_code == 201, created.text
    body = created.json()
    assert body["name"] == "My Store!"
    assert body["slug"] == "my-store"
    assert body["allowed_origins"] == ["https://store.example.test"]
    assert body["retention_days"] == 90
    assert body["ingest_key"].startswith("pk_") and body["ingest_key"] in body["snippet"]
    assert founder.get("/api/v1/me").json()["projects"] == [
        {"id": body["id"], "slug": "my-store", "name": "My Store!", "role": "owner"}
    ]
    # Nobody else can see it, and the new key records from the site's own origin.
    assert harness.client.get("/api/v1/projects/my-store").status_code == 404
    assert _batch(harness, body["ingest_key"], "https://store.example.test").status_code == 202
    with harness.make_session() as db:
        project = db.scalars(select(Project).where(Project.slug == "my-store")).one()
        organization = db.get(Organization, project.organization_id)
        assert organization is not None and organization.slug == "user-founder"


def test_a_users_projects_share_one_organization(harness: Harness) -> None:
    founder = harness.signed_in("founder")
    for name in ("First site", "Second site"):
        body = {"name": name, "site_url": "https://example.test"}
        assert founder.post("/api/v1/projects", json=body).status_code == 201
    with harness.make_session() as db:
        organizations = db.scalars(
            select(Project.organization_id).where(Project.slug.in_(["first-site", "second-site"]))
        ).all()
    assert len(set(organizations)) == 1


@pytest.mark.parametrize(
    ("name", "slug"),
    [
        ("Ürün Analizi", "urun-analizi"),
        ("Şimşek Çay & Kahve", "simsek-cay-kahve"),
        ("Iğdır Işık Ödev", "igdir-isik-odev"),
        ("Crème brûlée", "creme-brulee"),
        ("  My Store! ", "my-store"),
        ("a" * 60, "a" * 48),
        ("!!!", ""),
    ],
)
def test_slug_from_name_converts_letters_instead_of_dropping_them(name: str, slug: str) -> None:
    assert slug_from_name(name) == slug


def test_a_taken_slug_made_from_the_name_gets_a_number(harness: Harness) -> None:
    founder = harness.signed_in("founder")
    slugs = [
        founder.post("/api/v1/projects", json={"name": name, "site_url": "https://a.test"}).json()[
            "slug"
        ]
        for name in ("Shop", "shop!", "SHOP")
    ]
    assert slugs == ["shop-2", "shop-3", "shop-4"]
    long_name = "b" * 60
    first = founder.post("/api/v1/projects", json={"name": long_name, "site_url": "https://a.test"})
    second = founder.post(
        "/api/v1/projects", json={"name": long_name, "site_url": "https://a.test"}
    )
    assert first.json()["slug"] == "b" * 48
    assert second.json()["slug"] == "b" * 46 + "-2"


@pytest.mark.parametrize("name", ["", "QA", "  a  ", "Ab "])
def test_project_names_have_at_least_three_characters(harness: Harness, name: str) -> None:
    founder = harness.signed_in("founder")
    body = {"name": name, "site_url": "https://a.test"}
    assert founder.post("/api/v1/projects", json=body).status_code == 422
    assert (
        harness.client.put("/api/v1/projects/shop", json={**SETTINGS, "name": name}).status_code
        == 422
    )


@pytest.mark.parametrize(
    ("body", "status", "code"),
    [
        ({"name": "Anything", "slug": "OTHER", "site_url": "https://a.test"}, 409, "SLUG_TAKEN"),
        ({"name": "!!!", "site_url": "https://a.test"}, 422, "SLUG_INVALID"),
        ({"name": "日本語", "site_url": "https://a.test"}, 422, "SLUG_INVALID"),
        (
            {"name": "Ok name", "slug": "has space", "site_url": "https://a.test"},
            422,
            "SLUG_INVALID",
        ),
        (
            {
                "name": "Id-like",
                "slug": "0123456789abcdef0123456789abcdef",
                "site_url": "https://a.test",
            },
            422,
            "SLUG_INVALID",
        ),
    ],
)
def test_create_project_rejects_a_taken_or_unusable_slug(
    harness: Harness, body: dict, status: int, code: str
) -> None:
    response = harness.signed_in("founder").post("/api/v1/projects", json=body)
    assert response.status_code == status
    assert response.json()["errorCode"] == code


@pytest.mark.parametrize(
    "body",
    [
        {"name": "Site", "site_url": "store.example.test"},
        {"name": "Site", "site_url": "ftp://store.example.test"},
        {"name": "   ", "site_url": "https://store.example.test"},
        {"site_url": "https://store.example.test"},
    ],
)
def test_create_project_validates_its_fields(harness: Harness, body: dict) -> None:
    assert harness.signed_in("founder").post("/api/v1/projects", json=body).status_code == 422


def test_owner_replaces_the_settings(harness: Harness) -> None:
    response = harness.client.put("/api/v1/projects/shop", json=SETTINGS)
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["name"] == "Shop renamed"
    assert body["slug"] == "shop"  # the URL name never changes
    assert body["site_url"] == "https://shop.example.test/start"
    assert body["allowed_origins"] == ["https://shop.example.test", "http://localhost:5174"]
    assert body["retention_days"] == 30
    assert harness.client.get("/api/v1/projects/shop").json() == body
    # Ingest follows the new list at once.
    assert _batch(harness, PROJECT_KEY, "https://shop.example.test").status_code == 202
    assert _batch(harness, PROJECT_KEY, PROJECT_ORIGIN).status_code == 403


@pytest.mark.parametrize(
    "change",
    [
        {"allowed_origins": ["not a url"]},
        {"allowed_origins": ["https://a.test"] * 2 + [f"https://s{n}.test" for n in range(20)]},
        {"retention_days": 0},
        {"site_url": "nope"},
        {"name": ""},
    ],
)
def test_update_validates_its_fields(harness: Harness, change: dict) -> None:
    response = harness.client.put("/api/v1/projects/shop", json={**SETTINGS, **change})
    assert response.status_code == 422
    assert harness.client.get("/api/v1/projects/shop").json()["name"] == "Shop"


def test_only_the_owner_changes_settings_keys_roles_and_deletes(harness: Harness) -> None:
    harness.signed_in("zoe", "shop")
    for username in ("member", "admin"):
        client = harness.signed_in(username, "shop", role=username)
        for method, path, body in [
            ("PUT", "/api/v1/projects/shop", SETTINGS),
            ("POST", "/api/v1/projects/shop/ingest-key", None),
            ("PUT", "/api/v1/projects/shop/users/zoe", {"role": "admin"}),
            ("DELETE", "/api/v1/projects/shop", {"name": "Shop"}),
        ]:
            response = client.request(method, path, json=body)
            assert response.status_code == 403, f"{username}: {method} {path}"
            assert response.json()["errorCode"] == "OWNER_REQUIRED"
        # Everyone still reads the settings and the member list.
        assert client.get("/api/v1/projects/shop").json()["ingest_key"] == PROJECT_KEY
        assert client.get("/api/v1/projects/shop/users").status_code == 200


def test_rotating_the_ingest_key_retires_the_old_one(harness: Harness) -> None:
    response = harness.client.post("/api/v1/projects/shop/ingest-key")
    assert response.status_code == 200
    new_key = response.json()["ingest_key"]
    assert new_key != PROJECT_KEY and new_key.startswith("pk_")
    assert new_key in response.json()["snippet"]
    assert _batch(harness, PROJECT_KEY, PROJECT_ORIGIN).status_code == 401
    assert _batch(harness, new_key, PROJECT_ORIGIN).status_code == 202


def test_users_lists_only_this_projects_members(harness: Harness) -> None:
    harness.signed_in("zoe", "shop")
    harness.signed_in("outsider", "other")
    body = harness.client.get("/api/v1/projects/shop/users").json()
    assert body["total"] == 2
    assert [(user["username"], user["role"]) for user in body["items"]] == [
        ("reviewer", "owner"),
        ("zoe", "member"),
    ]
    assert body["items"][1] == {
        "username": "zoe",
        "display_name": "Zoe",
        "email": "zoe@example.test",
        "avatar_url": None,
        "role": "member",
    }


def test_owner_removes_a_member_who_then_loses_access(harness: Harness) -> None:
    member = harness.signed_in("member", "shop")
    assert member.get("/api/v1/projects/shop/sessions").status_code == 200
    assert harness.client.delete("/api/v1/projects/shop/users/Member").status_code == 204
    assert member.get("/api/v1/projects/shop/sessions").status_code == 404
    assert member.get("/api/v1/me").json()["projects"] == []
    again = harness.client.delete("/api/v1/projects/shop/users/member")
    assert again.status_code == 404
    assert again.json()["errorCode"] == "MEMBER_NOT_FOUND"
    # A member of some other project is not a member here either.
    harness.signed_in("outsider", "other")
    assert harness.client.delete("/api/v1/projects/shop/users/outsider").status_code == 404


def _roles(harness: Harness) -> dict[str, str]:
    items = harness.client.get("/api/v1/projects/shop/users").json()["items"]
    return {item["username"]: item["role"] for item in items}


def test_the_owner_cannot_leave_or_be_removed(harness: Harness) -> None:
    refused = harness.client.delete("/api/v1/projects/shop/users/reviewer")
    assert refused.status_code == 409
    assert refused.json()["errorCode"] == "OWNER_CANNOT_LEAVE"
    admin = harness.signed_in("admin", "shop", role="admin")
    refused = admin.delete("/api/v1/projects/shop/users/reviewer")
    assert refused.status_code == 403
    assert refused.json()["errorCode"] == "OWNER_CANNOT_BE_REMOVED"
    assert _roles(harness)["reviewer"] == "owner"


def test_admins_remove_members_and_the_owner_removes_admins(harness: Harness) -> None:
    admin = harness.signed_in("admin", "shop", role="admin")
    harness.signed_in("second-admin", "shop", role="admin")
    for username in ("zoe", "yan"):
        harness.signed_in(username, "shop")
    member = harness.signed_in("member", "shop")
    refused = member.delete("/api/v1/projects/shop/users/zoe")
    assert refused.status_code == 403
    assert refused.json()["errorCode"] == "ADMIN_REQUIRED"
    assert admin.delete("/api/v1/projects/shop/users/zoe").status_code == 204
    refused = admin.delete("/api/v1/projects/shop/users/second-admin")
    assert refused.status_code == 403
    assert refused.json()["errorCode"] == "OWNER_REQUIRED"
    assert harness.client.delete("/api/v1/projects/shop/users/second-admin").status_code == 204
    assert harness.client.delete("/api/v1/projects/shop/users/yan").status_code == 204
    assert sorted(_roles(harness).items()) == [
        ("admin", "admin"),
        ("member", "member"),
        ("reviewer", "owner"),
    ]


def test_admins_and_members_can_leave(harness: Harness) -> None:
    for username, role in (("admin", "admin"), ("member", "member")):
        client = harness.signed_in(username, "shop", role=role)
        assert client.delete(f"/api/v1/projects/shop/users/{username.upper()}").status_code == 204
        assert client.get("/api/v1/projects/shop").status_code == 404
        assert client.get("/api/v1/me").json()["projects"] == []
    assert _roles(harness) == {"reviewer": "owner"}


def test_the_owner_changes_admins_and_members(harness: Harness) -> None:
    zoe = harness.signed_in("zoe", "shop")
    promoted = harness.client.put("/api/v1/projects/shop/users/Zoe", json={"role": "admin"})
    assert promoted.status_code == 200
    assert promoted.json()["role"] == "admin"
    assert zoe.post("/api/v1/projects/shop/invitations", json={}).status_code == 201
    demoted = harness.client.put("/api/v1/projects/shop/users/zoe", json={"role": "member"})
    assert demoted.json()["role"] == "member"
    assert zoe.post("/api/v1/projects/shop/invitations", json={}).status_code == 403
    # Nobody becomes owner, and the owner stays one.
    users = "/api/v1/projects/shop/users"
    assert harness.client.put(f"{users}/zoe", json={"role": "owner"}).status_code == 422
    fixed = harness.client.put(f"{users}/reviewer", json={"role": "member"})
    assert fixed.status_code == 409
    assert fixed.json()["errorCode"] == "OWNER_ROLE_FIXED"
    assert harness.client.put(f"{users}/nobody", json={"role": "admin"}).status_code == 404


def _record(harness: Harness, key: str, session_id: str, origin: str | None = None) -> None:
    headers = {"X-BL-Project-Key": key, **({"Origin": origin} if origin else {})}
    response = harness.anonymous().post(
        f"/ingest/v1/sessions/{session_id}/events",
        json={"seq": 0, "events": [{"type": 4, "timestamp": 1_800_000_000_000, "data": {}}]},
        headers=headers,
    )
    assert response.status_code == 202


def test_the_owner_deletes_the_project_and_everything_in_it(harness: Harness) -> None:
    shop_session = "0123456789abcdef0123456789abcdef0001"
    other_session = "0123456789abcdef0123456789abcdef0002"
    _record(harness, PROJECT_KEY, shop_session, PROJECT_ORIGIN)
    _record(harness, OTHER_PROJECT_KEY, other_session)
    note = harness.client.post(
        f"/api/v1/projects/shop/sessions/{shop_session}/notes",
        json={"text": "x", "replay_time_ms": 0},
    )
    assert note.status_code == 201
    saved = harness.client.post(
        "/api/v1/projects/shop/saved-filters", json={"name": "F", "filters": {}}
    )
    assert saved.status_code == 201
    member = harness.signed_in("member", "shop")

    refused = harness.client.request("DELETE", "/api/v1/projects/shop", json={"name": "shop"})
    assert refused.status_code == 422
    assert refused.json()["errorCode"] == "PROJECT_NAME_MISMATCH"
    assert harness.client.request("DELETE", "/api/v1/projects/shop", json={}).status_code == 422

    deleted = harness.client.request("DELETE", "/api/v1/projects/shop", json={"name": " Shop "})
    assert deleted.status_code == 204
    assert harness.client.get("/api/v1/projects/shop").status_code == 404
    assert member.get("/api/v1/me").json()["projects"] == []
    assert _batch(harness, PROJECT_KEY, PROJECT_ORIGIN).status_code == 401
    # Only the other project's rows and recordings are left.
    with harness.make_session() as db:
        assert db.scalars(select(RecordedSession.id)).all() == [other_session]
        assert db.scalar(select(Project.id).where(Project.slug == "shop")) is None
        assert db.scalars(select(Note.id)).all() == []
        assert db.scalars(select(SavedFilter.id)).all() == []
    stored = harness.store.keys()
    assert not any(shop_session in key for key in stored)
    assert any(other_session in key for key in stored)


def test_invitation_preview_names_the_project_until_it_is_used(harness: Harness) -> None:
    token = harness.client.post("/api/v1/projects/shop/invitations", json={}).json()["token"]
    preview = harness.anonymous().get(f"/api/v1/auth/invitations/{token}")
    assert preview.status_code == 200
    assert preview.json() == {
        "project_name": "Shop",
        "role": "member",
        "invited_by": "Reviewer",
        "invited_by_avatar_url": None,
        "member_of": None,
    }
    assert harness.anonymous().get("/api/v1/auth/invitations/unknown").status_code == 404
    newcomer = harness.signed_in("newcomer")
    assert newcomer.post(f"/api/v1/auth/invitations/{token}/accept").status_code == 200
    used = harness.anonymous().get(f"/api/v1/auth/invitations/{token}")
    assert used.status_code == 404
    assert used.json()["errorCode"] == "INVITATION_INVALID"


def test_invitation_preview_tells_a_member_they_are_already_in(harness: Harness) -> None:
    token = harness.client.post("/api/v1/projects/shop/invitations", json={}).json()["token"]
    url = f"/api/v1/auth/invitations/{token}"
    assert harness.client.get(url).json()["member_of"]["role"] == "owner"
    newcomer = harness.signed_in("newcomer")
    assert newcomer.get(url).json()["member_of"] is None
    newcomer.post(f"{url}/accept")
    # The link is used up for everyone else; whoever used it can still open it.
    reopened = newcomer.get(url)
    assert reopened.status_code == 200
    assert reopened.json()["member_of"]["slug"] == "shop"
    assert reopened.json()["member_of"]["role"] == "member"
    assert harness.signed_in("stranger").get(url).status_code == 404


class _Budget:
    """Allows a fixed number of attempts per key, like the Redis buckets within a minute."""

    def __init__(self, clients: int, accounts: int) -> None:
        self.limits = {"client": clients, "account": accounts}
        self.used: dict[tuple[str, ...], int] = {}

    def _spend(self, kind: str, *key: str) -> bool:
        used = self.used.get((kind, *key), 0)
        self.used[(kind, *key)] = used + 1
        return used < self.limits[kind]

    def allow_client(self, client: str) -> bool:
        return self._spend("client", client)

    def allow_account(self, client: str, username: str) -> bool:
        return self._spend("account", client, username)


ACCOUNT = {
    "username": "ada",
    "email": "ada@example.test",
    "display_name": "Ada",
    "password": "correct horse battery",
}


def test_login_attempts_are_limited_per_account(harness: Harness) -> None:
    client = harness.anonymous()
    assert client.post("/api/v1/auth/register", json=ACCOUNT).status_code == 201
    budget = _Budget(clients=100, accounts=3)
    harness.app.dependency_overrides[get_auth_rate_limiter] = lambda: budget
    guesser = harness.anonymous()
    wrong = {"username": "Ada", "password": "a wrong guess"}
    assert [guesser.post("/api/v1/auth/login", json=wrong).status_code for _ in range(3)] == [
        401,
        401,
        401,
    ]
    # Out of attempts: even the right password waits, so guessing gains nothing.
    right = {"username": "ada", "password": ACCOUNT["password"]}
    limited = guesser.post("/api/v1/auth/login", json=right)
    assert limited.status_code == 429
    assert limited.json()["errorCode"] == "RATE_LIMITED"
    # Another account from the same address has its own budget.
    other = {"username": "someone-else", "password": "whatever"}
    assert guesser.post("/api/v1/auth/login", json=other).status_code == 401


def test_sign_in_and_registration_are_limited_per_client(harness: Harness) -> None:
    budget = _Budget(clients=2, accounts=100)
    harness.app.dependency_overrides[get_auth_rate_limiter] = lambda: budget
    client = harness.anonymous()
    assert client.post("/api/v1/auth/register", json=ACCOUNT).status_code == 201
    login = {"username": "ada", "password": ACCOUNT["password"]}
    assert client.post("/api/v1/auth/login", json=login).status_code == 200
    assert client.post("/api/v1/auth/login", json=login).status_code == 429
    second = {**ACCOUNT, "username": "grace", "email": "grace@example.test"}
    refused = harness.anonymous().post("/api/v1/auth/register", json=second)
    assert refused.status_code == 429
    assert refused.json()["errorCode"] == "RATE_LIMITED"
