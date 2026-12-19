"""Grades one task attempt from its recording.

A pure function of the criteria and the recorded events: no database, no clock, no
model. The same input always gives the same result, so results can be reproduced.

    success                  the success criteria were met in time, even if other parts
                             of the recording are missing
    technical_interruption   the run broke down before that, which is nobody's failure
    inconclusive             not met as far as we can see, but a missing part of the
                             recording could hide it
    failure                  the recording is complete and they were not met

Raise EVALUATOR_VERSION when a change here can change a result: every attempt whose
recording still exists is then graded again, and its earlier results are kept.
"""

from collections.abc import Iterator
from dataclasses import dataclass, field
from typing import Any, Literal
from urllib.parse import urlsplit

from pydantic import TypeAdapter, ValidationError

from app.criteria import (
    AllRules,
    Criteria,
    CustomEvent,
    InteractionOccurred,
    PropertyMatch,
    Rule,
    UrlMatches,
)

EVALUATOR_VERSION = 1

_RULE: TypeAdapter[UrlMatches | InteractionOccurred | CustomEvent] = TypeAdapter(
    UrlMatches | InteractionOccurred | CustomEvent
)

META = 4
CUSTOM = 5
START_TAG = "bl.task.start"
END_TAG = "bl.task.end"
INTERACTION_TAG = "bl.interaction"
TRACK_TAG = "bl.track"

Outcome = Literal["success", "failure", "inconclusive", "technical_interruption"]
Reason = Literal[
    "criteria_met",
    # Failures.
    "failure_criteria_met",
    "time_limit",
    "gave_up",
    "criteria_not_met",
    "abandoned",
    # Neither.
    "interrupted",
    "recording_incomplete",
]


@dataclass(frozen=True)
class Recording:
    """A session's batches as they arrived: (seq, events), in any order."""

    batches: list[tuple[int, list[dict[str, Any]]]]
    # Nothing after the last batch is missing (app/attempts.py).
    confirmed_complete: bool


@dataclass(frozen=True)
class Moment:
    """One recorded event: where it is stored, and when it happened."""

    seq: int
    index: int
    timestamp: int
    event: dict[str, Any]

    @property
    def position(self) -> tuple[int, int]:
        return self.seq, self.index


@dataclass(frozen=True)
class Check:
    """One rule of the criteria, and the event that met it."""

    criteria: Literal["success", "failure"]
    # Where the rule is in the criteria: "" is the only rule, "1.0" the first rule inside
    # the second.
    path: str
    description: str
    evidence: Moment | None


@dataclass(frozen=True)
class Evaluation:
    outcome: Outcome
    reason: Reason
    # Whether every event the result depends on is there.
    complete: bool
    checks: list[Check] = field(default_factory=list)


def in_order(batches: list[tuple[int, list[dict[str, Any]]]]) -> list[Moment]:
    """Every event of a recording, in the order it was recorded."""
    found = []
    last = 0
    for seq, events in sorted(batches, key=lambda batch: batch[0]):
        for index, event in enumerate(events):
            stamp = event.get("timestamp")
            # An event without a usable time happened about when the one before it did.
            last = stamp if isinstance(stamp, int) else last
            found.append(Moment(seq, index, last, event))
    return found


def payload_of(event: dict[str, Any], tag: str) -> dict[str, Any] | None:
    data = event.get("data")
    if event.get("type") != CUSTOM or not isinstance(data, dict) or data.get("tag") != tag:
        return None
    payload = data.get("payload")
    return payload if isinstance(payload, dict) else None


def page_of(event: dict[str, Any]) -> str | None:
    """The address an event shows to be open: a new page's, or the one that was clicked on.
    The recorder notes a new page only after a moment, so one that an agent clicks straight
    through appears in that click alone."""
    interaction = payload_of(event, INTERACTION_TAG)
    if interaction is not None:
        href = interaction.get("url")
    else:
        data = event.get("data")
        href = data.get("href") if event.get("type") == META and isinstance(data, dict) else None
    return href if isinstance(href, str) else None


@dataclass(frozen=True)
class _Window:
    """What was recorded during the attempt."""

    moments: list[Moment]
    # The page that was open when it began.
    first_page: str | None
    start: Moment
    # The batch that closes the window; None when only the end of the recording does.
    last_seq: int | None
    # The attempt's own end mark.
    end: Moment | None


def _window(moments: list[Moment], attempt_id: str) -> _Window | None:
    """The part between the attempt's marks; None when its start is not recorded."""
    start: Moment | None = None
    page: str | None = None
    inside: list[Moment] = []
    for moment in moments:
        if start is None:
            mark = payload_of(moment.event, START_TAG)
            if mark and mark.get("attemptId") == attempt_id:
                start = moment
            else:
                page = page_of(moment.event) or page
            continue
        ended = payload_of(moment.event, END_TAG)
        if ended and ended.get("attemptId") == attempt_id:
            return _Window(inside, page, start, moment.seq, moment)
        began = payload_of(moment.event, START_TAG)
        if began and began.get("attemptId") != attempt_id:
            # Only one attempt runs at a time, so this one was over.
            return _Window(inside, page, start, moment.seq, None)
        inside.append(moment)
    return _Window(inside, page, start, None, None) if start else None


