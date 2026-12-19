"""Taking part in a study, from its link to a graded attempt."""

from datetime import UTC, datetime, timedelta
from typing import Any
from urllib.parse import parse_qs, urlsplit

import pytest

from app.models import Participant, Project, TaskAttempt
from app.tasks import evaluate_attempts
from tests.conftest import OTHER_PROJECT_KEY, PROJECT_KEY, PROJECT_ORIGIN, Harness
from tests.test_attempts import SESSION, _attempts, _close, _end, _event, _mark, _send, _start
from tests.test_studies import BASE, _create_task, _task_body

CONSENT = "Your visit is recorded."


def _study(harness: Harness, *task_ids: str, status: str = "open") -> dict[str, Any]:
    body = {"name": "Checkout", "consent_text": CONSENT, "task_ids": list(task_ids)}
    study = harness.client.post(f"{BASE}/studies", json=body).json()
    return _set_status(harness, study, status) if status != "draft" else study


def _set_status(harness: Harness, study: dict[str, Any], status: str) -> dict[str, Any]:
    body = {key: study[key] for key in ("name", "consent_text", "task_ids")}
    response = harness.client.put(f"{BASE}/studies/{study['id']}", json={**body, "status": status})
    assert response.status_code == 200, response.text
    return response.json()


class Person:
    """Someone with the link and no account."""

    def __init__(self, harness: Harness, study: dict[str, Any]) -> None:
        self.client = harness.anonymous()
        self.url = f"/api/v1/study-links/{study['link_token']}"
        self.headers: dict[str, str] = {}

    def look(self) -> dict[str, Any]:
        return self.client.get(self.url, headers=self.headers).json()

    def states(self) -> list[str]:
        return [task["state"] for task in self.look()["tasks"]]

    def join(self) -> "Person":
        body = {"consent_version": self.look()["consent_version"]}
        response = self.client.post(f"{self.url}/participants", json=body)
        assert response.status_code == 201, response.text
        self.headers = {"X-BL-Participant": response.json()["participant_token"]}
        return self

    def try_to_start(self, task_id: str):
        return self.client.post(
            f"{self.url}/attempts", json={"task_id": task_id}, headers=self.headers
        )

    def start(self, task_id: str) -> str:
        """Starts a task and returns the code in the address it opens."""
        response = self.try_to_start(task_id)
        assert response.status_code == 201, response.text
        return parse_qs(urlsplit(response.json()["start_url"]).query)["bl_code"][0]

    def tab_closed(self, attempt_id: str, closed_at: int):
        return self.client.post(
            f"{self.url}/attempts/{attempt_id}/tab-closed",
            json={"closed_at_ms": closed_at},
            headers=self.headers,
        )


def _redeem(harness: Harness, code: str, key: str = PROJECT_KEY, origin: str | None = None):
    headers = {"Origin": origin} if origin else {}
    body = {"code": code, "key": key}
    return harness.anonymous().post("/ingest/v1/attempts/redeem", json=body, headers=headers)


def test_a_participant_goes_from_the_link_to_a_graded_attempt(harness: Harness) -> None:
    task = _create_task(harness.client)
    study = _study(harness, task["id"])
    person = Person(harness, study)
    seen = person.look()
    assert (seen["name"], seen["consent_text"], seen["joined"]) == ("Checkout", CONSENT, False)
    assert seen["tasks"] == [
        {
            "id": task["id"],
            "title": task["title"],
            "instructions": task["instructions"],
            "time_limit_seconds": task["time_limit_seconds"],
            "state": "todo",
        }
    ]
    assert person.join().look()["joined"]

    redeemed = _redeem(harness, person.start(task["id"]), origin=PROJECT_ORIGIN).json()
    assert redeemed["task_id"] == task["id"]
    assert redeemed["instructions"] == task["instructions"]
    assert person.states() == ["running"]

    attempt_id = redeemed["attempt_id"]
    order = _mark("bl.track", 2000, name="order_placed", properties={"product_ids": ["p9"]})
    _send(harness, 0, _event(), _start(attempt_id, task["id"], 1000), order, source="human")
    _send(harness, 1, _end(attempt_id, task["id"], 5000), source="human", checkpoint=True)
    evaluate_attempts(SESSION)
    assert person.states() == ["finished"]

    [attempt] = _attempts(harness)
    assert (attempt["study_id"], attempt["session_id"]) == (study["id"], SESSION)
    assert attempt["participant_id"] and attempt["evaluation"]["outcome"] == "success"
    # Nothing the participant gets says who they are or how it went.
    assert attempt["participant_id"] not in str(person.headers)
    assert "success" not in str(person.look())


