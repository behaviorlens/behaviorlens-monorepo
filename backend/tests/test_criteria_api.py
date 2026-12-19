"""Writing criteria from a recorded session: choosing from what it recorded, and trying
criteria on it. Also the outcomes the session list shows."""

import gzip
import json
from pathlib import Path
from typing import Any

import pytest

from app import criteria_api
from app.collab import new_id
from app.config import get_settings
from app.criteria import Criteria
from app.evaluator import Recording, evaluate_visit, recorded_rules
from app.models import RecordedSession
from app.tasks import evaluate_attempts
from tests.conftest import Harness
from tests.test_attempts import SESSION, _close, _end, _event, _mark, _send, _start
from tests.test_evaluator import ADD, CART, CLICK_ADD, LAMP, click, custom, order, page
from tests.test_studies import BASE, OTHER, _create_task

RECORDINGS = sorted((Path(__file__).parents[2] / "fixtures/golden/recordings").glob("*.json.gz"))


def visit(
    rule: dict[str, Any],
    *batches: list[dict[str, Any]] | None,
    failure: dict[str, Any] | None = None,
    limit: int | None = None,
    confirmed: bool = True,
) -> tuple[str, str]:
    found = [(seq, batch) for seq, batch in enumerate(batches) if batch is not None]
    result = evaluate_visit(
        Criteria.model_validate({"rule": rule}),
        Criteria.model_validate({"rule": failure}) if failure else None,
        limit,
        Recording(found, confirmed),
    )
    return result.outcome, result.reason


def rules(*events: dict[str, Any]) -> list[dict[str, Any]]:
    return [rule.model_dump() for rule, _, _ in recorded_rules([(0, list(events))])]


# A whole visit


def test_a_whole_visit_is_graded_like_an_attempt() -> None:
    assert visit(LAMP, [page(0, "/"), order(5, "p9")]) == ("success", "criteria_met")
    assert visit(LAMP, [page(0, "/"), order(5, "p2")]) == ("failure", "abandoned")
    assert visit(LAMP, [page(0, "/")], failure=CART) == ("failure", "abandoned")
    both = [page(0, "/"), page(1, "/cart")]
    assert visit(LAMP, both, failure=CART) == ("failure", "failure_criteria_met")
    assert visit(LAMP, [page(0, "/"), order(90, "p9")], limit=60) == ("failure", "time_limit")


def test_the_landing_page_is_not_somewhere_the_visit_went() -> None:
    assert visit(CART, [page(0, "/cart"), click(2)])[0] == "failure"
    assert visit(CART, [page(0, "/cart"), page(1, "/"), page(2, "/cart")])[0] == "success"


def test_the_first_event_counts() -> None:
    assert visit(CLICK_ADD, [click(0)])[0] == "success"


def test_a_visit_with_a_missing_part_is_inconclusive() -> None:
    missing = ("inconclusive", "recording_incomplete")
    assert visit(LAMP, None, [page(0, "/")]) == missing
    assert visit(LAMP, [page(0, "/")], None, [click(2)]) == missing
    assert visit(LAMP, [page(0, "/")], confirmed=False) == missing
    assert visit(LAMP) == missing


# What a recording offers


def test_each_different_rule_is_offered_once_in_order() -> None:
    found = recorded_rules(
        [
            (1, [click(3), page(4, "/cart"), order(5, "p9", total=49.5)]),
            (0, [page(0, "/?from=mail"), {**click(1)}, page(2, "/p9?x=1#top")]),
        ]
    )
    assert [(rule.model_dump(), moment.seq, moment.index) for rule, _, moment in found] == [
        (CLICK_ADD, 0, 1),
        ({**CART, "value": "/p9"}, 0, 2),
        (CART, 1, 1),
        (
            {
                "type": "custom_event",
                "name": "order_placed",
                "properties": [
                    {"name": "product_ids", "match": "contains", "value": "p9"},
                    {"name": "total", "match": "equals", "value": 49.5},
                ],
            },
            1,
            2,
        ),
    ]


