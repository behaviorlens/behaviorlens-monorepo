"""Attempts and checkpoints as recordings report them."""

import re
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import pytest

from app.attempts import VARIANT_PATTERN, is_confirmed_complete
from app.collab import new_id
from app.config import get_settings
from app.criteria import BLOCKED_PROPERTY_TOKENS
from app.models import Project, RecordedSession, SessionChunk, TaskAttempt, TaskVersion
from app.session_lifecycle import close_idle_sessions
from tests.conftest import OTHER_PROJECT_KEY, PROJECT_KEY, Harness
from tests.test_studies import BASE, _create_task, _task_body

SESSION = "c" * 36
OTHER_SESSION = "d" * 36
T0 = 1_793_000_000_000


def _event(offset: int = 0) -> dict[str, Any]:
    return {"type": 3, "timestamp": T0 + offset, "data": {}}


def _mark(tag: str, offset: int = 0, **payload: Any) -> dict[str, Any]:
    return {"type": 5, "timestamp": T0 + offset, "data": {"tag": tag, "payload": payload}}


def _start(attempt_id: str, task_id: str, offset: int = 0) -> dict[str, Any]:
    return _mark("bl.task.start", offset, attemptId=attempt_id, taskId=task_id)


def _end(attempt_id: str, task_id: str, offset: int, reason: str = "done") -> dict[str, Any]:
    return _mark("bl.task.end", offset, attemptId=attempt_id, taskId=task_id, reason=reason)


def _send(
    harness: Harness,
    seq: int,
    *events: dict[str, Any],
    source: str = "persona",
    session_id: str = SESSION,
    key: str = PROJECT_KEY,
    checkpoint: bool = False,
    exit_at: int | None = None,
) -> int:
    response = harness.anonymous().post(
        f"/ingest/v1/sessions/{session_id}/events",
        json={
            "seq": seq,
            "events": list(events),
            "meta": {"source": source, "url": "http://shop.test/"},
            "checkpoint": checkpoint,
            "exitAt": exit_at,
        },
        headers={"X-BL-Project-Key": key},
    )
    return response.status_code


def _close(harness: Harness) -> None:
    response = harness.anonymous().post(
        f"/ingest/v1/sessions/{SESSION}/end", json={"key": PROJECT_KEY}
    )
    assert response.status_code == 200


def _attempts(harness: Harness) -> list[dict[str, Any]]:
    return harness.client.get(f"{BASE}/attempts").json()["items"]


def _human_attempt(harness: Harness, task_id: str) -> str:
    """The attempt that opening a task from a study will create."""
    with harness.make_session() as db:
        version = db.query(TaskVersion).filter_by(task_id=task_id).one()
        attempt = TaskAttempt(
            id=new_id(),
            project_id=version.project_id,
            task_version_id=version.id,
            started_at=datetime(2026, 1, 1, tzinfo=UTC),
        )
        db.add(attempt)
        db.commit()
        return attempt.id


def _is_complete(harness: Harness) -> bool:
    with harness.make_session() as db:
        session = db.get(RecordedSession, SESSION)
        assert session is not None
        return is_confirmed_complete(db, session)


# Attempts


def test_an_agents_marks_create_and_end_its_attempt(harness: Harness) -> None:
    task, attempt_id = _create_task(harness.client), new_id()
    _send(harness, 0, _event(), _start(attempt_id, task["id"], 1000))
    # The version is the one it started under, whatever happens to the task later.
    harness.client.put(f"{BASE}/tasks/{task['id']}", json=_task_body(time_limit_seconds=60))
    _send(harness, 1, _end(attempt_id, task["id"], 61_000, "gave_up"))
    [attempt] = _attempts(harness)
    assert attempt["id"] == attempt_id
    assert (attempt["session_id"], attempt["task_version"]) == (SESSION, 1)
    assert (attempt["started_at"], attempt["ended_at"]) == (
        "2026-10-26T07:33:21.000Z",
        "2026-10-26T07:34:21.000Z",
    )
    assert attempt["end_reason"] == "gave_up"


def test_two_attempts_in_one_session_stay_apart(harness: Harness) -> None:
    task, first, second = _create_task(harness.client), new_id(), new_id()
    _send(harness, 0, _start(first, task["id"]), _end(first, task["id"], 1000))
    _send(harness, 1, _start(second, task["id"], 2000), _end(second, task["id"], 3000, "gave_up"))
    reasons = {attempt["id"]: attempt["end_reason"] for attempt in _attempts(harness)}
    assert reasons == {first: "done", second: "gave_up"}


