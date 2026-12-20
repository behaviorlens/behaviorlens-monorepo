from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select

from app.collab import new_id
from app.models import Participant, RecordedSession, Study, Task, TaskAttempt, TaskVersion
from tests.conftest import PROJECT_ORIGIN, Harness

BASE = "/api/v1/projects/shop"
OTHER = "/api/v1/projects/other"

ORDERED = {
    "schema_version": 1,
    "rule": {
        "type": "custom_event",
        "name": "order_placed",
        "properties": [{"name": "product_ids", "match": "contains", "value": "p9"}],
    },
}


def _task_body(**changes: Any) -> dict[str, Any]:
    return {
        "title": "Buy the lamp",
        "instructions": "Find the desk lamp and order it.",
        "start_url": f"{PROJECT_ORIGIN}/",
        "success_criteria": ORDERED,
        "failure_criteria": None,
        "time_limit_seconds": 300,
        **changes,
    }


def _create_task(client: TestClient, base: str = BASE, **changes: Any) -> dict[str, Any]:
    response = client.post(f"{base}/tasks", json=_task_body(**changes))
    assert response.status_code == 201, response.text
    return response.json()


def _create_study(client: TestClient, **changes: Any) -> dict[str, Any]:
    body = {"name": "Checkout study", "consent_text": "We record your visit.", **changes}
    response = client.post(f"{BASE}/studies", json=body)
    assert response.status_code == 201, response.text
    return response.json()


def _study_body(study: dict[str, Any], **changes: Any) -> dict[str, Any]:
    kept = {name: study[name] for name in ("name", "consent_text", "task_ids", "status")}
    return {**kept, **changes}


def _attempt(harness: Harness, task_id: str, study_id: str | None = None, **fields: Any) -> str:
    """Stores an attempt at the task's current version, as the recorder will."""
    with harness.make_session() as db:
        version = db.scalars(
            select(TaskVersion)
            .join(Task, (Task.id == TaskVersion.task_id))
            .where(Task.id == task_id, TaskVersion.version == Task.current_version)
        ).one()
        participant_id = None
        if study_id:
            participant_id = new_id()
            db.add(
                Participant(
                    token_hash=new_id(),
                    id=participant_id,
                    project_id=version.project_id,
                    study_id=study_id,
                    consented_at=datetime.now(UTC),
                )
            )
            db.flush()
        attempt = TaskAttempt(
            id=new_id(),
            project_id=version.project_id,
            task_version_id=version.id,
            study_id=study_id,
            participant_id=participant_id,
            **{"started_at": datetime.now(UTC), **fields},
        )
        db.add(attempt)
        db.commit()
        return attempt.id


def _criteria(rule: dict[str, Any]) -> dict[str, Any]:
    return {"schema_version": 1, "rule": rule}


URL_RULE = {"type": "url_matches", "part": "path", "match": "starts_with", "value": "/order/"}
CLICK_RULE = {
    "type": "interaction_occurred",
    "interaction": "click",
    "selector": '[data-testid="add-to-cart"]',
}


# Tasks


def test_a_task_is_stored_and_read_back(harness: Harness) -> None:
    task = _create_task(harness.client, title="  Buy the lamp ")
    assert task["title"] == "Buy the lamp"
    assert task["version"] == 1
    assert task["success_criteria"] == ORDERED
    assert task["failure_criteria"] is None
    assert task["created_by"] == "reviewer"
    assert harness.client.get(f"{BASE}/tasks/{task['id']}").json() == task
    assert harness.client.get(f"{BASE}/tasks").json() == {"total": 1, "items": [task]}


def test_changing_what_a_task_asks_makes_a_new_version_and_keeps_the_old(
    harness: Harness,
) -> None:
    client = harness.client
    task = _create_task(client)
    changed = client.put(
        f"{BASE}/tasks/{task['id']}", json=_task_body(success_criteria=_criteria(URL_RULE))
    ).json()
    assert changed["version"] == 2
    assert changed["success_criteria"]["rule"] == URL_RULE
    versions = client.get(f"{BASE}/tasks/{task['id']}/versions").json()
    assert [item["version"] for item in versions["items"]] == [2, 1]
    assert versions["items"][1]["success_criteria"] == ORDERED