def _leave_task(harness: Harness, exit_at: int) -> tuple[Person, str]:
    """Someone starts a task; then its page goes away, which is all the recorder knows."""
    task = _create_task(harness.client)
    person = Person(harness, _study(harness, task["id"])).join()
    attempt_id = _redeem(harness, person.start(task["id"])).json()["attempt_id"]
    _send(harness, 0, _event(), _start(attempt_id, task["id"], 1000), source="human")
    _send(harness, 1, source="human", exit_at=exit_at)
    return person, attempt_id


def _outcome(harness: Harness) -> tuple[str, str]:
    evaluate_attempts(SESSION)
    [attempt] = _attempts(harness)
    return attempt["evaluation"]["outcome"], attempt["evaluation"]["reason"]


LEFT = ("failure", "abandoned")
UNKNOWN = ("inconclusive", "recording_incomplete")


@pytest.mark.parametrize(
    ("closed_after_ms", "expected"),
    [
        (None, UNKNOWN),  # Reloaded, or the study page was gone too.
        (400, LEFT),
        (-200, LEFT),
        (3001, UNKNOWN),  # Reloaded, then closed: what happened in between is lost.
        (-60_000, UNKNOWN),
    ],
)
def test_someone_left_only_if_the_study_page_saw_the_tab_close_then(
    harness: Harness, closed_after_ms: int | None, expected: tuple[str, str]
) -> None:
    person, attempt_id = _leave_task(harness, exit_at=1_800_000_000_000)
    if closed_after_ms is not None:
        closed_at = 1_800_000_000_000 + closed_after_ms
        assert person.tab_closed(attempt_id, closed_at).status_code == 204
    # Not over yet: the session is still open.
    assert harness.evaluations == []
    _close(harness)
    assert _outcome(harness) == expected


def test_a_page_after_the_reload_means_nobody_left(harness: Harness) -> None:
    person, attempt_id = _leave_task(harness, exit_at=1_800_000_000_000)
    _send(harness, 2, source="human")
    person.tab_closed(attempt_id, 1_800_000_000_100)
    _close(harness)
    assert _outcome(harness) == UNKNOWN


def test_a_late_report_of_the_closed_tab_grades_again(harness: Harness) -> None:
    person, attempt_id = _leave_task(harness, exit_at=1_800_000_000_000)
    _close(harness)
    assert _outcome(harness) == UNKNOWN
    harness.evaluations.clear()
    assert person.tab_closed(attempt_id, 1_800_000_000_100).status_code == 204
    assert harness.evaluations == [SESSION]
    assert _outcome(harness) == LEFT


def test_only_its_participant_reports_an_attempts_tab(harness: Harness) -> None:
    person, attempt_id = _leave_task(harness, exit_at=1000)
    study = harness.client.get(f"{BASE}/studies").json()["items"][0]
    other = Person(harness, study)
    assert other.tab_closed(attempt_id, 1000).status_code == 403
    assert other.join().tab_closed(attempt_id, 1000).status_code == 404
    assert person.tab_closed("f" * 36, 1000).status_code == 404
    assert person.tab_closed(attempt_id, -1).status_code == 422
    # A study that has closed still hears how its last tasks ended.
    _set_status(harness, study, "closed")
    assert person.tab_closed(attempt_id, 1000).status_code == 204


def test_a_code_works_once_for_its_project_and_site_and_not_for_long(harness: Harness) -> None:
    task = _create_task(harness.client)
    person = Person(harness, _study(harness, task["id"])).join()
    code = person.start(task["id"])
    assert _redeem(harness, code, key=OTHER_PROJECT_KEY).json()["errorCode"] == "CODE_INVALID"
    assert _redeem(harness, code, key="pk_none").status_code == 401
    assert _redeem(harness, code, origin="http://elsewhere.test").status_code == 403
    assert _redeem(harness, "made-up").status_code == 404
    # None of those used it up.
    assert _redeem(harness, code).status_code == 200
    assert _redeem(harness, code).json()["errorCode"] == "CODE_INVALID"

    late = person.start(task["id"])
    with harness.make_session() as db:
        db.query(TaskAttempt).update({"code_expires_at": datetime.now(UTC) - timedelta(seconds=1)})
        db.commit()
    assert _redeem(harness, late).status_code == 404


