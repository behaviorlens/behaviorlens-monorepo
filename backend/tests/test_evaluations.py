"""Grading stored recordings: when it runs, what it keeps, and what the API returns."""

from typing import Any

import pytest

from app import evaluations, evaluator
from app.collab import new_id
from app.config import get_settings
from app.models import RecordedSession, TaskAttempt, TaskEvaluation
from app.tasks import apply_retention, evaluate_attempts, evaluate_pending
from tests.conftest import Harness
from tests.test_attempts import (
    SESSION,
    T0,
    _attempts,
    _close,
    _end,
    _event,
    _human_attempt,
    _mark,
    _send,
    _start,
)
from tests.test_studies import BASE, _create_task, _task_body


def _order(offset: int, *products: str) -> dict[str, Any]:
    return _mark(
        "bl.track", offset, name="order_placed", properties={"product_ids": list(products)}
    )


def _run_queued(harness: Harness) -> None:
    while harness.evaluations:
        evaluate_attempts(harness.evaluations.pop(0))


def _history(harness: Harness, attempt_id: str) -> list[dict[str, Any]]:
    return harness.client.get(f"{BASE}/attempts/{attempt_id}/evaluations").json()["items"]


def _result(harness: Harness) -> tuple[str, str] | None:
    [attempt] = _attempts(harness)
    found = attempt["evaluation"]
    return (found["outcome"], found["reason"]) if found else None


def test_an_attempt_is_graded_when_its_end_arrives(harness: Harness) -> None:
    task, attempt_id = _create_task(harness.client), new_id()
    _send(harness, 0, _event(), _start(attempt_id, task["id"], 1000), _order(4000, "p2", "p9"))
    assert harness.evaluations == [] and _result(harness) is None
    _send(harness, 1, _end(attempt_id, task["id"], 5000))
    # The session is still open.
    assert harness.evaluations == [SESSION]
    _run_queued(harness)
    [attempt] = _attempts(harness)
    evaluation = attempt["evaluation"]
    assert evaluation.pop("evaluated_at").endswith("Z")
    assert evaluation == {
        "outcome": "success",
        "reason": "criteria_met",
        "recording_complete": True,
        "task_version": 1,
        "evaluator_version": evaluator.EVALUATOR_VERSION,
        "checks": [
            {
                "criteria": "success",
                "path": "",
                "description": "The site reported order_placed where product_ids contains p9",
                "met": True,
                "evidence": {
                    "chunk_seq": 0,
                    "event_index": 2,
                    "timestamp_ms": T0 + 4000,
                    "replay_time_ms": 4000,
                },
            }
        ],
    }


def test_a_late_batch_grades_again_and_keeps_the_earlier_result(harness: Harness) -> None:
    task, attempt_id = _create_task(harness.client), new_id()
    _send(harness, 0, _start(attempt_id, task["id"]))
    _send(harness, 2, _end(attempt_id, task["id"], 5000))
    _run_queued(harness)
    assert _result(harness) == ("inconclusive", "recording_incomplete")
    _send(harness, 1, _order(2000, "p9"))
    _run_queued(harness)
    assert _result(harness) == ("success", "criteria_met")
    outcomes = [item["outcome"] for item in _history(harness, attempt_id)]
    assert outcomes == ["success", "inconclusive"]


def test_grading_again_without_a_change_adds_nothing(harness: Harness) -> None:
    task, attempt_id = _create_task(harness.client), new_id()
    _send(harness, 0, _start(attempt_id, task["id"]), _end(attempt_id, task["id"], 5000))
    for _ in range(3):
        evaluate_attempts(SESSION)
        evaluate_pending()
    assert len(_history(harness, attempt_id)) == 1


def test_batches_in_order_after_an_attempt_do_not_grade_it_again(harness: Harness) -> None:
    task, attempt_id = _create_task(harness.client), new_id()
    _send(harness, 0, _start(attempt_id, task["id"]), _end(attempt_id, task["id"], 5000))
    _run_queued(harness)
    _send(harness, 1, _event(6000))
    assert harness.evaluations == []


