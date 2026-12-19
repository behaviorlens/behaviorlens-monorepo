"""The evaluator's golden set: recorded visits to the demo shop, graded end to end.

Every recording goes through ingest, the grading job and the API, and each of its
attempts must come out exactly as a person labelled it. fixtures/golden/README.md says
what is in the set and how to add to it. The run writes a confusion matrix to
test-results/golden.md, which CI keeps.
"""

import gzip
import json
from collections import Counter
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest

from app.collab import new_id
from app.models import Project, Task, TaskAttempt, TaskVersion
from app.session_lifecycle import close_idle_sessions
from app.tasks import evaluate_attempts
from tests.conftest import PROJECT_KEY, Harness
from tests.test_studies import BASE

GOLDEN = Path(__file__).parents[2] / "fixtures" / "golden"
REPORT = Path(__file__).parents[1] / "test-results" / "golden.md"
OUTCOMES = ("success", "failure", "inconclusive", "technical_interruption")

Case = dict[str, Any]
Batch = dict[str, Any]

TASKS: dict[str, Any] = json.loads((GOLDEN / "tasks.json").read_text("utf-8"))
CASES: list[Case] = json.loads((GOLDEN / "labels.json").read_text("utf-8"))


def _name(case: Case) -> str:
    changes = [f"{how}-{case[how]}" for how in ("lost", "late") if how in case]
    return "-".join([case["recording"], *changes])


@pytest.fixture(scope="module")
def results() -> Iterator[list[tuple[str, str, str]]]:
    """(case, expected, graded) of every attempt, written out as a report at the end."""
    found: list[tuple[str, str, str]] = []
    yield found
    counts = Counter(
        (expected.split(":")[0], graded.split(":")[0]) for _, expected, graded in found
    )
    wrong = [row for row in found if row[1] != row[2]]
    lines = [
        "## Evaluator golden set",
        "",
        f"{len(found)} attempts, {len(found) - len(wrong)} graded as labelled.",
        "",
        "| Labelled \\ Graded | " + " | ".join(OUTCOMES) + " |",
        "| --- |" + " ---: |" * len(OUTCOMES),
    ]
    for expected in OUTCOMES:
        row = [str(counts[expected, graded]) for graded in OUTCOMES]
        lines.append(f"| {expected} | " + " | ".join(row) + " |")
    if wrong:
        lines += ["", "| Case | Labelled | Graded |", "| --- | --- | --- |"]
        lines += [f"| {name} | {expected} | {graded} |" for name, expected, graded in wrong]
    REPORT.parent.mkdir(exist_ok=True)
    REPORT.write_text("\n".join(lines) + "\n", "utf-8")


def _payloads(batch: Batch, tag: str) -> list[dict[str, Any]]:
    return [
        event["data"]["payload"]
        for event in batch["events"]
        if event["type"] == 5 and event["data"].get("tag") == tag
    ]


def _pick(batches: list[Batch], which: str) -> Batch:
    """The batch a label means. Batch numbers change when a visit is recorded again."""

    def first(tag: str) -> int:
        return next(index for index, batch in enumerate(batches) if _payloads(batch, tag))

    index = {
        "start": lambda: first("bl.task.start"),
        "after-start": lambda: first("bl.task.start") + 1,
        "order": lambda: first("bl.track"),
        "last": lambda: len(batches) - 1,
    }[which]()
    return batches[index]


def _add_tasks(harness: Harness, recording: dict[str, Any], human: bool) -> None:
    """The tasks under the ids in the recordings, and the attempts of people, which exist
    before their recording does."""
    now = datetime.now(UTC)
    with harness.make_session() as db:
        project = db.query(Project).filter_by(slug="shop").one()
        versions = {}
        for task in TASKS.values():
            versions[task["id"]] = new_id()
            db.add(
                Task(
                    id=task["id"],
                    project_id=project.id,
                    title=task["title"],
                    current_version=1,
                    created_at=now,
                    updated_at=now,
                )
            )
            db.flush()
            db.add(
                TaskVersion(
                    id=versions[task["id"]],
                    project_id=project.id,
                    task_id=task["id"],
                    version=1,
                    instructions=task["title"],
                    start_url="http://shop.test/",
                    success_criteria=task["success_criteria"],
                    failure_criteria=task["failure_criteria"],
                    time_limit_seconds=task["time_limit_seconds"],
                    created_at=now,
                )
            )
            db.flush()
        if human:
            for batch in recording["batches"]:
                for mark in _payloads(batch, "bl.task.start"):
                    db.add(
                        TaskAttempt(
                            id=mark["attemptId"],
                            project_id=project.id,
                            task_version_id=versions[mark["taskId"]],
                            started_at=now,
                        )
                    )
        db.commit()


