"""The evaluator on hand-built recordings: each rule type, combinator and outcome."""

from typing import Any

import pytest

from app.criteria import Criteria
from app.evaluator import Evaluation, Recording, evaluate

ATTEMPT = "a" * 36
OTHER = "b" * 36
T0 = 1_793_000_000_000
SITE = "http://shop.test"
ADD = '[data-testid="add-to-cart"]'

Event = dict[str, Any]


def custom(tag: str, at: float, **payload: Any) -> Event:
    return {
        "type": 5,
        "timestamp": T0 + int(at * 1000),
        "data": {"tag": tag, "payload": payload},
    }


def start(at: float = 0, attempt: str = ATTEMPT) -> Event:
    return custom("bl.task.start", at, attemptId=attempt)


def end(at: float, attempt: str = ATTEMPT) -> Event:
    return custom("bl.task.end", at, attemptId=attempt)


def page(at: float, address: str) -> Event:
    return {"type": 4, "timestamp": T0 + int(at * 1000), "data": {"href": f"{SITE}{address}"}}


def click(at: float, selector: str = ADD, kind: str = "click") -> Event:
    return custom("bl.interaction", at, type=kind, selector=selector)


def order(at: float, *products: str, **properties: Any) -> Event:
    return custom(
        "bl.track",
        at,
        name="order_placed",
        properties={"product_ids": list(products), **properties},
    )


def event_rule(*properties: tuple[str, str, Any], name: str = "order_placed") -> dict[str, Any]:
    return {
        "type": "custom_event",
        "name": name,
        "properties": [{"name": n, "match": m, "value": v} for n, m, v in properties],
    }


def url_rule(match: str, value: str, part: str = "path") -> dict[str, Any]:
    return {"type": "url_matches", "part": part, "match": match, "value": value}


LAMP = event_rule(("product_ids", "contains", "p9"))
CLICK_ADD = {"type": "interaction_occurred", "interaction": "click", "selector": ADD}
CART = url_rule("equals", "/cart")


def grade(
    rule: dict[str, Any],
    *batches: list[Event] | None,
    failure: dict[str, Any] | None = None,
    limit: int | None = None,
    reason: str = "done",
    confirmed: bool = False,
) -> Evaluation:
    """Grades a recording given as its batches in order; None is a batch that was lost."""
    return evaluate(
        Criteria.model_validate({"rule": rule}),
        Criteria.model_validate({"rule": failure}) if failure else None,
        limit,
        Recording(
            [(seq, batch) for seq, batch in enumerate(batches) if batch is not None], confirmed
        ),
        ATTEMPT,
        reason,
    )


def met(rule: dict[str, Any], *events: Event) -> bool:
    """Whether the rule is met by these events, between the attempt's marks."""
    result = grade(rule, [page(-1, "/"), start(), *events, end(100)])
    assert result.complete
    return result.outcome == "success"


# Rules


@pytest.mark.parametrize(
    ("rule", "address", "matches"),
    [
        (url_rule("equals", "/cart"), "/cart", True),
        (url_rule("equals", "/cart"), "/cart?from=menu#top", True),
        (url_rule("equals", "/cart"), "/cart/saved", False),
        (url_rule("starts_with", "/order/"), "/order/1001", True),
        (url_rule("starts_with", "/order/"), "/my/order/1001", False),
        (url_rule("contains", "order"), "/my/order/1001", True),
        (url_rule("contains", "q=lamp"), "/products?q=lamp", False),
        (url_rule("contains", "q=lamp", "url"), "/products?q=lamp", True),
        (url_rule("equals", f"{SITE}/cart", "url"), "/cart", True),
    ],
)
def test_url_matches(rule: dict[str, Any], address: str, matches: bool) -> None:
    assert met(rule, page(1, address)) is matches


def test_the_page_already_open_does_not_count_until_it_is_opened_again() -> None:
    """The attempt before this one can have ended on the very page this one looks for."""
    rule = url_rule("starts_with", "/order/")
    # A new snapshot repeats the address of a page that never changed.
    events = [page(-1, "/order/1001"), start(), page(1, "/order/1001")]
    assert grade(rule, [*events, end(9)]).outcome == "failure"
    reopened = [*events, page(2, "/cart"), page(3, "/order/1001"), end(9)]
    assert grade(rule, reopened).outcome == "success"


def test_a_page_clicked_straight_through_counts_as_opened() -> None:
    """It is gone before the recorder notes it, but the click on it says where it was."""
    checkout = custom("bl.interaction", 1, type="click", selector="#go", url=f"{SITE}/cart")
    assert met(CART, checkout, page(1.06, "/checkout"))
    # A click on the page that was already open opens nothing.
    events = [page(-1, "/cart"), start(), checkout, end(9)]
    assert grade(CART, events).outcome == "failure"


def test_interaction_occurred_needs_the_same_action_on_the_same_element() -> None:
    assert met(CLICK_ADD, click(1))
    assert not met(CLICK_ADD, click(1, kind="change"))
    assert not met(CLICK_ADD, click(1, selector='[data-testid="go-to-cart"]'))