def recorded_rules(
    batches: list[tuple[int, list[dict[str, Any]]]],
) -> list[tuple[UrlMatches | InteractionOccurred | CustomEvent, str | None, Moment]]:
    """Rules this recording meets, each with the name of its element and the event that
    first met it: what someone writing criteria can choose from. An event the site
    reported comes with every property that a rule can ask for."""
    found: dict[str, tuple[UrlMatches | InteractionOccurred | CustomEvent, str | None, Moment]] = {}
    page: str | None = None
    for moment in in_order(batches):
        offered: list[tuple[dict[str, Any], str | None]] = []
        href = page_of(moment.event)
        if href and href != page:
            # The page someone landed on is where an attempt starts, not somewhere it went.
            if page is not None:
                path = _path_of(href)
                rule = {"type": "url_matches", "part": "path", "match": "equals", "value": path}
                offered.append((rule, None))
            page = href
        interaction = payload_of(moment.event, INTERACTION_TAG)
        if interaction is not None:
            name = interaction.get("name")
            rule = {
                "type": "interaction_occurred",
                "interaction": interaction.get("type"),
                "selector": interaction.get("selector"),
            }
            offered.append((rule, name if isinstance(name, str) else None))
        tracked = payload_of(moment.event, TRACK_TAG)
        if tracked is not None:
            rule = {
                "type": "custom_event",
                "name": tracked.get("name"),
                "properties": _property_rules(tracked.get("properties")),
            }
            offered.append((rule, None))
        for fields, name in offered:
            try:
                rule = _RULE.validate_python(fields)
            except ValidationError:
                # Recorded, but nothing a criterion can ask for.
                continue
            found.setdefault(rule.model_dump_json(), (rule, name, moment))
    return list(found.values())


def _property_rules(properties: Any) -> list[dict[str, Any]]:
    rules = []
    for name, value in properties.items() if isinstance(properties, dict) else ():
        match = "contains" if isinstance(value, list) else "equals"
        for item in value if isinstance(value, list) else [value]:
            try:
                rules.append(PropertyMatch(name=name, match=match, value=item).model_dump())
            except ValidationError:
                continue
    return rules[:10]


# Rules. Each is met from its first matching event on, so a rule's answer is that event.


def _pages_opened(window: _Window) -> Iterator[tuple[str, Moment]]:
    """Pages the attempt went to. The one already open does not count: it may be where
    the attempt before this one ended, such as the order confirmation."""
    current = window.first_page
    for moment in window.moments:
        href = page_of(moment.event)
        if href and href != current:
            current = href
            yield href, moment


def _path_of(href: str) -> str | None:
    try:
        return urlsplit(href).path or "/"
    except ValueError:
        return None


def _url_matches(rule: UrlMatches, href: str) -> bool:
    address = _path_of(href) if rule.part == "path" else href
    if address is None:
        return False
    if rule.match == "equals":
        return address == rule.value
    if rule.match == "starts_with":
        return address.startswith(rule.value)
    return rule.value in address


def _same(recorded: Any, wanted: str | bool | int | float) -> bool:
    # Python holds True and 1 to be equal; a criterion that asks for one means that one.
    return isinstance(recorded, bool) == isinstance(wanted, bool) and recorded == wanted


def _property_matches(wanted: PropertyMatch, properties: dict[str, Any]) -> bool:
    if wanted.name not in properties:
        return False
    recorded = properties[wanted.name]
    if wanted.match == "equals":
        return _same(recorded, wanted.value)
    return isinstance(recorded, list) and any(_same(item, wanted.value) for item in recorded)


def _first_match(
    rule: UrlMatches | InteractionOccurred | CustomEvent, window: _Window
) -> Moment | None:
    if isinstance(rule, UrlMatches):
        pages = _pages_opened(window)
        return next((moment for href, moment in pages if _url_matches(rule, href)), None)
    for moment in window.moments:
        if isinstance(rule, InteractionOccurred):
            payload = payload_of(moment.event, INTERACTION_TAG)
            if (
                payload
                and payload.get("type") == rule.interaction
                and payload.get("selector") == rule.selector
            ):
                return moment
        else:
            payload = payload_of(moment.event, TRACK_TAG)
            if not payload or payload.get("name") != rule.name:
                continue
            recorded = payload.get("properties")
            properties = recorded if isinstance(recorded, dict) else {}
            if all(_property_matches(wanted, properties) for wanted in rule.properties):
                return moment
    return None


INTERACTION_WORDS = {"click": "Clicked", "change": "Changed", "submit": "Submitted"}
URL_WORDS = {"equals": "is", "starts_with": "starts with", "contains": "contains"}