def test_codes_and_participant_tokens_are_not_stored(harness: Harness) -> None:
    task = _create_task(harness.client)
    person = Person(harness, _study(harness, task["id"])).join()
    code = person.start(task["id"])
    with harness.make_session() as db:
        stored = [db.query(TaskAttempt).one().code_hash, db.query(Participant).one().token_hash]
    assert code not in stored and person.headers["X-BL-Participant"] not in stored


@pytest.mark.parametrize(
    ("start_url", "expected"),
    [
        ("http://shop.test", "http://shop.test?bl_code="),
        ("http://shop.test/a?defect=x&q=a%20b", "http://shop.test/a?defect=x&q=a%20b&bl_code="),
        ("http://shop.test/?q=1#/cart", "http://shop.test/?q=1&bl_code="),
    ],
)
def test_the_code_joins_the_address_without_changing_it(
    harness: Harness, start_url: str, expected: str
) -> None:
    task = harness.client.post(f"{BASE}/tasks", json=_task_body(start_url=start_url)).json()
    person = Person(harness, _study(harness, task["id"])).join()
    url = person.try_to_start(task["id"]).json()["start_url"]
    assert url.startswith(expected)
    assert url.endswith("#/cart") == start_url.endswith("#/cart")


def test_links_of_drafts_and_unknown_links_say_nothing(harness: Harness) -> None:
    task = _create_task(harness.client)
    draft = _study(harness, task["id"], status="draft")
    for token in (draft["link_token"], "made-up"):
        response = harness.anonymous().get(f"/api/v1/study-links/{token}")
        assert (response.status_code, response.json()["errorCode"]) == (404, "STUDY_LINK_INVALID")


def test_a_closed_study_takes_nobody_new_and_starts_nothing(harness: Harness) -> None:
    task = _create_task(harness.client)
    study = _study(harness, task["id"])
    joined, late = Person(harness, study).join(), Person(harness, study)
    version = late.look()["consent_version"]
    code = joined.start(task["id"])
    _set_status(harness, study, "closed")
    assert late.look()["errorCode"] == "STUDY_CLOSED"
    joining = late.client.post(f"{late.url}/participants", json={"consent_version": version})
    assert joining.json()["errorCode"] == "STUDY_CLOSED"
    assert joined.try_to_start(task["id"]).json()["errorCode"] == "STUDY_CLOSED"
    # A task already opened can still be done.
    assert joined.states() == ["running"]
    assert _redeem(harness, code).status_code == 200


def test_people_agree_to_the_text_they_read(harness: Harness) -> None:
    task = _create_task(harness.client)
    study = _study(harness, task["id"])
    person = Person(harness, study)
    version = person.look()["consent_version"]
    _set_status(harness, {**study, "consent_text": "Your visit is recorded and sold."}, "open")
    response = person.client.post(f"{person.url}/participants", json={"consent_version": version})
    assert (response.status_code, response.json()["errorCode"]) == (409, "CONSENT_CHANGED")


def test_starting_needs_consent_to_this_study(harness: Harness) -> None:
    task, other_task = _create_task(harness.client), _create_task(harness.client)
    study, other_study = _study(harness, task["id"]), _study(harness, other_task["id"])
    stranger = Person(harness, study)
    assert stranger.try_to_start(task["id"]).json()["errorCode"] == "NOT_A_PARTICIPANT"
    stranger.headers = Person(harness, other_study).join().headers
    assert stranger.try_to_start(task["id"]).json()["errorCode"] == "NOT_A_PARTICIPANT"
    assert not stranger.look()["joined"]
    assert stranger.join().try_to_start(other_task["id"]).json()["errorCode"] == "TASK_NOT_FOUND"


def test_a_task_can_be_started_again_until_it_is_finished(harness: Harness) -> None:
    task = _create_task(harness.client)
    person = Person(harness, _study(harness, task["id"])).join()
    # The first never reached the site, so the second takes its place.
    unused = person.start(task["id"])
    attempt_id = _redeem(harness, person.start(task["id"])).json()["attempt_id"]
    assert _redeem(harness, unused).status_code == 404
    assert len(_attempts(harness)) == 1

    # Leaving ends that attempt, not the chance to do the task.
    _send(harness, 0, _start(attempt_id, task["id"]), source="human")
    _close(harness)
    assert person.states() == ["todo"]
    again = _redeem(harness, person.start(task["id"])).json()["attempt_id"]
    assert len(_attempts(harness)) == 2

    marks = (_start(again, task["id"]), _end(again, task["id"], 5000, "gave_up"))
    _send(harness, 0, *marks, source="human", session_id="f" * 36)
    assert person.states() == ["finished"]
    response = person.try_to_start(task["id"])
    assert (response.status_code, response.json()["errorCode"]) == (409, "TASK_FINISHED")


