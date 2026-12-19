"""The signal detectors, and how signals are stored and returned."""

import json
from datetime import timedelta
from pathlib import Path
from typing import Any

import pytest
from sqlalchemy import select

from app import signals, stored_signals
from app.collab import new_id
from app.evaluator import in_order
from app.models import RecordedSession
from app.signals import Signal, detect_signals
from app.storage import chunk_key
from app.tasks import apply_retention, find_signals, process_session
from tests.conftest import PROJECT_KEY, Harness
from tests.test_attempts import SESSION, _attempts, _close, _end, _event, _send, _start
from tests.test_studies import BASE, OTHER, _create_task

CASES = json.loads(
    (Path(__file__).parents[2] / "fixtures" / "signals" / "cases.json").read_text("utf-8")
)
T0 = 1_700_000_000_000
SHOP = "https://shop.test"

Event = dict[str, Any]


def _at(offset: int, kind: int, data: Event) -> Event:
    return {"type": kind, "timestamp": T0 + offset, "data": data}


def _page(offset: int, path: str = "/") -> Event:
    return _at(offset, 4, {"href": f"{SHOP}{path}"})


def _did(offset: int, source: int, **data: Any) -> Event:
    return _at(offset, 3, {"source": source, **data})


def _click(offset: int, target: int = 10) -> Event:
    return _did(offset, 2, type=2, id=target, x=target * 100, y=50)


def _changed(offset: int) -> Event:
    return _did(offset, 0, adds=[], removes=[], texts=[], attributes=[])


def _moved(offset: int) -> Event:
    return _did(offset, 1, positions=[])


def _focus(offset: int, target: int) -> Event:
    return _did(offset, 2, type=5, id=target)


def _element(node_id: int, tag: str, *children: Event, **attributes: Any) -> Event:
    named = {name.replace("_", "-"): value for name, value in attributes.items()}
    return {
        "type": 2,
        "id": node_id,
        "tagName": tag,
        "attributes": named,
        "childNodes": list(children),
    }


def _snapshot(offset: int, *elements: Event) -> Event:
    return _at(offset, 2, {"node": {"type": 0, "id": 1, "childNodes": list(elements)}})


# 10 a button with 11 inside it, 12 plain text, 20 a text field.
BODY = _snapshot(
    1,
    _element(10, "button", _element(11, "span")),
    _element(12, "p"),
    _element(20, "input", type="text"),
)


def _mark(offset: int, tag: str, attempt_id: str = "a") -> Event:
    return _at(offset, 5, {"tag": tag, "payload": {"attemptId": attempt_id}})


def _found(
    *events: Event, kind: str | None = None, left_at: int | None = None
) -> list[tuple[str, int, int, int]]:
    """(kind, start, end, count) of the signals in one batch."""
    left = None if left_at is None else T0 + left_at
    return [
        (signal.kind, signal.start - T0, signal.end - T0, signal.count)
        for signal in detect_signals([(0, list(events))], left)
        if kind in (None, signal.kind)
    ]


def _dead(*events: Event, left_at: int | None = None) -> list[tuple[str, int, int, int]]:
    return _found(_page(0), BODY, *events, kind="dead_click", left_at=left_at)


# Shared with the dashboard


@pytest.mark.parametrize("case", CASES, ids=lambda case: case["name"])
def test_the_dashboard_finds_the_same(case: dict[str, Any]) -> None:
    start = case["events"][0]["timestamp"]

    def found(kind: str) -> list[Signal]:
        return [item for item in detect_signals([(0, case["events"])], None) if item.kind == kind]

    assert [
        {"start_ms": item.start - start, "end_ms": item.end - start, "count": item.count}
        for item in found("rage_click")
    ] == case["rage_clicks"]
    assert [
        {"start_ms": item.start - start, "end_ms": item.end - start} for item in found("inactivity")
    ] == case["inactivity"]


# Dead clicks