def test_marks_that_repeat_or_arrive_out_of_order_give_the_same_attempt(
    harness: Harness,
) -> None:
    task, attempt_id = _create_task(harness.client), new_id()
    _send(harness, 1, _end(attempt_id, task["id"], 9000))
    _send(harness, 0, _start(attempt_id, task["id"], 1000))
    once = _attempts(harness)
    _send(harness, 2, _start(attempt_id, task["id"], 1000), _end(attempt_id, task["id"], 9000))
    assert _attempts(harness) == once
    assert once[0]["started_at"] < once[0]["ended_at"]


def test_a_session_about_no_known_task_has_no_attempt(harness: Harness) -> None:
    insider = harness.signed_in("insider", "other")
    foreign = _create_task(insider, "/api/v1/projects/other")
    for seq, task_id in enumerate(("66", foreign["id"], None, 7)):
        assert (
            _send(harness, seq, _mark("bl.task.start", attemptId=new_id(), taskId=task_id)) == 202
        )
    assert _attempts(harness) == []


@pytest.mark.parametrize(
    "event",
    [
        _mark("bl.task.start"),
        _mark("bl.task.start", attemptId="nope", taskId="nope"),
        _mark("bl.task.start", attemptId=["a"], taskId={}),
        {"type": 5, "timestamp": T0, "data": {"tag": "bl.task.start", "payload": "text"}},
        {"type": 5, "timestamp": T0, "data": None},
        {"type": 5, "timestamp": 10**30, "data": {"tag": "bl.task.end", "payload": {}}},
        {"type": 5, "data": {"tag": "bl.task.end", "payload": {}}},
    ],
)
def test_a_malformed_mark_is_recorded_but_starts_nothing(
    harness: Harness, event: dict[str, Any]
) -> None:
    assert _send(harness, 0, _event(), event) == 202
    assert _attempts(harness) == []


def test_a_person_can_only_take_up_an_attempt_that_was_made_for_them(harness: Harness) -> None:
    task = _create_task(harness.client)
    made = _human_attempt(harness, task["id"])
    _send(harness, 0, _start(new_id(), task["id"]), _start(made, task["id"], 500), source="human")
    [attempt] = _attempts(harness)
    assert (attempt["id"], attempt["session_id"]) == (made, SESSION)
    assert attempt["started_at"] == "2026-10-26T07:33:20.500Z"

    # Another visit, or another project, cannot end it.
    _send(harness, 0, _end(made, task["id"], 900), source="human", session_id=OTHER_SESSION)
    _send(harness, 0, _end(made, task["id"], 900), session_id="e" * 36, key=OTHER_PROJECT_KEY)
    assert _attempts(harness) == [attempt]


@pytest.mark.parametrize(("source", "reason"), [("human", "abandoned"), ("persona", "interrupted")])
def test_a_session_that_closes_ends_its_open_attempt(
    harness: Harness, source: str, reason: str
) -> None:
    task = _create_task(harness.client)
    attempt_id = _human_attempt(harness, task["id"])
    _send(harness, 0, _start(attempt_id, task["id"]), _event(5000), source=source)
    _close(harness)
    [attempt] = _attempts(harness)
    assert attempt["end_reason"] == reason
    # It ended with the last thing that happened, not when we noticed.
    assert attempt["ended_at"] == "2026-10-26T07:33:25.000Z"


def test_an_end_that_was_only_slow_replaces_abandoned(harness: Harness) -> None:
    task = _create_task(harness.client)
    attempt_id = _human_attempt(harness, task["id"])
    _send(harness, 0, _start(attempt_id, task["id"]), source="human")
    with harness.make_session() as db:
        assert close_idle_sessions(db, 600, now=datetime(2100, 1, 1, tzinfo=UTC)) == [SESSION]
    assert _attempts(harness)[0]["end_reason"] == "abandoned"
    _send(harness, 1, _end(attempt_id, task["id"], 8000), source="human")
    _close(harness)
    [attempt] = _attempts(harness)
    assert (attempt["end_reason"], attempt["ended_at"]) == ("done", "2026-10-26T07:33:28.000Z")


def test_reaching_the_size_limit_interrupts_the_attempt(
    harness: Harness, monkeypatch: pytest.MonkeyPatch
) -> None:
    task = _create_task(harness.client)
    attempt_id = _human_attempt(harness, task["id"])
    _send(harness, 0, _start(attempt_id, task["id"]), source="human")
    monkeypatch.setattr(get_settings(), "max_session_bytes", 1)
    assert _send(harness, 1, _event(1000), source="human") == 413
    assert _attempts(harness)[0]["end_reason"] == "interrupted"


# Complete recordings


def test_a_recording_is_complete_when_its_checkpoint_and_all_before_it_arrived(
    harness: Harness,
) -> None:
    _send(harness, 0, _event())
    assert not _is_complete(harness)
    _send(harness, 1, _event(1), checkpoint=True)
    assert _is_complete(harness)
    # More activity after it needs a checkpoint of its own.
    _send(harness, 2, _event(2))
    assert not _is_complete(harness)
    _send(harness, 3, checkpoint=True)
    assert _is_complete(harness)


