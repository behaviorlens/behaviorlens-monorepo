"""Finds moments in a recording that suggest a visitor had trouble.

A signal is something to look at, never a verdict: what an attempt achieved is decided by
app/evaluator.py alone. Like the evaluator this is a pure function, and each signal names
the recorded events it rests on.

    rage_click   3 or more clicks on one spot within a second
    dead_click   a click that nothing answered within a second
    inactivity   more than 10 seconds without a click, scroll or input
    backtrack    a return to a page opened earlier in the visit
    quick_exit   a visit that ends within 5 seconds of opening its last page, with
                 nothing done there; not once its task is over, or the site reported
                 something such as an order on the way to that page

Where a missing part of the recording could explain a signal, it is not reported.

A session can hold several attempts, and time outside any. Each of these stretches is
looked at on its own: no signal spans two, so what happened before an attempt, or in the
one before it, never counts for it. The replay's timeline shows the whole session; it finds
its own rage clicks and inactivity in the dashboard.

Rage clicks and inactivity are also found in the dashboard: `clusterRageClickZones`
(behaviorLensEvents.jsx) and `buildInactivityGaps` (behaviorLensInactivity.js). Both sides
must give the same answer for a recording without attempts, which
fixtures/signals/cases.json checks.

Raise SIGNALS_VERSION when a change here can change a result: every stored recording is
then looked at again.
"""

import math
from bisect import bisect_right
from dataclasses import dataclass
from typing import Any, Literal

from app.evaluator import (
    CUSTOM,
    END_TAG,
    META,
    START_TAG,
    TRACK_TAG,
    Moment,
    in_order,
    page_of,
    payload_of,
)

SIGNALS_VERSION = 2

SignalKind = Literal["rage_click", "dead_click", "inactivity", "backtrack", "quick_exit"]

# As in the dashboard.
RAGE_WINDOW_MS = 1000
RAGE_DISTANCE_PX = 30
RAGE_MIN_CLICKS = 3
RAGE_GAP_MS = 2000
INACTIVITY_MS = 10_000

DEAD_CLICK_MS = 1000
# A page is recorded once it has loaded, which can take longer than that.
PAGE_LOAD_MS = 10_000
QUICK_EXIT_MS = 5000

FULL_SNAPSHOT = 2
INCREMENTAL = 3

MUTATION = 0
MOUSE = 2
SCROLL = 3
INPUT = 5
TOUCH_MOVE = 6
DRAG = 12
# Sources the dashboard and the replay's "skip inactivity" count as activity.
ACTIVITY = {MOUSE, SCROLL, 4, INPUT, TOUCH_MOVE, DRAG}
# The page changed, or the click did what clicks there do: mutation, scroll, input, media,
# style rule, canvas, style declaration, selection and adopted style sheet.
ANSWERS = {MUTATION, SCROLL, INPUT, 7, 8, 9, 13, 14, 15}

MOUSE_DOWN = 1
CLICK = 2
FOCUS = 5
TOUCH_START = 7

# Clicking these puts the cursor in them, opens a picker or changes what is drawn, none of
# which is recorded.
FIELDS = {"input", "select", "option", "textarea"}
BUTTON_INPUTS = {"button", "submit", "reset", "image"}
UNSEEN = {"canvas", "video", "audio", "iframe", "embed", "object"}


@dataclass(frozen=True)
class Signal:
    kind: SignalKind
    # When it began and ended, in the recording's own clock.
    start: int
    end: int
    # How many clicks, for the two kinds made of them; otherwise 1.
    count: int
    # What it rests on, in order.
    events: list[Moment]
    page_url: str | None
    # The attempt it happened in, as the recording names it; None outside any.
    attempt_id: str | None


@dataclass(frozen=True)
class _Stretch:
    """A part of the recording within one attempt, or between attempts."""

    attempt_id: str | None
    moments: list[Moment]


@dataclass(frozen=True)
class _Found:
    kind: SignalKind
    events: list[Moment]
    end: int | None = None


def _source(event: dict[str, Any]) -> int | None:
    data = event.get("data")
    return (
        data.get("source") if event.get("type") == INCREMENTAL and isinstance(data, dict) else None
    )


def _mouse_type(event: dict[str, Any]) -> int | None:
    return event["data"].get("type") if _source(event) == MOUSE else None