def test_a_click_nothing_answers_is_dead() -> None:
    assert _dead(_click(1000), _moved(1500), _click(5000), _changed(5100)) == [
        ("dead_click", 1000, 1000, 1)
    ]


@pytest.mark.parametrize(
    "answer",
    [
        pytest.param(_changed(2000), id="the page changed"),
        pytest.param(_page(2000, "/next"), id="a page opened"),
        pytest.param(_did(1900, 3, id=1, x=0, y=900), id="it scrolled"),
        pytest.param(_did(1900, 5, id=21, text="", isChecked=True), id="a box was ticked"),
        pytest.param(_did(1900, 7, type=0, id=30), id="a video started"),
        pytest.param(_did(1900, 13, id=40, set={}), id="a style changed"),
        pytest.param(_focus(1900, 20), id="a field was pointed out"),
        pytest.param(_at(1900, 5, {"tag": "bl.track", "payload": {"name": "x"}}), id="reported"),
    ],
)
def test_an_answered_click_is_not_dead(answer: Event) -> None:
    assert _dead(_click(1000), answer, _click(9000, 12), _changed(9001)) == []


def test_an_answer_after_a_second_is_too_late() -> None:
    later = (_click(9000, 12), _changed(9001))
    assert _dead(_click(1000), _changed(2001), *later) == [("dead_click", 1000, 1000, 1)]


def test_a_button_taking_focus_is_no_answer() -> None:
    assert len(_dead(_click(1000), _focus(1001, 10), _click(5000), _changed(5001))) == 1


def test_a_control_may_act_when_it_is_pressed() -> None:
    def press(offset: int) -> Event:
        return _did(offset, 2, type=1, id=10, x=0, y=0)

    tail = (_click(9000, 12), _changed(9001))
    assert _dead(press(900), _changed(910), _click(1000), *tail) == []
    # What happened before the press was not about this click.
    assert len(_dead(_changed(890), press(900), _click(1000), *tail)) == 1


def test_a_slow_page_is_an_answer() -> None:
    opened = _page(7000, "/next")
    assert _dead(_click(1000), _moved(3000), opened, _click(9000), _changed(9001)) == []
    # Unless they did something else meanwhile, or it took longer than a page takes.
    scrolled = _did(4000, 3, id=1, x=0, y=300)
    assert len(_dead(_click(1000), scrolled, opened)) == 1
    assert len(_dead(_click(1000), _page(11_001, "/next"))) == 1


@pytest.mark.parametrize(
    "element",
    [
        _element(50, "input", type="text"),
        _element(50, "input", type="file"),
        _element(50, "textarea"),
        _element(50, "select"),
        _element(50, "label"),
        _element(50, "canvas"),
        _element(50, "div", contenteditable=""),
        _element(50, "a", href="https://other.test", target="_blank"),
        _element(50, "a", href="/report.pdf", download=""),
        _element(50, "a", href="mailto:help@shop.test"),
        _element(49, "a", _element(50, "img"), href="/new", target="_blank"),
    ],
    ids=lambda element: f"{element['tagName']} {element['attributes']}",
)
def test_clicks_that_work_unseen_are_not_dead(element: Event) -> None:
    events = (_snapshot(1, element), _click(1000, 50), _click(5000, 99), _changed(5001))
    assert _found(*events, kind="dead_click") == []


@pytest.mark.parametrize(
    "element",
    [
        _element(50, "input", type="submit"),
        _element(50, "a", href="/here"),
        _element(50, "a", href="/here", target="_self"),
        _element(50, "img"),
        _element(50, "div", contenteditable="false"),
    ],
    ids=lambda element: f"{element['tagName']} {element['attributes']}",
)
def test_other_elements_can_be_dead(element: Event) -> None:
    events = (_snapshot(1, element), _click(1000, 50), _click(5000, 99), _changed(5001))
    assert _found(*events, kind="dead_click") == [("dead_click", 1000, 1000, 1)]