def test_only_what_a_criterion_can_ask_for_is_offered() -> None:
    assert (
        rules(
            custom("bl.interaction", 0, type="hover", selector=ADD),
            custom("bl.interaction", 0, type="click"),
            custom("bl.track", 0, name="Not A Name"),
            custom("bl.track", 0),
            {"type": 5, "timestamp": 1, "data": {"tag": "bl.track", "payload": "text"}},
            {"type": 4, "data": {"href": 7}},
            {},
        )
        == []
    )
    [event] = rules(custom("bl.track", 0, name="saved", properties={"email": "x", "step": 2}))
    assert event["properties"] == [{"name": "step", "match": "equals", "value": 2}]
    [event] = rules(custom("bl.track", 0, name="saved", properties="text"))
    assert event["properties"] == []


@pytest.mark.parametrize("path", RECORDINGS, ids=lambda path: path.name.removesuffix(".json.gz"))
def test_every_offered_rule_is_met_by_its_recording(path: Path) -> None:
    recording = json.loads(gzip.decompress(path.read_bytes()))
    batches = [(batch["seq"], batch["events"]) for batch in recording["batches"]]
    offered = recorded_rules(batches)
    assert offered
    for rule, _, moment in offered:
        result = evaluate_visit(Criteria(rule=rule), None, None, Recording(batches, True))
        assert result.outcome == "success", rule
        assert result.checks[0].evidence == moment, rule


# The API


def _rules(harness: Harness, base: str = BASE) -> Any:
    return harness.client.get(f"{base}/sessions/{SESSION}/recorded-rules")


def _try(harness: Harness, rule: dict[str, Any], base: str = BASE, **body: Any) -> Any:
    return harness.client.post(
        f"{base}/sessions/{SESSION}/try-criteria",
        json={"success_criteria": {"schema_version": 1, "rule": rule}, **body},
    )


def test_a_recordings_rules_are_listed_to_choose_from(harness: Harness) -> None:
    press = _mark("bl.interaction", 2000, type="click", selector=ADD, name="Add to cart")
    reported = _mark("bl.track", 3000, name="order_placed", properties={"product_ids": ["p9"]})
    _send(harness, 0, _event(), press, reported)
    assert _rules(harness).json() == {
        "total": 2,
        "items": [
            {
                "rule": CLICK_ADD,
                "description": f"Clicked {ADD}",
                "element": "Add to cart",
                "properties": [],
                "replay_time_ms": 2000,
            },
            {
                "rule": {"type": "custom_event", "name": "order_placed", "properties": []},
                "description": "The site reported order_placed",
                "element": None,
                "properties": [{"name": "product_ids", "match": "contains", "value": "p9"}],
                "replay_time_ms": 3000,
            },
        ],
    }


def test_criteria_are_tried_on_a_whole_visit(harness: Harness) -> None:
    _send(harness, 0, _event(), _mark("bl.interaction", 2000, type="click", selector=ADD))
    _close(harness)
    trial = _try(harness, CLICK_ADD).json()
    assert trial["scope"] == "visit"
    [item] = trial["items"]
    assert item["attempt_id"] is None and item["task_title"] is None
    assert (item["outcome"], item["reason"]) == ("success", "criteria_met")
    assert item["checks"][0]["evidence"]["replay_time_ms"] == 2000
    [item] = _try(harness, LAMP).json()["items"]
    assert item["checks"][0] == {
        "criteria": "success",
        "path": "",
        "description": "The site reported order_placed where product_ids contains p9",
        "met": False,
        "evidence": None,
    }


def test_a_visit_whose_tab_was_closed_is_tried_as_complete(harness: Harness) -> None:
    _send(harness, 0, _event(), source="human", exit_at=1000)
    _close(harness)
    [item] = _try(harness, LAMP).json()["items"]
    assert (item["outcome"], item["recording_complete"]) == ("failure", True)