def _number(value: Any) -> float:
    return value if isinstance(value, int | float) and math.isfinite(value) else 0


def _is_action(event: dict[str, Any]) -> bool:
    """Whether the visitor did something, beyond moving the mouse."""
    source = _source(event)
    if source == MOUSE:
        return _mouse_type(event) in (MOUSE_DOWN, CLICK, TOUCH_START)
    if source == SCROLL:
        # Sites scroll a page they just opened to its top by themselves.
        return bool(_number(event["data"].get("x")) or _number(event["data"].get("y")))
    return source in (INPUT, TOUCH_MOVE, DRAG)


class _Gaps:
    """Where batches are missing."""

    def __init__(self, sequence: list[int]) -> None:
        self._before = [
            later
            for earlier, later in zip(sequence, sequence[1:], strict=False)
            if later > earlier + 1
        ]

    def between(self, first: Moment, second: Moment) -> bool:
        """Whether something recorded between the two may be missing."""
        return bisect_right(self._before, second.seq) > bisect_right(self._before, first.seq)


# Rage clicks


def _rage_clicks(clicks: list[Moment]) -> list[_Found]:
    angry: set[int] = set()
    recent: list[int] = []
    for index, click in enumerate(clicks):
        while recent and click.timestamp - clicks[recent[0]].timestamp > RAGE_WINDOW_MS:
            recent.pop(0)
        recent.append(index)
        x, y = _point(click)
        near = [
            other
            for other in recent
            if math.dist((x, y), _point(clicks[other])) <= RAGE_DISTANCE_PX
        ]
        if len(near) >= RAGE_MIN_CLICKS:
            angry.update(near)
    bursts: list[list[Moment]] = []
    for click in sorted((clicks[index] for index in angry), key=lambda item: item.timestamp):
        if bursts and click.timestamp - bursts[-1][-1].timestamp <= RAGE_GAP_MS:
            bursts[-1].append(click)
        else:
            bursts.append([click])
    return [_Found("rage_click", burst) for burst in bursts]


def _point(click: Moment) -> tuple[float, float]:
    data = click.event["data"]
    return _number(data.get("x")), _number(data.get("y"))


# Dead clicks


class _Page:
    """The elements of the open page, by rrweb's ids."""

    def __init__(self) -> None:
        self._nodes: dict[int, tuple[str, dict[str, Any], int | None]] = {}

    def _add(self, node: Any, parent: int | None) -> None:
        waiting = [(node, parent)]
        while waiting:
            current, above = waiting.pop()
            if not isinstance(current, dict) or not isinstance(current.get("id"), int):
                continue
            tag = str(current.get("tagName") or "").lower()
            self._nodes[current["id"]] = (tag, dict(current.get("attributes") or {}), above)
            waiting += [(child, current["id"]) for child in current.get("childNodes") or []]

    def update(self, event: dict[str, Any]) -> None:
        data = event.get("data")
        if not isinstance(data, dict):
            return
        if event.get("type") == FULL_SNAPSHOT:
            self._nodes.clear()
            self._add(data.get("node"), None)
        elif _source(event) == MUTATION:
            for added in data.get("adds") or []:
                if isinstance(added, dict):
                    self._add(added.get("node"), added.get("parentId"))
            for change in data.get("attributes") or []:
                if not isinstance(change, dict) or not isinstance(change.get("id"), int):
                    continue
                node = self._nodes.get(change["id"])
                if node and isinstance(change.get("attributes"), dict):
                    for name, value in change["attributes"].items():
                        if value is None or value is False:
                            node[1].pop(name, None)
                        else:
                            node[1][name] = value

    def _ancestry(self, node_id: Any) -> list[tuple[str, dict[str, Any]]]:
        found = []
        seen = set()
        while isinstance(node_id, int) and node_id in self._nodes and node_id not in seen:
            seen.add(node_id)
            tag, attributes, parent = self._nodes[node_id]
            found.append((tag, attributes))
            node_id = parent
        return found

    def is_field(self, node_id: Any) -> bool:
        """Whether clicking here puts the cursor in a field or opens a picker."""
        for tag, attributes in self._ancestry(node_id):
            if tag in FIELDS:
                kind = str(attributes.get("type") or "").lower()
                return not (tag == "input" and kind in BUTTON_INPUTS)
            if attributes.get("contenteditable") in ("", "true", "plaintext-only", True):
                return True
        return False

    def answers_unseen(self, node_id: Any) -> bool:
        """Whether a click here can work without the recording showing it."""
        if self.is_field(node_id):
            return True
        for tag, attributes in self._ancestry(node_id):
            if tag in UNSEEN or tag == "label":
                return True
            if tag == "a":
                address = str(attributes.get("href") or "").strip().lower()
                return (
                    "download" in attributes
                    or str(attributes.get("target") or "").lower() not in ("", "_self")
                    or address.startswith(("mailto:", "tel:", "sms:"))
                )
        return False