def _send(harness: Harness, session_id: str, batches: list[Batch]) -> None:
    for batch in batches:
        response = harness.anonymous().post(
            f"/ingest/v1/sessions/{session_id}/events",
            json=batch,
            headers={"X-BL-Project-Key": PROJECT_KEY},
        )
        assert response.status_code == 202, response.text
        _work(harness)


def _work(harness: Harness) -> None:
    """The worker: grades whatever has been queued."""
    while harness.evaluations:
        evaluate_attempts(harness.evaluations.pop(0))


def _close(harness: Harness, recording: dict[str, Any]) -> None:
    if recording["ended"]:
        url = f"/ingest/v1/sessions/{recording['session_id']}/end"
        assert harness.anonymous().post(url, json={"key": PROJECT_KEY}).status_code == 200
        _work(harness)
        return
    # Nobody said goodbye: the idle check closes it, and the job grades what it closed.
    with harness.make_session() as db:
        later = datetime.now(UTC).replace(tzinfo=None) + timedelta(hours=1)
        for session_id in close_idle_sessions(db, 600, later):
            evaluate_attempts(session_id)


@pytest.mark.parametrize("case", CASES, ids=_name)
def test_graded_as_labelled(
    harness: Harness, results: list[tuple[str, str, str]], case: Case
) -> None:
    path = GOLDEN / "recordings" / f"{case['recording']}.json.gz"
    recording = json.loads(gzip.decompress(path.read_bytes()))
    _add_tasks(harness, recording, case["recording"].endswith(".human"))
    batches: list[Batch] = recording["batches"]
    held_back = [_pick(batches, case[how]) for how in ("lost", "late") if how in case]
    _send(harness, recording["session_id"], [item for item in batches if item not in held_back])
    _close(harness, recording)
    if "late" in case:
        _send(harness, recording["session_id"], held_back)
        _close(harness, recording)

    attempts = harness.client.get(f"{BASE}/attempts").json()["items"]
    order = [mark["attemptId"] for batch in batches for mark in _payloads(batch, "bl.task.start")]
    attempts.sort(key=lambda attempt: order.index(attempt["id"]))
    graded = [
        f"{found['outcome']}: {found['reason']}" if found else "not graded"
        for found in (attempt["evaluation"] for attempt in attempts)
    ]
    name = _name(case)
    results.extend((name, *pair) for pair in zip(case["expected"], graded, strict=False))
    assert graded == case["expected"], case["why"]

    # What a result points at is in the recording, at that place and time.
    received = {batch["seq"]: batch for batch in batches}
    for attempt in attempts:
        checks = attempt["evaluation"]["checks"]
        if attempt["evaluation"]["outcome"] == "success":
            assert any(check["met"] for check in checks if check["criteria"] == "success")
        for evidence in (check["evidence"] for check in checks if check["met"]):
            event = received[evidence["chunk_seq"]]["events"][evidence["event_index"]]
            assert event["timestamp"] == evidence["timestamp_ms"]


def test_the_set_covers_what_it_must() -> None:
    recordings = {path.name.removesuffix(".json.gz") for path in GOLDEN.glob("recordings/*")}
    assert recordings == {case["recording"] for case in CASES}
    assert len(recordings) >= 30
    for source in (".human", ".agent"):
        labelled = [
            label.split(":")[0]
            for case in CASES
            if case["recording"].endswith(source)
            for label in case["expected"]
        ]
        # An interruption is about the program that runs an agent.
        wanted = OUTCOMES if source == ".agent" else OUTCOMES[:3]
        assert set(wanted) <= set(labelled)