def test_elements_added_and_changed_later_are_known() -> None:
    added = _did(
        500,
        0,
        adds=[{"parentId": 1, "node": _element(60, "a", href="/x")}],
        attributes=[],
    )
    changed = _did(600, 0, adds=[], attributes=[{"id": 60, "attributes": {"target": "_blank"}}])
    removed = _did(700, 0, adds=[], attributes=[{"id": 60, "attributes": {"target": None}}])
    tail = (_click(3000, 60), _click(9000), _changed(9001))
    assert _dead(added, changed, *tail) == []
    assert len(_dead(added, changed, removed, *tail)) == 1


def test_repeated_dead_clicks_on_one_element_are_one_signal() -> None:
    clicks = [_click(offset) for offset in (1000, 1300, 3300)]
    elsewhere = [_click(3400, 12), _click(9000, 12)]
    assert _dead(*clicks, *elsewhere, _changed(9001)) == [
        ("dead_click", 1000, 3300, 3),
        ("dead_click", 3400, 3400, 1),
    ]


def test_the_last_click_may_have_led_away() -> None:
    assert _dead(_click(1000), _moved(2500)) == []
    assert _dead(_click(1000), left_at=4000) == []
    # They stayed, so it did not.
    assert len(_dead(_click(1000), left_at=12_000)) == 1
    assert len(_dead(_click(1000), _mark(3000, "bl.task.end"))) == 1


# Backtracking and quick exits


def test_returning_to_an_earlier_page_is_backtracking() -> None:
    visit = [_page(0), _page(1000, "/a"), _page(2000, "/b"), _page(3000, "/a"), _page(4000, "/c")]
    [signal] = detect_signals([(0, visit)], None)
    assert (signal.kind, signal.start - T0, signal.end - T0) == ("backtrack", 1000, 3000)
    assert [moment.index for moment in signal.events] == [1, 3]
    assert signal.page_url == f"{SHOP}/a"


def test_reloading_and_moving_within_a_page_is_not() -> None:
    assert _found(_page(0), _page(1000), _page(2000, "/#top"), _page(3000)) == []
    # Where the part after "#" names the page, it is another page.
    routes = [_page(0, "/#/a"), _page(1000, "/#/b"), _page(2000, "/#/a")]
    assert _found(*routes) == [("backtrack", 0, 2000, 1)]


def test_leaving_soon_after_the_last_page_is_a_quick_exit() -> None:
    visit = (_page(0), _page(20_000, "/a"), _moved(21_000))
    assert _found(*visit, left_at=24_999) == [("quick_exit", 20_000, 24_999, 1)]
    assert _found(*visit, left_at=25_000) == []
    # Not known when they left.
    assert _found(*visit) == []


def test_doing_something_there_is_not_a_quick_exit() -> None:
    scrolled_to_top = _did(1100, 3, id=1, x=0, y=0)
    assert len(_found(_page(1000), scrolled_to_top, left_at=3000)) == 1
    scrolled = _did(1100, 3, id=1, x=0, y=10)
    assert _found(_page(1000), scrolled, left_at=3000) == []
    assert _found(_page(1000), _click(1100), left_at=3000, kind="quick_exit") == []


def test_leaving_when_the_task_is_over_is_not_a_quick_exit() -> None:
    during = (_mark(0, "bl.task.start"), _page(1000))
    assert len(_found(*during, left_at=2000)) == 1
    assert _found(*during, _mark(1500, "bl.task.end"), left_at=2000) == []


def test_leaving_after_a_confirmation_is_not_a_quick_exit() -> None:
    reported = _at(1100, 5, {"tag": "bl.track", "payload": {"name": "order_placed"}})
    visit = (_page(0, "/checkout"), _click(1000), reported, _page(1200, "/order"))
    assert _found(*visit, left_at=3000) == []
    # A report that nothing the visitor did led to says nothing.
    assert len(_found(_page(0), reported, left_at=3000)) == 1
    earlier = (_page(0), reported, _click(2000), _page(2100, "/cart"))
    assert len(_found(*earlier, left_at=3000)) == 1