def describe(rule: UrlMatches | InteractionOccurred | CustomEvent) -> str:
    if isinstance(rule, UrlMatches):
        part = "path" if rule.part == "path" else "address"
        return f"Opened a page whose {part} {URL_WORDS[rule.match]} {rule.value}"
    if isinstance(rule, InteractionOccurred):
        return f"{INTERACTION_WORDS[rule.interaction]} {rule.selector}"
    wanted = " and ".join(
        f"{item.name} {'contains' if item.match == 'contains' else 'is'} "
        + (str(item.value).lower() if isinstance(item.value, bool) else str(item.value))
        for item in rule.properties
    )
    return f"The site reported {rule.name}" + (f" where {wanted}" if wanted else "")


def _check(
    criteria: Literal["success", "failure"],
    rule: Rule,
    window: _Window,
    checks: list[Check],
    path: str = "",
) -> Moment | None:
    """The event at which the rule was first met, adding each simple rule to `checks`."""
    if isinstance(rule, UrlMatches | InteractionOccurred | CustomEvent):
        met = _first_match(rule, window)
        checks.append(Check(criteria, path, describe(rule), met))
        return met
    moments = [
        _check(criteria, child, window, checks, f"{path}.{index}" if path else str(index))
        for index, child in enumerate(rule.rules)
    ]
    found = [moment for moment in moments if moment is not None]
    if isinstance(rule, AllRules):
        if len(found) < len(moments):
            return None
        return max(found, key=lambda moment: moment.position)
    return min(found, key=lambda moment: moment.position, default=None)


def _nothing_missing(
    recording: Recording, moments: list[Moment], window: _Window, deadline: int | None
) -> bool:
    """Whether no missing batch could hold an event that counts: one after the attempt's
    start and before its end or its time limit."""
    last = window.last_seq
    if deadline is not None:
        late = next(
            (
                moment.seq
                for moment in moments
                if moment.position > window.start.position and moment.timestamp > deadline
            ),
            None,
        )
        if late is not None:
            last = late if last is None else min(last, late)
    received = {seq for seq, _ in recording.batches}
    if last is None:
        if not recording.confirmed_complete:
            return False
        last = max(received)
    return all(seq in received for seq in range(window.start.seq, last + 1))


def evaluate(
    success: Criteria,
    failure: Criteria | None,
    time_limit_seconds: int | None,
    recording: Recording,
    attempt_id: str,
    end_reason: str,
) -> Evaluation:
    """Grades an attempt that has ended. `end_reason` says how (TaskAttempt.end_reason)."""
    moments = in_order(recording.batches)
    window = _window(moments, attempt_id)
    if window is None:
        # Without its start, nothing says which events are this attempt's.
        if end_reason == "interrupted":
            return Evaluation("technical_interruption", "interrupted", complete=False)
        return Evaluation("inconclusive", "recording_incomplete", complete=False)
    return _grade(success, failure, time_limit_seconds, recording, moments, window, end_reason)


def evaluate_visit(
    success: Criteria,
    failure: Criteria | None,
    time_limit_seconds: int | None,
    recording: Recording,
) -> Evaluation:
    """Grades a whole visit as if it had been one attempt, from arriving to leaving. For
    trying criteria on a recording made without a task; only attempts have results."""
    moments = in_order(recording.batches)
    if not moments:
        return Evaluation("inconclusive", "recording_incomplete", complete=False)
    landing = next((page for moment in moments if (page := page_of(moment.event))), None)
    # Before the first event of the first batch, which may itself be missing.
    start = Moment(0, -1, moments[0].timestamp, {})
    window = _Window(moments, landing, start, None, None)
    return _grade(success, failure, time_limit_seconds, recording, moments, window, "abandoned")


def _grade(
    success: Criteria,
    failure: Criteria | None,
    time_limit_seconds: int | None,
    recording: Recording,
    moments: list[Moment],
    window: _Window,
    end_reason: str,
) -> Evaluation:
    deadline = (
        window.start.timestamp + time_limit_seconds * 1000
        if time_limit_seconds is not None
        else None
    )

    def in_time(moment: Moment | None) -> bool:
        return moment is not None and (deadline is None or moment.timestamp <= deadline)

    checks: list[Check] = []
    succeeded = in_time(_check("success", success.rule, window, checks))
    failed = failure is not None and in_time(_check("failure", failure.rule, window, checks))
    complete = _nothing_missing(recording, moments, window, deadline)

    if succeeded:
        # Whatever else happened, such as a checkout error that was then corrected.
        return Evaluation("success", "criteria_met", complete, checks)
    if end_reason == "interrupted":
        return Evaluation("technical_interruption", "interrupted", complete, checks)
    if not complete:
        return Evaluation("inconclusive", "recording_incomplete", complete, checks)

    last = window.end or (window.moments[-1] if window.moments else window.start)
    reason: Reason
    if failed:
        reason = "failure_criteria_met"
    elif end_reason == "time_limit" or (deadline is not None and last.timestamp > deadline):
        reason = "time_limit"
    elif end_reason == "gave_up":
        reason = "gave_up"
    elif end_reason == "abandoned":
        reason = "abandoned"
    else:
        reason = "criteria_not_met"
    return Evaluation("failure", reason, complete, checks)