def _answers(event: dict[str, Any], page: _Page) -> bool:
    if event.get("type") in (META, FULL_SNAPSHOT) or payload_of(event, TRACK_TAG) is not None:
        return True
    if _mouse_type(event) == FOCUS:
        # A label, or a form that shows which field is wrong.
        return page.is_field(event["data"].get("id"))
    return _source(event) in ANSWERS


def _shows_page_is_open(event: dict[str, Any]) -> bool:
    return _is_action(event) or event.get("type") == CUSTOM


def _is_dead(moments: list[Moment], at: int, page: _Page, gaps: _Gaps, left_at: int | None) -> bool:
    click = moments[at]
    # Some controls act when the button goes down, and text is selected before it comes up.
    answered = False
    for index in range(at - 1, -1, -1):
        before = moments[index]
        did = _mouse_type(before.event)
        if did in (MOUSE_DOWN, TOUCH_START):
            if answered:
                return False
            break
        if did == CLICK or click.timestamp - before.timestamp > DEAD_CLICK_MS:
            # Clicked without a press, as scripts and the keyboard do.
            break
        answered = answered or _answers(before.event, page)
    for index in range(at + 1, len(moments)):
        moment = moments[index]
        if gaps.between(click, moment):
            return False
        waited = moment.timestamp - click.timestamp
        if waited <= DEAD_CLICK_MS:
            if _answers(moment.event, page):
                return False
        elif waited > PAGE_LOAD_MS or _shows_page_is_open(moment.event):
            return True
        elif moment.event.get("type") == META:
            return False
    # The last thing done in the visit: it may have led to another site.
    return left_at is not None and left_at - click.timestamp > PAGE_LOAD_MS


def _dead_clicks(
    moments: list[Moment], first: Moment, last: Moment, gaps: _Gaps, left_at: int | None
) -> list[_Found]:
    """Those from `first` to `last`. The rest of the recording still says what was on the
    page, and whether something answered."""
    page = _Page()
    runs: list[list[Moment]] = []
    for at, moment in enumerate(moments):
        if moment.position > last.position:
            break
        page.update(moment.event)
        if _mouse_type(moment.event) != CLICK or moment.position < first.position:
            continue
        target = moment.event["data"].get("id")
        if page.answers_unseen(target) or not _is_dead(moments, at, page, gaps, left_at):
            continue
        before = runs[-1][-1] if runs else None
        if (
            before is not None
            and before.event["data"].get("id") == target
            and moment.timestamp - before.timestamp <= RAGE_GAP_MS
        ):
            runs[-1].append(moment)
        else:
            runs.append([moment])
    return [_Found("dead_click", run) for run in runs]


# Inactivity


def _inactivity(moments: list[Moment], gaps: _Gaps) -> list[_Found]:
    active = sorted(
        (moment for moment in moments if _source(moment.event) in ACTIVITY),
        key=lambda moment: moment.timestamp,
    )
    anchors = [moments[0], *active]
    return [
        _Found("inactivity", [before, after])
        for before, after in zip(anchors, anchors[1:], strict=False)
        if after.timestamp - before.timestamp > INACTIVITY_MS and not gaps.between(before, after)
    ]


# Backtracking and quick exits


def _address(href: str) -> str:
    """A page's address without the place on the page, unless that names the page."""
    address, _, fragment = href.partition("#")
    return href if fragment.startswith(("/", "!")) else address


def _pages(moments: list[Moment]) -> list[tuple[str, Moment]]:
    opened: list[tuple[str, Moment]] = []
    for moment in moments:
        href = page_of(moment.event)
        if href and (not opened or _address(href) != _address(opened[-1][0])):
            opened.append((href, moment))
    return opened