def test_renaming_or_saving_unchanged_keeps_the_version(harness: Harness) -> None:
    client = harness.client
    task = _create_task(client)
    same = client.put(f"{BASE}/tasks/{task['id']}", json=_task_body()).json()
    assert same == task
    renamed = client.put(f"{BASE}/tasks/{task['id']}", json=_task_body(title="Order it")).json()
    assert (renamed["title"], renamed["version"]) == ("Order it", 1)


def test_a_value_that_changes_type_is_a_change(harness: Harness) -> None:
    def criteria(value: object) -> dict[str, Any]:
        properties = [{"name": "quantity", "match": "equals", "value": value}]
        return _criteria({"type": "custom_event", "name": "order", "properties": properties})

    client = harness.client
    task = _create_task(client, success_criteria=criteria(1))
    response = client.put(
        f"{BASE}/tasks/{task['id']}", json=_task_body(success_criteria=criteria(True))
    )
    assert response.json()["version"] == 2
    stored = response.json()["success_criteria"]["rule"]["properties"][0]["value"]
    assert stored is True


def test_an_empty_failure_rule_is_stored_as_null(harness: Harness) -> None:
    _create_task(harness.client)
    with harness.make_session() as db:
        empty = select(func.count()).where(TaskVersion.failure_criteria.is_(None))
        assert db.scalar(empty) == 1


@pytest.mark.parametrize(
    "rule",
    [
        URL_RULE,
        CLICK_RULE,
        {"type": "custom_event", "name": "order_placed", "properties": []},
        {
            "type": "custom_event",
            "name": "booking_confirmed",
            "properties": [{"name": "room_type", "match": "equals", "value": "deluxe"}],
        },
        {"type": "all", "rules": [URL_RULE, CLICK_RULE]},
        {"type": "any", "rules": [CLICK_RULE, URL_RULE]},
    ],
)
def test_every_rule_type_is_accepted(harness: Harness, rule: dict[str, Any]) -> None:
    task = _create_task(harness.client, success_criteria=_criteria(rule))
    assert task["success_criteria"]["rule"] == rule


@pytest.mark.parametrize(
    "rule",
    [
        {"type": "looks_happy"},
        {**URL_RULE, "value": "  "},
        {**URL_RULE, "match": "regex"},
        # A misspelled field must not be dropped: the rule would check less than it says.
        {"type": "custom_event", "name": "order_placed", "property": []},
        {"type": "custom_event", "name": "Order placed!"},
        {
            "type": "custom_event",
            "name": "order_placed",
            "properties": [{"name": "email", "match": "equals", "value": "x"}],
        },
        {
            "type": "custom_event",
            "name": "order_placed",
            "properties": [{"name": "first_name", "match": "equals", "value": "Jo"}],
        },
        {
            "type": "custom_event",
            "name": "order_placed",
            "properties": [{"name": "RoomType", "match": "equals", "value": "deluxe"}],
        },
        {**CLICK_RULE, "interaction": "hover"},
        {"type": "all", "rules": []},
        {"type": "all", "rules": [URL_RULE] * 21},
        {"type": "all", "rules": [URL_RULE, {"type": "any", "rules": [CLICK_RULE]}]},
    ],
)
def test_invalid_criteria_are_refused(harness: Harness, rule: dict[str, Any]) -> None:
    body = _task_body(success_criteria=_criteria(rule))
    assert harness.client.post(f"{BASE}/tasks", json=body).status_code == 422


@pytest.mark.parametrize(
    "changes",
    [
        {"title": " "},
        {"instructions": ""},
        {"start_url": "javascript:alert(1)"},
        {"start_url": "/checkout"},
        {"time_limit_seconds": 5},
        {"success_criteria": None},
        {"success_criteria": {"schema_version": 2, "rule": URL_RULE}},
    ],
)
def test_invalid_tasks_are_refused(harness: Harness, changes: dict[str, Any]) -> None:
    body = _task_body(**changes)
    assert harness.client.post(f"{BASE}/tasks", json=body).status_code == 422