@pytest.mark.parametrize(
    ("checkpoint", "expected"),
    [(True, ("failure", "abandoned")), (False, ("inconclusive", "recording_incomplete"))],
)
def test_someone_who_leaves_is_graded_when_the_session_closes(
    harness: Harness, checkpoint: bool, expected: tuple[str, str]
) -> None:
    task = _create_task(harness.client)
    attempt_id = _human_attempt(harness, task["id"])
    _send(harness, 0, _start(attempt_id, task["id"]), source="human")
    _send(harness, 1, _event(5000), source="human", checkpoint=checkpoint)
    _close(harness)
    assert harness.evaluations == [SESSION]
    _run_queued(harness)
    assert _result(harness) == expected


def test_a_session_without_attempts_is_never_queued(harness: Harness) -> None:
    _send(harness, 1, _event(), source="human", checkpoint=True)
    _send(harness, 0, _event(), source="human")
    _close(harness)
    assert harness.evaluations == []
    assert evaluate_attempts(SESSION) == 0 and evaluate_attempts("no-such-session") == 0


def test_changing_the_criteria_grades_earlier_attempts_again(harness: Harness) -> None:
    task, attempt_id = _create_task(harness.client), new_id()
    marks = (_start(attempt_id, task["id"]), _order(1000, "p2"), _end(attempt_id, task["id"], 5000))
    _send(harness, 0, *marks)
    _run_queued(harness)
    assert _result(harness) == ("failure", "criteria_not_met")
    any_order = {"rule": {"type": "custom_event", "name": "order_placed"}}
    harness.client.put(f"{BASE}/tasks/{task['id']}", json=_task_body(success_criteria=any_order))
    assert evaluate_pending() == 1
    [attempt] = _attempts(harness)
    # It still says which version it ran under.
    assert (attempt["task_version"], attempt["evaluation"]["task_version"]) == (1, 2)
    assert attempt["evaluation"]["outcome"] == "success"
    assert [item["task_version"] for item in _history(harness, attempt_id)] == [2, 1]
    assert evaluate_pending() == 0


def test_a_new_evaluator_version_grades_everything_again(
    harness: Harness, monkeypatch: pytest.MonkeyPatch
) -> None:
    task, attempt_id = _create_task(harness.client), new_id()
    _send(harness, 0, _start(attempt_id, task["id"]), _end(attempt_id, task["id"], 5000))
    # The queued job is lost; the next sweep finds the attempt.
    assert evaluate_pending() == 1
    monkeypatch.setattr(evaluations, "EVALUATOR_VERSION", evaluator.EVALUATOR_VERSION + 1)
    assert evaluate_pending() == 1
    assert len(_history(harness, attempt_id)) == 2


def test_an_unreadable_recording_does_not_hold_up_the_others(harness: Harness) -> None:
    task = _create_task(harness.client)
    for session_id in (SESSION, "e" * 36):
        attempt_id = new_id()
        marks = (_start(attempt_id, task["id"]), _end(attempt_id, task["id"], 5000))
        _send(harness, 0, *marks, session_id=session_id)
    with harness.make_session() as db:
        broken = db.get(RecordedSession, SESSION)
        assert broken is not None
        harness.store.put(broken.chunks[0].object_key, b"not gzip")
    assert evaluate_pending() == 1


def test_an_expired_recording_keeps_its_result(harness: Harness) -> None:
    task, attempt_id = _create_task(harness.client), new_id()
    _send(
        harness,
        0,
        _start(attempt_id, task["id"]),
        _order(1000, "p9"),
        _end(attempt_id, task["id"], 5000),
    )
    _close(harness)
    _run_queued(harness)
    with harness.make_session() as db:
        session = db.get(RecordedSession, SESSION)
        assert session is not None
        session.started_at = session.started_at.replace(year=2020)
        db.commit()
    assert apply_retention() == 1
    nothing = {"rule": {"type": "custom_event", "name": "never"}}
    harness.client.put(f"{BASE}/tasks/{task['id']}", json=_task_body(success_criteria=nothing))
    assert evaluate_pending() == 0 and evaluate_attempts(SESSION) == 0
    assert _result(harness) == ("success", "criteria_met")