def test_participants_do_not_see_each_others_progress(harness: Harness) -> None:
    task = _create_task(harness.client)
    study = _study(harness, task["id"])
    first, second = Person(harness, study).join(), Person(harness, study).join()
    first.start(task["id"])
    assert (first.states(), second.states()) == (["running"], ["todo"])
    listed = harness.client.get(f"{BASE}/studies/{study['id']}").json()
    assert listed["participant_count"] == 2


def _edit(harness: Harness, task: dict[str, Any], **changes: Any) -> None:
    body = _task_body(**changes)
    response = harness.client.put(f"{BASE}/tasks/{task['id']}", json=body)
    assert response.status_code == 200, response.text


def _study_now(harness: Harness, study: dict[str, Any]) -> dict[str, Any]:
    return harness.client.get(f"{BASE}/studies/{study['id']}").json()


def test_editing_a_task_does_not_change_a_study_people_take_part_in(harness: Harness) -> None:
    task = _create_task(harness.client)
    study = _study(harness, task["id"])
    _edit(harness, task, instructions="Order the second lamp.")
    # Nobody has taken part, so the study follows the task.
    person = Person(harness, study)
    assert person.look()["tasks"][0]["instructions"] == "Order the second lamp."
    assert _study_now(harness, study)["task_versions"] == [None]

    person.join()
    _edit(
        harness,
        task,
        title="Renamed",
        instructions="Transfer money.",
        start_url="http://elsewhere.test/",
        time_limit_seconds=10,
    )
    later = Person(harness, study).join()
    for someone in (person, later):
        [step] = someone.look()["tasks"]
        assert (step["title"], step["instructions"]) == (task["title"], "Order the second lamp.")
        assert step["time_limit_seconds"] == task["time_limit_seconds"]
    started = person.try_to_start(task["id"]).json()["start_url"]
    assert started.startswith(task["start_url"].split("?")[0])
    code = parse_qs(urlsplit(started).query)["bl_code"][0]
    redeemed = _redeem(harness, code).json()
    assert (redeemed["title"], redeemed["instructions"]) == (
        task["title"],
        "Order the second lamp.",
    )
    assert _study_now(harness, study)["task_versions"] == [2]
    assert _attempts(harness)[0]["task_version"] == 2
    # Closing and opening again checks and keeps what participants get.
    _set_status(harness, study, "closed")
    assert _set_status(harness, study, "open")["task_versions"] == [2]


def test_nobody_is_sent_to_a_site_the_project_does_not_allow(harness: Harness) -> None:
    task = _create_task(harness.client)
    study = _study(harness, task["id"])
    _edit(harness, task, start_url="http://elsewhere.test/")
    person = Person(harness, study)
    body = {"consent_version": person.look()["consent_version"]}
    refused = person.client.post(f"{person.url}/participants", json=body)
    assert (refused.status_code, refused.json()["errorCode"]) == (409, "STUDY_UNAVAILABLE")
    assert _study_now(harness, study)["participant_count"] == 0

    _edit(harness, task)
    person.join()
    with harness.make_session() as db:
        db.query(Project).update({"allowed_origins": ["http://moved.test"]})
        db.commit()
    assert person.try_to_start(task["id"]).json()["errorCode"] == "STUDY_UNAVAILABLE"
    assert person.states() == ["todo"]


def test_the_site_can_name_its_version_after_the_task_began(harness: Harness) -> None:
    task = _create_task(harness.client)
    person = Person(harness, _study(harness, task["id"])).join()
    attempt_id = _redeem(harness, person.start(task["id"])).json()["attempt_id"]
    named = _mark(
        "bl.task.variant", 1500, attemptId=attempt_id, taskId=task["id"], variant="silent-search"
    )
    _send(harness, 0, _event(), _start(attempt_id, task["id"], 1000), source="human")
    _send(harness, 1, named, source="human")
    [attempt] = _attempts(harness)
    assert attempt["variant"] == "silent-search"
    assert attempt["end_reason"] is None