# Recordings with parts missing, and odd ones


def test_a_missing_batch_could_explain_it() -> None:
    before: list[Event] = [_page(0), BODY, _click(1000)]
    after = [_click(20_000), _changed(20_001)]
    kinds = {signal.kind for signal in detect_signals([(0, before), (1, after)], None)}
    assert kinds == {"dead_click", "inactivity"}
    assert detect_signals([(0, before), (2, after)], None) == []


def test_order_of_arrival_does_not_matter() -> None:
    batches = [(0, [_page(0), BODY, _click(1000)]), (1, [_click(20_000)]), (2, [_page(21_000)])]
    assert detect_signals(batches, None) == detect_signals(batches[::-1], None)


def test_odd_recordings_do_no_harm() -> None:
    assert detect_signals([], None) == []
    assert detect_signals([(0, [])], T0) == []
    odd: list[Event] = [
        {},
        {"type": 3, "timestamp": "soon", "data": None},
        {"type": 3, "data": {"source": 2, "type": 2, "x": "left", "y": None}},
        {"type": 3, "data": {"source": 0, "adds": [None, {}], "attributes": [None, {"id": 1}]}},
        {"type": 2, "data": {"node": {"id": 1, "childNodes": [None, "x", {"id": 1}]}}},
        {"type": 4, "data": {"href": 7}},
        {"type": 5, "data": {"tag": "bl.task.start", "payload": {"attemptId": 3}}},
    ]
    detect_signals([(0, odd)], T0)


def test_signals_belong_to_the_attempt_they_happened_in() -> None:
    visit = [
        _page(0),
        BODY,
        _click(100),
        _mark(2000, "bl.task.start", "first"),
        _click(3000),
        _mark(5000, "bl.task.end", "first"),
        _click(6000),
        _mark(8000, "bl.task.start", "second"),
        # Reading the next task is part of it.
        _click(19_000),
        _changed(19_001),
    ]
    assert [(item.kind, item.attempt_id) for item in detect_signals([(0, visit)], None)] == [
        ("dead_click", None),
        ("dead_click", "first"),
        ("dead_click", None),
        ("inactivity", "second"),
    ]
    assert len(in_order([(0, visit)])) == len(visit)


def _per_attempt(*events: Event, left_at: int | None = None) -> list[tuple[str, str | None, int]]:
    left = None if left_at is None else T0 + left_at
    return [
        (item.kind, item.attempt_id, item.count)
        for item in detect_signals([(0, list(events))], left)
    ]


def _next_task(offset: int) -> tuple[Event, Event]:
    return _mark(offset, "bl.task.end", "a"), _mark(offset + 1, "bl.task.start", "b")


def test_no_signal_spans_two_attempts() -> None:
    begin = (_page(0), BODY, _mark(10, "bl.task.start", "a"))
    answer = _changed(1250)
    # Three clicks within a second, of which the second attempt made one.
    assert (
        _per_attempt(*begin, _click(1000), _click(1100), *_next_task(1150), _click(1200), answer)
        == []
    )
    # One run of dead clicks on one element, with a task change in the middle.
    clicks = (_click(1000), _click(2000), *_next_task(2500), _click(3000), _did(5000, 3, y=5))
    assert _per_attempt(*begin, *clicks) == [("dead_click", "a", 2), ("dead_click", "b", 1)]
    # 14 quiet seconds, 7 in each.
    quiet = (_did(1000, 3, y=5), *_next_task(8000), _did(15_000, 3, y=9))
    assert _per_attempt(*begin, *quiet) == []
    # The first attempt opened the page that the second one opens for the first time.
    pages = (_page(1000, "/cart"), _page(2000, "/"), *_next_task(3000), _page(4000, "/cart"))
    assert _per_attempt(*begin, *pages) == [("backtrack", "a", 1)]


