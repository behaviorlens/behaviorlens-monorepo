# Golden set

Visits to the demo shop with known results. `backend/tests/test_golden.py` sends every one
through ingest, the grading job and the API, and fails if any attempt is graded differently
from its label. CI keeps the confusion matrix as `evaluator-golden-set` and shows it on the
run's summary page.

| Path | What it is |
| --- | --- |
| `tasks.json` | The tasks the visits attempt, with their criteria |
| `recordings/` | One scripted visit per file: the batches as the ingest API receives them |
| `labels.json` | What each attempt must be graded, and why, in the order the attempts ran |

A label can also name one batch that never arrives (`lost`) or that arrives after the visit
closed (`late`): `start` and `after-start` (the attempt's first batch and the next one),
`order` (the one with the shop's `order_placed` event) or `last`.

The visitors are scripts with made-up details, and typed text is masked. Never add a
recording of a real person.

## Adding a case

1. Add the visit to `scripts/record-golden.mjs`, and its task to `tasks.json` if it is new.
2. With the demo shop running: `npm run record:golden -- <part of its name>`.
3. Write the label by hand from what the visitor did, not from what the evaluator says.
4. Run `pytest tests/test_golden.py` in `backend`.

When a label and the evaluator disagree, decide which one is wrong before changing either.