def test_a_task_is_deleted_only_while_nothing_uses_it(harness: Harness) -> None:
    client = harness.client
    free, in_study, attempted = (_create_task(client) for _ in range(3))
    _create_study(client, task_ids=[in_study["id"]])
    _attempt(harness, attempted["id"])
    # An attempt at an earlier version still counts.
    client.put(f"{BASE}/tasks/{attempted['id']}", json=_task_body(time_limit_seconds=60))

    assert client.delete(f"{BASE}/tasks/{free['id']}").status_code == 204
    assert client.get(f"{BASE}/tasks/{free['id']}").status_code == 404
    for task in (in_study, attempted):
        response = client.delete(f"{BASE}/tasks/{task['id']}")
        assert (response.status_code, response.json()["errorCode"]) == (409, "TASK_IN_USE")
    with harness.make_session() as db:
        left = select(func.count()).where(TaskVersion.task_id == free["id"])
        assert db.scalar(left) == 0


# Studies


def test_a_study_starts_as_a_draft_and_keeps_its_task_order(harness: Harness) -> None:
    client = harness.client
    first, second = _create_task(client), _create_task(client)
    study = _create_study(client, task_ids=[second["id"], first["id"]])
    assert study["status"] == "draft"
    assert study["task_ids"] == [second["id"], first["id"]]
    assert study["participant_count"] == 0
    reordered = client.put(
        f"{BASE}/studies/{study['id']}",
        json=_study_body(study, task_ids=[first["id"], second["id"]]),
    ).json()
    assert reordered["task_ids"] == [first["id"], second["id"]]
    assert client.get(f"{BASE}/studies").json() == {"total": 1, "items": [reordered]}


def test_a_study_opens_only_when_it_can_run(harness: Harness) -> None:
    client = harness.client
    task = _create_task(client)
    elsewhere = _create_task(client, start_url="http://elsewhere.test/")
    study = _create_study(client, task_ids=[task["id"]])
    url = f"{BASE}/studies/{study['id']}"

    for changes in ({"consent_text": " "}, {"task_ids": []}, {"task_ids": [elsewhere["id"]]}):
        response = client.put(url, json=_study_body(study, status="open", **changes))
        assert (response.status_code, response.json()["errorCode"]) == (422, "STUDY_NOT_READY")
        # A refused change leaves the study as it was.
        assert client.get(url).json() == study

    opened = client.put(url, json=_study_body(study, status="open"))
    assert (opened.status_code, opened.json()["status"]) == (200, "open")


def test_a_study_takes_only_its_own_projects_tasks_once_each(harness: Harness) -> None:
    client = harness.client
    insider = harness.signed_in("insider", "other")
    foreign = _create_task(insider, OTHER)
    task = _create_task(client)
    for task_ids, code in (
        ([foreign["id"]], "STUDY_TASK_UNKNOWN"),
        ([task["id"], task["id"]], "STUDY_TASK_REPEATED"),
    ):
        response = client.post(f"{BASE}/studies", json={"name": "Study", "task_ids": task_ids})
        assert (response.status_code, response.json()["errorCode"]) == (422, code)
    assert client.get(f"{BASE}/studies").json()["total"] == 0


def test_tasks_and_consent_are_fixed_once_someone_takes_part(harness: Harness) -> None:
    client = harness.client
    task, spare = _create_task(client), _create_task(client)
    study = _create_study(client, task_ids=[task["id"]])
    url = f"{BASE}/studies/{study['id']}"
    study = client.put(url, json=_study_body(study, status="open")).json()
    _attempt(harness, task["id"], study["id"])

    for changes in (
        {"consent_text": "Something else"},
        {"task_ids": [task["id"], spare["id"]]},
        {"status": "draft"},
    ):
        response = client.put(url, json=_study_body(study, **changes))
        assert response.status_code == 409
        assert response.json()["errorCode"] == "STUDY_HAS_PARTICIPANTS"
    assert client.delete(url).status_code == 409

    closed = client.put(url, json=_study_body(study, name="Round 1", status="closed")).json()
    assert (closed["name"], closed["status"], closed["participant_count"]) == (
        "Round 1",
        "closed",
        1,
    )


def test_an_unused_study_can_be_deleted_and_frees_its_tasks(harness: Harness) -> None:
    client = harness.client
    task = _create_task(client)
    study = _create_study(client, task_ids=[task["id"]])
    assert client.delete(f"{BASE}/studies/{study['id']}").status_code == 204
    assert client.get(f"{BASE}/studies/{study['id']}").status_code == 404
    assert client.delete(f"{BASE}/tasks/{task['id']}").status_code == 204