def _backtracks(pages: list[tuple[str, Moment]], first: Moment, last: Moment) -> list[_Found]:
    """Returns from `first` to `last` to a page opened there, or already open at `first`."""
    seen: dict[str, Moment] = {}
    found = []
    for href, moment in pages:
        if moment.position <= first.position:
            seen = {_address(href): first}
            continue
        if moment.position > last.position:
            break
        earlier = seen.get(_address(href))
        if earlier is not None:
            found.append(_Found("backtrack", [earlier, moment]))
        seen[_address(href)] = moment
    return found


def _mark(event: dict[str, Any]) -> str | None:
    return next((tag for tag in (START_TAG, END_TAG) if payload_of(event, tag) is not None), None)


def _quick_exit(
    moments: list[Moment],
    pages: list[tuple[str, Moment]],
    first: Moment,
    left_at: int | None,
) -> list[_Found]:
    """`first` begins the last stretch. A task begins just after its page has opened, and
    is then what was left so soon."""
    if left_at is None or not pages:
        return []
    marks = [tag for moment in moments if (tag := _mark(moment.event))]
    if marks and marks[-1] == END_TAG:
        # The task was over, so there was nothing left to stay for.
        return []
    opened = pages[-1][1]
    if left_at - opened.timestamp >= QUICK_EXIT_MS:
        return []
    last = next((item for item in reversed(moments) if _is_action(item.event)), None)
    if last is not None:
        after = [item for item in moments if item.position > last.position]
        if last.position > opened.position or any(
            payload_of(item.event, TRACK_TAG) is not None for item in after
        ):
            return []
    begun = max(opened, first, key=lambda item: item.position)
    return [_Found("quick_exit", [begun], max(left_at, begun.timestamp))]


def _latest(changes: list[tuple[tuple[int, int], str | None]], moment: Moment) -> str | None:
    """The value in force at a moment, of (position, value) pairs in order."""
    index = bisect_right(changes, moment.position, key=lambda change: change[0])
    return changes[index - 1][1] if index else None


def _stretches(moments: list[Moment]) -> list[_Stretch]:
    """The recording, cut wherever an attempt begins or ends."""
    stretches = [_Stretch(None, [])]
    for moment in moments:
        if mark := _mark(moment.event):
            started = payload_of(moment.event, START_TAG) if mark == START_TAG else None
            named = (started or {}).get("attemptId")
            attempt_id = named if isinstance(named, str) else None
            if attempt_id != stretches[-1].attempt_id:
                stretches.append(_Stretch(attempt_id, []))
        stretches[-1].moments.append(moment)
    return [stretch for stretch in stretches if stretch.moments]


def detect_signals(
    batches: list[tuple[int, list[dict[str, Any]]]], left_at: int | None
) -> list[Signal]:
    """The signals in a recording, in the order they began. `left_at` is when the visitor
    left, in the recording's clock, or None if that is not known."""
    moments = in_order(batches)
    if not moments:
        return []
    gaps = _Gaps(sorted({seq for seq, _ in batches}))
    pages = _pages(moments)
    stretches = _stretches(moments)
    found: list[tuple[_Found, str | None]] = []
    for stretch in stretches:
        first, last = stretch.moments[0], stretch.moments[-1]
        clicks = [moment for moment in stretch.moments if _mouse_type(moment.event) == CLICK]
        here = [
            *_rage_clicks(clicks),
            *_dead_clicks(moments, first, last, gaps, left_at),
            *_inactivity(stretch.moments, gaps),
            *_backtracks(pages, first, last),
        ]
        if stretch is stretches[-1]:
            here += _quick_exit(moments, pages, first, left_at)
        found += [(item, stretch.attempt_id) for item in here]

    opened: list[tuple[tuple[int, int], str | None]] = [
        (moment.position, href) for href, moment in pages
    ]
    signals = [
        Signal(
            kind=item.kind,
            start=item.events[0].timestamp,
            end=item.events[-1].timestamp if item.end is None else item.end,
            count=len(item.events) if item.kind in ("rage_click", "dead_click") else 1,
            events=item.events,
            page_url=_latest(opened, item.events[-1]),
            attempt_id=attempt_id,
        )
        for item, attempt_id in found
    ]
    return sorted(signals, key=lambda signal: (signal.start, signal.kind))