def test_a_lost_final_batch_is_noticed(harness: Harness) -> None:
    """Sent 0, 1, 2 and the end; 2 was lost. The end call alone proves nothing."""
    _send(harness, 0, _event())
    _send(harness, 1, _event(1))
    _close(harness)
    assert not _is_complete(harness)


def test_a_gap_is_noticed_until_the_missing_batch_arrives(harness: Harness) -> None:
    _send(harness, 0, _event())
    _send(harness, 2, checkpoint=True)
    assert not _is_complete(harness)
    _send(harness, 1, _event(1))
    assert _is_complete(harness)


def test_a_late_checkpoint_does_not_move_the_newest_back(harness: Harness) -> None:
    _send(harness, 1, _event(1), checkpoint=True)
    _send(harness, 0, _event(), checkpoint=True)
    assert _is_complete(harness)


def test_expired_and_oversized_recordings_are_never_complete(harness: Harness) -> None:
    _send(harness, 0, _event(), checkpoint=True)
    for status in ("expired", "limit_reached"):
        with harness.make_session() as db:
            db.query(RecordedSession).update({"status": status})
            db.commit()
        assert not _is_complete(harness)


def test_marks_do_not_disturb_the_stored_batch(harness: Harness) -> None:
    task, attempt_id = _create_task(harness.client), new_id()
    _send(harness, 0, _event(), _start(attempt_id, task["id"]))
    with harness.make_session() as db:
        assert db.query(SessionChunk).one().event_count == 2
        assert db.query(Project).count() == 2


def test_criteria_ask_only_for_what_the_recorder_reports() -> None:
    source = Path(__file__).parents[2] / "recorder" / "src" / "core" / "track.js"
    if not source.is_file():
        pytest.skip("the recorder's source is not next to the API here")
    listed = re.search(r"BLOCKED_PROPERTY_TOKENS = \[(.*?)\]", source.read_text("utf-8"), re.DOTALL)
    assert listed
    assert tuple(re.findall(r"'(\w+)'", listed.group(1))) == BLOCKED_PROPERTY_TOKENS


def test_the_recorder_learns_whether_everything_before_a_batch_arrived(harness: Harness) -> None:
    def send(seq: int) -> bool:
        body = {"seq": seq, "events": [_event(seq)], "checkpoint": True, "key": PROJECT_KEY}
        url = f"/ingest/v1/sessions/{SESSION}/events"
        return harness.client.post(url, json=body).json()["complete"]

    assert (send(0), send(2), send(1), send(2)) == (True, False, True, True)


@pytest.mark.parametrize("other_seq", [1, 0])
def test_a_batch_that_arrives_together_with_another_is_kept(
    harness: Harness, monkeypatch: pytest.MonkeyPatch, other_seq: int
) -> None:
    """Both find no session yet. Only a retry of the same batch is a duplicate."""
    task, attempt_id = _create_task(harness.client), new_id()
    put = harness.store.put

    def put_after_another(key: str, data: bytes) -> None:
        monkeypatch.setattr(harness.store, "put", put)
        with harness.make_session() as db:
            moment = datetime.now(UTC)
            project = db.query(Project).filter_by(ingest_key=PROJECT_KEY).one()
            db.add(
                RecordedSession(
                    id=SESSION,
                    project_id=project.id,
                    source="persona",
                    browser_info={},
                    status="active",
                    processing_state="pending",
                    started_at=moment,
                    first_received_at=moment,
                    last_received_at=moment,
                    event_count=0,
                    chunk_count=1,
                    byte_size=0,
                )
            )
            db.flush()
            db.add(
                SessionChunk(
                    session_id=SESSION,
                    seq=other_seq,
                    object_key="other",
                    byte_size=0,
                    event_count=0,
                    received_at=moment,
                )
            )
            db.commit()
        put(key, data)

    monkeypatch.setattr(harness.store, "put", put_after_another)
    assert _send(harness, 0, _start(attempt_id, task["id"])) == 202
    with harness.make_session() as db:
        stored = [seq for (seq,) in db.query(SessionChunk.seq).order_by(SessionChunk.seq)]
        assert stored == sorted({0, other_seq})
    assert len(_attempts(harness)) == (1 if other_seq else 0)


def test_the_variant_pattern_matches_the_recorders() -> None:
    source = Path(__file__).parents[2] / "recorder/src/core/variant.js"
    if not source.exists():
        pytest.skip("the recorder is not in this image")
    found = re.search(r"VARIANT_PATTERN = /(.*?)/;", source.read_text("utf-8"))
    assert found and found.group(1) == VARIANT_PATTERN.pattern
