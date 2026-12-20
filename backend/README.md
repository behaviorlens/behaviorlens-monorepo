# BehaviorLens API (`backend`)

FastAPI service and Celery worker. It receives recordings from the recorder,
stores event chunks in S3-compatible storage and session details in Postgres,
closes idle sessions and computes their stats, and serves the session list,
stats and replays to the dashboard.

## Layout

| Path | What it is |
| --- | --- |
| `app/main.py` | FastAPI application, CORS for ingest, recorder bundle route |
| `app/ingest.py` | `POST /ingest/v1/sessions/{id}/events` and `/end`, and `/ingest/v1/attempts/redeem` for participants' codes |
| `app/sessions_api.py` | `/api/v1/projects/{project}/sessions`: list, stats, replay |
| `app/projects_api.py` | `/api/v1/projects`: create, settings, ingest key, members |
| `app/notes_api.py` | Notes on sessions, reply threads, mentions, and each member's Mentions & Notes list |
| `app/reviews_api.py` | Review records, bookmarks and entered sessions |
| `app/saved_filters_api.py` | Each member's Saved Filters |
| `app/studies_api.py` | Tasks with versioned criteria, studies, and task attempts |
| `app/criteria_api.py` | Helps write criteria: the rules a recording offers, and trying criteria on it |
| `app/participants_api.py` | `/api/v1/study-links/{token}`: taking part in a study without an account, and the one-time codes that start a task |
| `app/study_tasks.py` | Which version of each task a study gives its participants |
| `app/attempts.py` | Attempts as recordings report them, and whether a recording is complete |
| `app/evaluator.py` | Grades one attempt from its recording: the rules, and nothing else |
| `app/evaluations.py` | Runs the evaluator on stored recordings and keeps every result |
| `app/signals.py` | Finds signs of trouble in a recording: the rules, and nothing else |
| `app/stored_signals.py` | Runs the detectors on closed sessions and keeps their signals |
| `app/criteria.py` | The format of a task's success and failure criteria |
| `app/collab.py` | Helpers the collaboration routes share (ids, timestamps, session lookup) |
| `app/models.py` | SQLAlchemy models (projects, sessions, collaboration, tasks and studies) |
| `app/storage.py` | Object storage (S3 or in-memory) |
| `app/tasks.py`, `app/worker.py` | Celery jobs: close idle sessions, process sessions, grade attempts, retention |
| `app/auth.py` | Sign-in (`/api/v1/auth`, `/api/v1/me`), invitations, and the project membership and role checks every project route uses |
| `app/avatars.py` | Profile pictures from object storage at `/api/v1/avatars/{user_id}`, the one route with no sign-in |
| `app/seed.py` | Creates Demo Shop, Agent Experiments, and Load Test projects and, in development, the demo accounts (with their photos from `app/seed_avatars`) and Partner Site |
| `alembic/` | Database migrations |
| `tests/` | pytest tests |

## Taking part in a study

1. The study's link, `/study/<link_token>` on the dashboard, shows the consent text.
   Agreeing creates an anonymous participant and answers the token their page keeps.
2. Starting a task creates the attempt and answers the task's address with a one-time code.
3. The recorder on the site takes the code out of the address, exchanges it for the attempt,
   and only then records. The site never gets the study's link or the participant's token.

A study is open as soon as it is created, and its name, consent text and tasks never change
after that. It keeps the version and title each task had (`app/study_tasks.py`), so everyone in
a study is asked the same thing and a later edit of a task does not reach them. Closing it is
final. Joining and starting are refused while a task starts outside the project's allowed
origins, where nothing would be recorded.

Participant tokens and codes are stored hashed. The link token is stored as it is, so members
can copy the link again.

## Grading attempts

An attempt is graded when its end arrives, when a late batch fills a gap, and when its session
closes. A job also looks every minute for attempts with no result for their task's current
version, which covers changed criteria and missed jobs. An attempt always gets a result for
the version it ran under first, then one for the current version if that is another; the
newest result is the attempt's. Each result lists every rule, whether
it was met, and the recorded event that met it.

| Outcome | When |
| --- | --- |
| `success` | The success criteria were met in time, even if another part of the recording is missing or a failure rule matched too |
| `technical_interruption` | The browser, the model or the runner broke down first |
| `inconclusive` | Not met, but a missing part of the recording could hide it |
| `failure` | Not met, and nothing that matters is missing. The reason is `failure_criteria_met`, `time_limit`, `gave_up`, `abandoned` (left without a word) or `criteria_not_met` |

Someone who leaves a task open has failed it, but only once it is certain that they left and
that nothing after it was lost. Closing a tab looks like reloading it to the recorder, so the
study page confirms it: `POST /api/v1/study-links/{token}/attempts/{id}/tab-closed`.

Results stay when retention deletes a recording, but can no longer change. The evaluator is
checked against [recorded visits with known results](../fixtures/golden/README.md).

## Signals

A signal is a moment worth a look, never a verdict: no outcome depends on one. They are found
when a session closes, and every minute for closed sessions that were missed or that an older
version of the detectors looked at. `GET …/sessions/{id}/signals` lists a session's, with the
recorded events each rests on; `GET …/attempts` counts each attempt's by kind.

Each attempt, and the time outside any, is looked at on its own. No signal spans two of them,
and an attempt's inactivity and backtracking count from the moment it began, on the page open
then. The replay's timeline shows rage clicks and inactivity of the whole session, which the
dashboard finds itself.

| Signal | When |
| --- | --- |
| `rage_click` | 3 or more clicks within a second and 30 px. Bursts up to 2 seconds apart are one |
| `dead_click` | Nothing answered a click within a second: no change to the page, scroll, input or new page |
| `inactivity` | More than 10 seconds between two clicks, scrolls or inputs |
| `backtrack` | A return to a page opened earlier in the visit. A reload is not one |
| `quick_exit` | The visit ended within 5 seconds of opening its last page, with nothing done there |

What could have another explanation is not reported: a signal across a missing batch, a click
on a field, label, canvas or link that opens elsewhere, a click followed within 10 seconds by a
page that was slow to load or by the end of the recording. A quick exit needs a recording that
is complete, and is never an agent's, whose visit ends when its program stops. Nor is it one
once the task is over, or when the site reported something, such as an order, on the way to
the last page. A page that changes by itself all the time hides its dead clicks.

## How to run

With Docker, from the repository root: `docker compose up --build`. The API
serves http://localhost:8000 (interactive docs at `/docs`).

Without Docker:

```bash
cd backend
python -m venv .venv                 # Python 3.12
source .venv/Scripts/activate        # macOS/Linux: source .venv/bin/activate
pip install -e ".[dev]"
alembic upgrade head                 # needs Postgres: docker compose up postgres
python -m app.seed
uvicorn app.main:app --reload
```