@pytest.mark.parametrize(
    ("rule", "event", "matches"),
    [
        (event_rule(), order(1), True),
        (event_rule(name="signed_up"), order(1), False),
        (LAMP, order(1, "p2", "p9"), True),
        (LAMP, order(1, "p2"), False),
        # "p9" is a product, not a piece of "p90".
        (LAMP, order(1, "p90"), False),
        (event_rule(("total", "equals", 55)), order(1, total=55), True),
        (event_rule(("total", "equals", 55)), order(1, total=55.0), True),
        (event_rule(("total", "equals", 55)), order(1, total=54), False),
        (event_rule(("quantity", "equals", 1)), order(1, quantity=True), False),
        (event_rule(("quantity", "equals", True)), order(1, quantity=True), True),
        (event_rule(("plan", "equals", "pro")), order(1), False),
        # contains is about lists only.
        (event_rule(("plan", "contains", "pr")), order(1, plan="pro"), False),
    ],
)
def test_custom_event(rule: dict[str, Any], event: Event, matches: bool) -> None:
    assert met(rule, event) is matches


def test_properties_must_match_in_one_event() -> None:
    both = event_rule(("product_ids", "contains", "p2"), ("product_ids", "contains", "p9"))
    assert met(both, order(1, "p2", "p9"))
    assert not met(both, order(1, "p2"), order(2, "p9"))


def test_all_and_any() -> None:
    everything = {"type": "all", "rules": [CART, LAMP]}
    either = {"type": "any", "rules": [CART, LAMP]}
    assert met(everything, order(1, "p9"), page(2, "/cart"))
    assert not met(everything, page(2, "/cart"))
    assert met(either, page(2, "/cart"))
    assert met(either, order(1, "p9"))
    assert not met(either, click(1))


def test_all_is_met_when_its_last_rule_is() -> None:
    """The cart opened in time, the order did not: too late as a whole."""
    everything = {"type": "all", "rules": [CART, LAMP]}
    events = [start(), page(1, "/cart"), order(70, "p9"), end(71)]
    assert grade(everything, events, limit=60).reason == "time_limit"
    either = {"type": "any", "rules": [CART, LAMP]}
    assert grade(either, events, limit=60).outcome == "success"


def test_every_rule_is_listed_with_its_evidence() -> None:
    nested = {"type": "all", "rules": [CART, {"type": "any", "rules": [LAMP, CLICK_ADD]}]}
    result = grade(nested, [start(), click(1)], [click(2), end(3)], failure=event_rule())
    assert [(check.criteria, check.path, check.description) for check in result.checks] == [
        ("success", "0", "Opened a page whose path is /cart"),
        ("success", "1.0", "The site reported order_placed where product_ids contains p9"),
        ("success", "1.1", f"Clicked {ADD}"),
        ("failure", "", "The site reported order_placed"),
    ]
    found = [check.evidence for check in result.checks]
    assert found[0] is None and found[1] is None and found[3] is None
    # The first time it happened, and where that is stored.
    assert found[2] is not None
    assert (found[2].seq, found[2].index, found[2].timestamp) == (0, 1, T0 + 1000)


# The attempt's part of the recording


def test_only_what_happened_during_the_attempt_counts() -> None:
    before, after = [order(-5, "p9"), start()], [end(5), order(6, "p9")]
    assert grade(LAMP, [*before, click(1), *after]).outcome == "failure"


def test_attempts_in_one_session_are_graded_apart() -> None:
    batches = [
        [start(0, OTHER), order(1, "p9"), end(2, OTHER)],
        [start(3), click(4), end(5)],
    ]
    assert grade(LAMP, *batches).outcome == "failure"
    swapped = [[start(0), order(1, "p9"), end(2)], [start(3, OTHER), end(5, OTHER)]]
    assert grade(LAMP, *swapped).outcome == "success"


def test_the_next_attempt_closes_one_that_never_said_it_ended() -> None:
    events = [start(), click(1), start(5, OTHER), order(6, "p9")]
    result = grade(LAMP, events, reason="abandoned")
    assert (result.outcome, result.reason) == ("failure", "abandoned")


def test_batches_are_read_in_order_however_they_arrived() -> None:
    batches = [(1, [order(1, "p9"), end(2)]), (0, [start()])]
    criteria = Criteria.model_validate({"rule": LAMP})
    result = evaluate(criteria, None, None, Recording(batches, False), ATTEMPT, "done")
    assert result.outcome == "success"


# Outcomes