def test_attempts_filter_by_their_newest_outcome(harness: Harness) -> None:
    task, won, lost = _create_task(harness.client), new_id(), new_id()
    _send(
        harness,
        0,
        _start(won, task["id"]),
        _order(1000, "p9"),
        _end(won, task["id"], 2000),
        _start(lost, task["id"], 3000),
        _end(lost, task["id"], 4000, "gave_up"),
    )
    _run_queued(harness)

    def found(outcome: str) -> list[str]:
        response = harness.client.get(f"{BASE}/attempts", params={"outcome": outcome}).json()
        assert response["total"] == len(response["items"])
        return [item["id"] for item in response["items"]]

    assert (found("success"), found("failure"), found("inconclusive")) == ([won], [lost], [])
    assert harness.client.get(f"{BASE}/attempts?outcome=great").status_code == 422


def test_the_site_variant_is_kept_with_the_attempt(harness: Harness) -> None:
    task = _create_task(harness.client)
    for seq, variant in enumerate(("hidden-checkout", "<b>", 7)):
        payload = {"attemptId": new_id(), "taskId": task["id"], "variant": variant}
        _send(harness, seq, _mark("bl.task.start", seq, **payload))
    variants = [attempt["variant"] for attempt in _attempts(harness)]
    assert sorted(variants, key=str) == [None, None, "hidden-checkout"]


def test_deleting_a_project_deletes_its_evaluations(harness: Harness) -> None:
    task, attempt_id = _create_task(harness.client), new_id()
    _send(harness, 0, _start(attempt_id, task["id"]), _end(attempt_id, task["id"], 5000))
    _run_queued(harness)
    assert harness.client.request("DELETE", BASE, json={"name": "Shop"}).status_code == 204
    with harness.make_session() as db:
        assert db.query(TaskEvaluation).count() == 0 and db.query(TaskAttempt).count() == 0


@pytest.mark.parametrize(
    ("products", "expected"),
    [(["p9"], ("success", "criteria_met")), ([], ("technical_interruption", "interrupted"))],
)
def test_a_session_that_reaches_the_size_limit_is_graded(
    harness: Harness,
    monkeypatch: pytest.MonkeyPatch,
    products: list[str],
    expected: tuple[str, str],
) -> None:
    task, attempt_id = _create_task(harness.client), new_id()
    _send(harness, 0, _start(attempt_id, task["id"]), _order(1000, *products))
    monkeypatch.setattr(get_settings(), "max_session_bytes", 1)
    assert _send(harness, 1, _event(2000)) == 413
    assert harness.evaluations == [SESSION]
    _run_queued(harness)
    assert _result(harness) == expected


ANY_ORDER = {"rule": {"type": "custom_event", "name": "order_placed"}}


def test_an_attempt_edited_before_grading_still_gets_its_own_versions_result(
    harness: Harness,
) -> None:
    task, attempt_id = _create_task(harness.client), new_id()
    marks = (_start(attempt_id, task["id"]), _order(1000, "p2"), _end(attempt_id, task["id"], 5000))
    _send(harness, 0, *marks)
    harness.client.put(f"{BASE}/tasks/{task['id']}", json=_task_body(success_criteria=ANY_ORDER))
    _run_queued(harness)
    history = _history(harness, attempt_id)
    # The newest is the current version's, which is the attempt's result.
    assert [(item["task_version"], item["outcome"]) for item in history] == [
        (2, "success"),
        (1, "failure"),
    ]
    assert _result(harness) == ("success", "criteria_met")
    assert evaluate_pending() == 0 and evaluate_attempts(SESSION) == 0


def test_the_current_versions_result_stays_the_newest(harness: Harness) -> None:
    task, attempt_id = _create_task(harness.client), new_id()
    # The order of p9 that version 1 asks for is in the batch that comes late.
    _send(harness, 0, _start(attempt_id, task["id"]), _order(1000, "p2"))
    _send(harness, 2, _end(attempt_id, task["id"], 5000))
    harness.client.put(f"{BASE}/tasks/{task['id']}", json=_task_body(success_criteria=ANY_ORDER))
    _run_queued(harness)
    _send(harness, 1, _order(2000, "p9"))
    _run_queued(harness)
    history = _history(harness, attempt_id)
    assert history[0]["task_version"] == 2
    assert [item["outcome"] for item in history if item["task_version"] == 1] == [
        "success",
        "inconclusive",
    ]