def test_criteria_are_tried_on_each_attempt_and_change_nothing(harness: Harness) -> None:
    task, first, second = _create_task(harness.client), new_id(), new_id()
    _send(
        harness,
        0,
        _start(first, task["id"]),
        _mark("bl.interaction", 1000, type="click", selector=ADD),
        _end(first, task["id"], 2000, "gave_up"),
        _start(second, task["id"], 3000),
        _end(second, task["id"], 4000),
    )
    evaluate_attempts(SESSION)
    before = harness.client.get(f"{BASE}/attempts").json()
    trial = _try(harness, CLICK_ADD).json()
    assert trial["scope"] == "attempts"
    assert [(item["attempt_id"], item["outcome"]) for item in trial["items"]] == [
        (first, "success"),
        (second, "failure"),
    ]
    assert trial["items"][0]["task_title"] == task["title"]
    assert harness.client.get(f"{BASE}/attempts").json() == before
    assert harness.client.get(f"{BASE}/tasks/{task['id']}/versions").json()["total"] == 1


def test_bad_criteria_are_refused(harness: Harness) -> None:
    _send(harness, 0, _event())
    assert _try(harness, {"type": "custom_event", "name": "Bad Name"}).status_code == 422
    assert _try(harness, LAMP, time_limit_seconds=1).status_code == 422


def test_a_recording_that_cannot_be_read_says_so(
    harness: Harness, monkeypatch: pytest.MonkeyPatch
) -> None:
    _send(harness, 0, _event())
    with monkeypatch.context() as patched:
        small = get_settings().model_copy(update={"max_replay_bytes": 10})
        patched.setattr(criteria_api, "get_settings", lambda: small)
        for response in (_rules(harness), _try(harness, LAMP)):
            assert response.status_code == 413
    with harness.make_session() as db:
        db.query(RecordedSession).update({"status": "expired"})
        db.commit()
    for response in (_rules(harness), _try(harness, LAMP)):
        assert response.status_code == 409
        assert response.json()["errorCode"] == "RECORDING_EXPIRED"


def test_another_projects_session_is_not_found(harness: Harness) -> None:
    _send(harness, 0, _event())
    assert _rules(harness, OTHER).status_code == 404
    assert _try(harness, LAMP, OTHER).status_code == 404


# The session list


def test_the_session_list_shows_each_attempts_outcome(harness: Harness) -> None:
    task, first, second = _create_task(harness.client), new_id(), new_id()
    _send(harness, 0, _event(), session_id="ordinary-visit", source="human")
    _send(
        harness,
        0,
        _start(first, task["id"]),
        _mark("bl.track", 1000, name="order_placed", properties={"product_ids": ["p9"]}),
        _end(first, task["id"], 2000),
        _start(second, task["id"], 3000),
    )

    def listed() -> dict[str, Any]:
        rows = harness.client.get(f"{BASE}/sessions").json()["sessions"]
        return {row["id"]: row["attempts"] for row in rows}

    attempt = {"task_id": task["id"], "task_title": task["title"]}
    waiting = {**attempt, "id": first, "ended": True, "outcome": None}
    running = {**attempt, "id": second, "ended": False, "outcome": None}
    assert listed() == {"ordinary-visit": [], SESSION: [waiting, running]}
    evaluate_attempts(SESSION)
    assert listed()[SESSION] == [{**waiting, "outcome": "success"}, running]
    # Graded again with other criteria: the newest result is the one shown.
    harness.client.put(
        f"{BASE}/tasks/{task['id']}",
        json={
            "title": task["title"],
            "instructions": "Other",
            "start_url": task["start_url"],
            "success_criteria": {"rule": CART},
        },
    )
    evaluate_attempts(SESSION)
    assert listed()[SESSION][0]["outcome"] == "failure"
