"""Project isolation, checked against every route the API declares.

The cases come from the OpenAPI route list, so a route added later is covered
without touching this file: it must sit under /api/v1/projects/{project_ref}
(or be one of the sign-in routes), answer 401 signed out, and answer 404 to a
member of some other project.
"""

import re
from collections.abc import Iterator

from fastapi.testclient import TestClient

from tests.conftest import OTHER_PROJECT_KEY, Harness

PROJECT_PREFIX = "/api/v1/projects/{project_ref}"
# Routes that work without a sign-in: health, the sign-in routes themselves,
# reading what an invitation link offers (the link is the secret), profile pictures,
# which are public like a profile picture on most sites, and taking part in a study,
# whose link is the secret too.
OPEN_ROUTES = {
    ("get", "/api/v1/health"),
    ("post", "/api/v1/auth/register"),
    ("post", "/api/v1/auth/login"),
    ("get", "/api/v1/auth/invitations/{token}"),
    ("get", "/api/v1/avatars/{user_id}"),
    ("get", "/api/v1/study-links/{token}"),
    ("post", "/api/v1/study-links/{token}/participants"),
    ("post", "/api/v1/study-links/{token}/attempts"),
    ("post", "/api/v1/study-links/{token}/attempts/{attempt_id}/tab-closed"),
}
# Routes for any signed-in user, whatever projects they belong to.
SIGNED_IN_ROUTES = {
    ("post", "/api/v1/auth/logout"),
    ("post", "/api/v1/auth/invitations/{token}/accept"),
    ("get", "/api/v1/me"),
    ("post", "/api/v1/projects"),
}
OTHER_SESSION = "0123456789abcdef0123456789abcdef0123"
METHODS = {"get", "post", "put", "delete"}


def _routes(harness: Harness) -> Iterator[tuple[str, str]]:
    for path, operations in harness.app.openapi()["paths"].items():
        if not path.startswith("/api/v1"):
            continue
        for method in operations:
            if method in METHODS:
                yield method, path


def _fill(path: str, project_ref: str) -> str:
    values = {"project_ref": project_ref, "session_id": OTHER_SESSION}
    return re.sub(r"\{(\w+)\}", lambda match: values.get(match.group(1), "x"), path)


def _call(client: TestClient, method: str, url: str):
    return client.request(method.upper(), url, json={} if method != "get" else None)


def _record_in_other_project(harness: Harness) -> None:
    """Puts a session in "other", so a route that skipped the check would find data."""
    response = harness.anonymous().post(
        f"/ingest/v1/sessions/{OTHER_SESSION}/events",
        json={"seq": 0, "events": [{"type": 4, "timestamp": 1_800_000_000_000, "data": {}}]},
        headers={"X-BL-Project-Key": OTHER_PROJECT_KEY},
    )
    assert response.status_code == 202


def test_every_dashboard_route_is_project_scoped_or_a_sign_in_route(harness: Harness) -> None:
    routes = set(_routes(harness))
    assert routes, "no /api/v1 routes found"
    unscoped = {
        route
        for route in routes
        if not route[1].startswith(PROJECT_PREFIX) and route not in OPEN_ROUTES | SIGNED_IN_ROUTES
    }
    assert unscoped == set()
    # The lists above only name routes that exist.
    assert routes >= OPEN_ROUTES | SIGNED_IN_ROUTES


def test_signed_out_requests_reach_no_project_or_account_route(harness: Harness) -> None:
    anonymous = harness.anonymous()
    checked = 0
    for method, path in _routes(harness):
        if (method, path) in OPEN_ROUTES:
            continue
        response = _call(anonymous, method, _fill(path, "shop"))
        assert response.status_code == 401, f"{method} {path}: {response.status_code}"
        assert response.json()["errorCode"] == "NOT_SIGNED_IN"
        checked += 1
    assert checked >= 6


def test_members_of_another_project_get_404_everywhere(harness: Harness) -> None:
    _record_in_other_project(harness)
    insider = harness.signed_in("insider", "other", role="owner")
    other_id = next(
        project["id"]
        for project in insider.get("/api/v1/me").json()["projects"]
        if project["slug"] == "other"
    )
    missing = harness.client.get("/api/v1/projects/no-such-project").json()

    checked = 0
    for method, path in _routes(harness):
        if not path.startswith(PROJECT_PREFIX):
            continue
        for project_ref in ("other", other_id):
            url = _fill(path, project_ref)
            # "reviewer" owns "shop" and has nothing to do with "other".
            response = _call(harness.client, method, url)
            assert response.status_code == 404, f"{method} {url}: {response.status_code}"
            # Indistinguishable from a project that does not exist.
            assert response.json() == missing
            # Control: the same request gets past the membership check for an owner of
            # "other" (it may still fail on the empty body or the made-up username).
            allowed = _call(insider, method, url)
            assert allowed.status_code not in (401, 403), f"{method} {url}"
            assert allowed.status_code == 204 or allowed.json() != missing, f"{method} {url}"
            checked += 1
    assert checked >= 18


def test_a_session_id_from_another_project_is_not_found(harness: Harness) -> None:
    _record_in_other_project(harness)
    # A member of "shop" asks for the other project's session under their own project.
    response = harness.client.get(f"/api/v1/projects/shop/sessions/{OTHER_SESSION}/replay")
    assert response.status_code == 404
    listing = harness.client.get("/api/v1/projects/shop/sessions", params={"q": OTHER_SESSION})
    assert listing.json()["total"] == 0


def test_ingest_needs_no_sign_in(harness: Harness) -> None:
    response = harness.anonymous().post(
        f"/ingest/v1/sessions/{OTHER_SESSION}/events",
        json={"seq": 0, "events": []},
        headers={"X-BL-Project-Key": OTHER_PROJECT_KEY},
    )
    assert response.status_code == 202