# Attempts


def test_an_attempt_keeps_the_version_it_ran_under(harness: Harness) -> None:
    client = harness.client
    task = _create_task(client)
    attempt_id = _attempt(harness, task["id"])
    client.put(f"{BASE}/tasks/{task['id']}", json=_task_body(title="Order it", instructions="New"))
    [attempt] = client.get(f"{BASE}/attempts").json()["items"]
    assert attempt["id"] == attempt_id
    assert (attempt["task_title"], attempt["task_version"]) == ("Order it", 1)
    assert attempt["ended_at"] is None and attempt["end_reason"] is None


def test_one_session_holds_several_attempts_and_filters_find_them(harness: Harness) -> None:
    client = harness.client
    first, second = _create_task(client), _create_task(client)
    study = _create_study(client, task_ids=[first["id"], second["id"]])
    session_id = "0123456789abcdef0123456789abcdef0123"
    recorded = client.post(
        f"/ingest/v1/sessions/{session_id}/events",
        json={"seq": 0, "events": [{"type": 4, "timestamp": 1_800_000_000_000, "data": {}}]},
        headers={"X-BL-Project-Key": "pk_test_project"},
    )
    assert recorded.status_code == 202
    start = datetime(2026, 12, 15, 10, tzinfo=UTC)
    earlier = _attempt(
        harness,
        first["id"],
        study["id"],
        session_id=session_id,
        started_at=start,
        ended_at=start + timedelta(minutes=2),
        end_reason="gave_up",
    )
    later = _attempt(
        harness, second["id"], session_id=session_id, started_at=start + timedelta(minutes=3)
    )
    _attempt(harness, second["id"], started_at=start)

    def ids(**params: str) -> list[str]:
        response = client.get(f"{BASE}/attempts", params=params).json()
        assert response["total"] == len(response["items"])
        return [item["id"] for item in response["items"]]

    assert len(ids()) == 3
    assert ids(session_id=session_id) == [later, earlier]
    assert ids(task_id=first["id"]) == [earlier]
    assert ids(study_id=study["id"]) == [earlier]
    assert ids(session_id=session_id, task_id=second["id"]) == [later]
    [item] = client.get(f"{BASE}/attempts", params={"task_id": first["id"]}).json()["items"]
    assert item["ended_at"] == "2026-12-15T10:02:00.000Z"
    assert item["end_reason"] == "gave_up"


# Projects


def test_another_projects_tasks_and_studies_are_not_found(harness: Harness) -> None:
    insider = harness.signed_in("insider", "other")
    task = _create_task(insider, OTHER)
    _attempt(harness, task["id"])
    study = insider.post(f"{OTHER}/studies", json={"name": "Theirs"}).json()
    # A member of "shop" asks for them under their own project.
    client = harness.client
    for method, path, body in (
        ("GET", f"tasks/{task['id']}", None),
        ("PUT", f"tasks/{task['id']}", _task_body()),
        ("DELETE", f"tasks/{task['id']}", None),
        ("GET", f"tasks/{task['id']}/versions", None),
        ("GET", f"studies/{study['id']}", None),
        ("PUT", f"studies/{study['id']}", _study_body(study)),
        ("DELETE", f"studies/{study['id']}", None),
    ):
        assert client.request(method, f"{BASE}/{path}", json=body).status_code == 404, path
    for listing in ("tasks", "studies", "attempts"):
        assert client.get(f"{BASE}/{listing}").json() == {"total": 0, "items": []}


def test_deleting_a_project_deletes_its_tasks_studies_and_attempts(harness: Harness) -> None:
    client = harness.client
    task = _create_task(client)
    study = _create_study(client, task_ids=[task["id"]])
    _attempt(harness, task["id"], study["id"])
    assert client.request("DELETE", BASE, json={"name": "Shop"}).status_code == 204
    with harness.make_session() as db:
        for model in (Task, TaskVersion, Study, Participant, TaskAttempt, RecordedSession):
            assert db.scalar(select(func.count()).select_from(model)) == 0, model