def test_an_attempt_starts_on_the_page_that_is_open() -> None:
    visit = (_page(0), BODY, *_next_task(1000), _page(2000, "/cart"), _page(3000, "/"))
    [signal] = detect_signals([(0, list(visit))], None)
    assert (signal.kind, signal.attempt_id) == ("backtrack", "b")
    # It rests on nothing from before the attempt.
    assert [moment.timestamp - T0 for moment in signal.events] == [1001, 3000]


def test_leaving_a_task_at_once_is_its_own_quick_exit() -> None:
    visit = (_page(0), BODY, _mark(50, "bl.task.start", "a"))
    assert _per_attempt(*visit, left_at=3000) == [("quick_exit", "a", 1)]


# Stored signals

DEAD_VISIT = (_page(0), BODY, _click(1000), _click(4000))


def _signals(harness: Harness, session_id: str = SESSION) -> dict[str, Any]:
    return harness.client.get(f"{BASE}/sessions/{session_id}/signals").json()


def test_signals_are_found_when_the_session_closes(harness: Harness) -> None:
    _send(harness, 0, *DEAD_VISIT, _changed(4001))
    assert _signals(harness) == {"ready": False, "items": []}
    _close(harness)
    process_session(SESSION)
    assert _signals(harness) == {
        "ready": True,
        "items": [
            {
                "kind": "dead_click",
                "attempt_id": None,
                "page_url": f"{SHOP}/",
                "replay_time_ms": 1000,
                "duration_ms": 0,
                "count": 1,
                "events": [
                    {
                        "chunk_seq": 0,
                        "event_index": 2,
                        "timestamp_ms": T0 + 1000,
                        "replay_time_ms": 1000,
                    }
                ],
            }
        ],
    }
    # Looking again changes nothing.
    process_session(SESSION)
    assert len(_signals(harness)["items"]) == 1


def test_a_late_batch_replaces_them(harness: Harness) -> None:
    _send(harness, 0, *DEAD_VISIT)
    _close(harness)
    process_session(SESSION)
    assert len(_signals(harness)["items"]) == 1
    _send(harness, 1, _click(6000), _click(9000), _changed(9001))
    assert _signals(harness) == {"ready": False, "items": []}
    # Open again, so there is nothing to look at yet.
    assert find_signals() == 0
    _close(harness)
    # The job for this close is lost.
    assert find_signals() == 1
    # The click at 4 s is dead too now, and one with the click at 6 s.
    assert [item["count"] for item in _signals(harness)["items"]] == [1, 2]
    assert find_signals() == 0


def test_a_change_to_the_detectors_looks_again(
    harness: Harness, monkeypatch: pytest.MonkeyPatch
) -> None:
    _send(harness, 0, *DEAD_VISIT)
    _close(harness)
    assert find_signals() == 1
    monkeypatch.setattr(signals, "DEAD_CLICK_MS", 5000)
    monkeypatch.setattr(stored_signals, "SIGNALS_VERSION", signals.SIGNALS_VERSION + 1)
    assert find_signals() == 1
    assert _signals(harness) == {"ready": True, "items": []}


def test_an_unreadable_recording_does_not_stop_the_others(harness: Harness) -> None:
    for session_id in (SESSION, "b" * 36):
        harness.anonymous().post(
            f"/ingest/v1/sessions/{session_id}/events",
            json={"seq": 0, "events": list(DEAD_VISIT)},
            headers={"X-BL-Project-Key": PROJECT_KEY},
        )
    with harness.make_session() as db:
        for session in db.scalars(select(RecordedSession)):
            session.status = "completed"
        db.commit()
        project_id = db.scalar(select(RecordedSession.project_id))
        assert project_id is not None
    harness.store.put(chunk_key(project_id, SESSION, 0), b"not gzip")
    assert find_signals() == 1
    assert _signals(harness, "b" * 36)["ready"] is True
    assert _signals(harness)["ready"] is False