@pytest.mark.parametrize(
    ("reason", "expected"),
    [
        ("done", ("failure", "criteria_not_met")),
        ("gave_up", ("failure", "gave_up")),
        ("time_limit", ("failure", "time_limit")),
        ("abandoned", ("failure", "abandoned")),
        ("interrupted", ("technical_interruption", "interrupted")),
    ],
)
def test_a_complete_recording_without_success(reason: str, expected: tuple[str, str]) -> None:
    # An abandoned or interrupted attempt has no end mark; the rest of the recording counts.
    marks = [] if reason in ("abandoned", "interrupted") else [end(9)]
    result = grade(LAMP, [start(), click(1), *marks], reason=reason, confirmed=True)
    assert (result.outcome, result.reason) == expected


@pytest.mark.parametrize("reason", ["done", "gave_up", "time_limit", "abandoned", "interrupted"])
def test_success_wins_however_the_attempt_ended(reason: str) -> None:
    result = grade(LAMP, [start(), order(1, "p9"), end(9)], reason=reason)
    assert (result.outcome, result.reason) == ("success", "criteria_met")


def test_a_corrected_mistake_is_a_success_and_an_uncorrected_one_names_the_failure() -> None:
    wrong = event_rule(("product_ids", "contains", "p2"))
    corrected = [start(), order(1, "p2"), order(5, "p9"), end(9)]
    assert grade(LAMP, corrected, failure=wrong).outcome == "success"
    result = grade(LAMP, [start(), order(1, "p2"), end(9)], failure=wrong)
    assert (result.outcome, result.reason) == ("failure", "failure_criteria_met")


@pytest.mark.parametrize(("at", "outcome"), [(60, "success"), (60.001, "failure")])
def test_success_must_come_within_the_time_limit(at: float, outcome: str) -> None:
    result = grade(LAMP, [start(), order(at, "p9"), end(90)], limit=60)
    assert result.outcome == outcome
    assert grade(LAMP, [start(), order(at, "p9"), end(90)]).outcome == "success"


def test_giving_up_after_the_time_limit_is_a_time_limit() -> None:
    events = [start(), click(1), end(61)]
    assert grade(LAMP, events, limit=60, reason="gave_up").reason == "time_limit"
    assert grade(LAMP, events, limit=62, reason="gave_up").reason == "gave_up"


# Missing parts


def test_a_gap_inside_the_attempt_is_inconclusive_unless_success_is_visible() -> None:
    for reason in ("done", "gave_up", "time_limit"):
        result = grade(LAMP, [start()], None, [end(9)], reason=reason)
        assert (result.outcome, result.reason) == ("inconclusive", "recording_incomplete")
        assert not result.complete
    seen = grade(LAMP, [start(), order(1, "p9")], None, [end(9)])
    assert (seen.outcome, seen.complete) == ("success", False)


def test_a_failure_rule_does_not_settle_an_incomplete_recording() -> None:
    """The mistake is there, but the missing part could hold its correction."""
    wrong = event_rule(("product_ids", "contains", "p2"))
    batches = ([start(), order(1, "p2")], None, [end(9)])
    assert grade(LAMP, *batches, failure=wrong).outcome == "inconclusive"


def test_gaps_outside_the_attempt_do_not_matter() -> None:
    batches = [[page(-9, "/")], None, [start(), click(1), end(5)], None, [click(20)]]
    result = grade(LAMP, *batches)
    assert (result.outcome, result.complete) == ("failure", True)


def test_a_gap_after_the_time_limit_does_not_matter() -> None:
    batches = ([start(), click(1)], [click(61)], None, [end(90)])
    result = grade(LAMP, *batches, limit=60)
    assert (result.outcome, result.reason) == ("failure", "time_limit")
    assert grade(LAMP, *batches, limit=80).outcome == "inconclusive"


def test_leaving_is_a_failure_only_when_the_recording_is_confirmed_complete() -> None:
    events = [start(), click(1)]
    left = grade(LAMP, events, reason="abandoned", confirmed=True)
    assert (left.outcome, left.reason) == ("failure", "abandoned")
    assert grade(LAMP, events, reason="abandoned").outcome == "inconclusive"


def test_without_its_start_an_attempt_cannot_be_graded() -> None:
    result = grade(LAMP, None, [order(1, "p9"), end(2)], confirmed=True)
    assert (result.outcome, result.checks) == ("inconclusive", [])
    crashed = grade(LAMP, None, [order(1, "p9")], reason="interrupted")
    assert crashed.outcome == "technical_interruption"


def test_malformed_events_are_passed_over() -> None:
    odd: list[Event] = [
        {},
        {"type": 5, "timestamp": T0, "data": None},
        {"type": 5, "timestamp": "soon", "data": {"tag": "bl.track", "payload": "x"}},
        {"type": 5, "timestamp": T0, "data": {"tag": "bl.track", "payload": {}}},
        custom("bl.track", 1, name="order_placed", properties=["p9"]),
        {"type": 4, "timestamp": T0, "data": {"href": 7}},
        {"type": 4, "timestamp": T0, "data": {"href": "http://[broken"}},
    ]
    rule = {"type": "any", "rules": [LAMP, CART, CLICK_ADD]}
    assert grade(rule, [start(), *odd, end(9)]).outcome == "failure"