def test_attempts_count_their_signals(harness: Harness) -> None:
    task, attempt_id = _create_task(harness.client), new_id()
    _send(
        harness,
        0,
        _event(),
        _start(attempt_id, task["id"], 10),
        BODY,
        _click(1000),
        _click(4000),
        _changed(4001),
        _end(attempt_id, task["id"], 9000),
    )
    assert _attempts(harness)[0]["signals"] is None
    _close(harness)
    process_session(SESSION)
    [attempt] = _attempts(harness)
    assert attempt["signals"] == {"dead_click": 1}
    assert _signals(harness)["items"][0]["attempt_id"] == attempt_id


def test_an_attempt_only_the_recording_knows_is_not_stored(harness: Harness) -> None:
    _send(harness, 0, _page(0), _mark(1, "bl.task.start", new_id()), BODY, *DEAD_VISIT[2:])
    _close(harness)
    process_session(SESSION)
    assert [item["attempt_id"] for item in _signals(harness)["items"]] == [None]


def test_a_quick_exit_uses_when_the_last_batch_arrived(harness: Harness) -> None:
    def visit(
        session_id: str, stayed_seconds: int, ending: dict[str, Any], source: str
    ) -> list[str]:
        """Opens a page, does nothing, and leaves after a while. Their clock is years
        away from ours."""
        headers = {"X-BL-Project-Key": PROJECT_KEY}
        url = f"/ingest/v1/sessions/{session_id}"
        first = {"seq": 0, "events": [_page(0)], "meta": {"source": source}}
        moved = {"seq": 1, "events": [_moved(1000)]}
        last = {"seq": 2, "events": [], **ending}
        for batch in (first, moved, last):
            sent = harness.anonymous().post(f"{url}/events", json=batch, headers=headers)
            assert sent.status_code == 202
        with harness.make_session() as db:
            session = db.get(RecordedSession, session_id)
            assert session is not None
            opened, slow, left = sorted(session.chunks, key=lambda chunk: chunk.seq)
            # 4 seconds on its way, which says nothing about the clocks.
            slow.received_at = opened.received_at + timedelta(seconds=5)
            left.received_at = opened.received_at + timedelta(seconds=stayed_seconds)
            session.status = "completed"
            db.commit()
        find_signals()
        return [item["kind"] for item in _signals(harness, session_id)["items"]]

    ended = {"checkpoint": True}
    assert visit("quick" * 4, 3, ended, "human") == ["quick_exit"]
    # A closed tab, which nobody can confirm in an ordinary visit.
    assert visit("close" * 4, 3, {"exitAt": T0 + 3000}, "human") == ["quick_exit"]
    assert visit("stays" * 4, 8, ended, "human") == []
    # The end may be missing, or a program chose it.
    assert visit("loses" * 4, 3, {}, "human") == []
    assert visit("agent" * 4, 3, ended, "persona") == []


def test_many_clicks_keep_their_count_and_the_first_events(harness: Harness) -> None:
    _send(harness, 0, _page(0), BODY, *[_click(1000 + 100 * index) for index in range(70)])
    _close(harness)
    process_session(SESSION)
    rage = next(item for item in _signals(harness)["items"] if item["kind"] == "rage_click")
    assert (rage["count"], len(rage["events"])) == (70, stored_signals.MAX_EVENTS)


def test_signals_outlive_the_recording(harness: Harness) -> None:
    _send(harness, 0, *DEAD_VISIT)
    _close(harness)
    process_session(SESSION)
    assert harness.client.get(f"{OTHER}/sessions/{SESSION}/signals").status_code == 404
    apply_retention()
    assert len(_signals(harness)["items"]) == 1
    assert find_signals() == 0
