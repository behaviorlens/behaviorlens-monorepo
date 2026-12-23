# BehaviorLens

A web-based UX research and behavioral analytics platform: session replay,
click and scroll maps, evidence-based task evaluation, AI persona testing and
UX recommendations. CS491/CS492 senior design project.

## Repository layout

| Path | What it is |
| --- | --- |
| `frontend` | Dashboard (React 18, Vite, Mantine via `src/ui`) |
| `backend` | API and background worker (Python 3.12, FastAPI, SQLAlchemy, Alembic, Celery) |
| `recorder` | The recorder: rrweb capture with a snippet loader (humans) and an init-script loader (agents) |
| `examples/demo-site` | Demo shop with switchable usability defects, recorded through the snippet; a test site, not part of the product |
| `examples/experiment-1-persona-openness` | Experiment 1: validated high vs low Big Five Openness personas on WebArena-Verified Reddit (Python, BrowserGym), recorded into BehaviorLens |
| `examples/experiment-2-persona-curiosity` | Experiment 2: validated high vs low curiosity personas in an LLM shopping agent (Node, Playwright), with its own headphone shop, recorded into BehaviorLens |
| `examples/agent-spike` | Experiment 1's agent loop on the demo shop, in BrowserGym's open-ended environment; findings in [docs/agent-spike-report.md](docs/agent-spike-report.md) |
| `scripts` | Seeding sessions, recording the golden set, load testing, API client generation, forbidden-content scan |
| `fixtures/golden` | Recorded shop visits with known results, which the task evaluator must match |
| `fixtures/signals` | Short recordings in which the server and the dashboard must find the same signals |
| `tests/e2e` | End-to-end tests against the running stack |
| `infra` | Shared Docker images |

## Tech stack

| Area | Technologies |
| --- | --- |
| Frontend (dashboard) | React 18, Vite, Mantine 8 (through `src/ui`), styled-components, lucide-react icons, Highcharts, rrweb-player, React Router |
| Backend (API and worker) | Python 3.12, FastAPI, Pydantic v2, SQLAlchemy 2, Alembic, Celery, boto3 |
| Recorder | rrweb, bundled with Vite into a snippet (`bl.js`) and a Playwright init script (`bl-agent.js`) |
| Demo shop | React 18, Vite, React Router |
| Data | PostgreSQL 16 (metadata), Redis 7 (task queue and rate limits), SeaweedFS (S3-compatible store for recordings and profile pictures) |
| Testing | Vitest, Testing Library, pytest, Playwright (end-to-end, agent runs and seeding) |
| Tooling | npm workspaces, ESLint, Ruff, Pyright, openapi-typescript (API schema declarations) |
| Infrastructure | Docker Compose for local development, GitHub Actions for CI |

## How to run

Requirements: Docker Desktop (with WSL 2 on Windows), Node.js 20+, Python 3.12.

```bash
docker compose up --build
```

The demo shop is a test site for the experiments, e2e tests and seeding, so it is
opt-in. Add it with the `demo` profile:

```bash
docker compose --profile demo up --build
```

| Service | URL |
| --- | --- |
| Dashboard | http://localhost:5173/app |
| API (docs at `/docs`) | http://localhost:8000/health |
| Demo shop (demo profile only; every visit is recorded) | http://localhost:5174 |
| S3-compatible store (SeaweedFS) | http://localhost:8333 |

The dashboard asks you to sign in. The local stack seeds a demo reviewer who owns
the demo projects: username `demo-reviewer`, password `behaviorlens-demo` (override
with `BL_DEMO_USERNAME` and `BL_DEMO_PASSWORD`). That account is created in
development only. Anyone can also create an account from the sign-in page, then
create a project or join one through an invitation link (Members page).

A project has one **owner**, whoever created it, plus **admins** and **members**. The
owner changes settings and roles, removes anyone, and is the only one who can delete
the project (Project Settings); the owner cannot leave. Admins invite members and remove
members. Admins and members can leave, from Project Settings or the Members list.

To try memberships and roles, development also seeds these accounts, with the same
password, and a **Partner Site** project:

| Username | Demo Shop | Partner Site | Other demo projects |
| --- | --- | --- | --- |
| `demo-reviewer` | owner | admin | owner |
| `demo-owner` (Alex Kim) | admin | owner | none |
| `demo-member` (Sam Lee) | member | member | none |
| `demo-viewer` (Riley Park) | member | none | none |
| `demo-outsider` (Jordan Diaz) | none | none | none |

Every API start puts these memberships and roles back, so removing or promoting a
seeded account lasts until the next restart. Each of these accounts also gets a profile
photo, uploaded to the object store on every start (Unsplash portraits; credits in
`backend/app/seed_avatars/CREDITS.md`).

With the demo profile running, browse the demo shop: the visit appears in the dashboard
as active within a few seconds, and is closed and processed after 10 minutes
without activity (or at once if the site calls `BehaviorLens.stop()`). To fill
Demo Shop with scripted browsing and study visits:

```bash
npm install
npx playwright install chromium
npm run seed:demo
```

Allow several minutes with the demo profile running. The seed checks the shop's recorder
key against Demo Shop before recording. It adds visits on every run, reuses matching task
titles and open studies, and leaves prior data in place. The visits are scripted examples,
including those recorded through the human visitor snippet.

- `npm run seed:sessions` records 12 desktop visits, 5 emulated phone visits, and 6 agent
  runs. Use `npm run seed:sessions -- --mobile-only` for the phone visits alone.
- `npm run seed:showcase` sets up 9 tasks and 5 studies, records 28 attempts, and checks
  the worker's grades. It also adds timed notes, a reply, bookmarks and reviews. To run
  just one study's visits, append `-- --study=lamp`, `baseline`, `cart`, `outdoor` or `gifts`.
- In Sessions, search for Casey Morgan for a purchase after search and form errors,
  Grace Kim for repeated clicks on the cart total, and Leah Ortiz for the same purchase
  with the standard checkout. The script prints the links to each attempt.

## Tasks and studies

A task says what someone should do on the site and what counts as a success. A study gives
tasks to people through a link. Each attempt is recorded and graded from its recording.

1. On **Tasks**, choose **New task**. Write the instructions and the success rules, or use
   **Choose from a session** to take a rule from a visit you already have. **Try the rules**
   shows what they would say about a visit, without saving anything.
2. On **Studies**, choose **New study**. Write the consent text, add the tasks, open the study
   and send its participant link. People need no account. An open study can no longer be
   changed, and a closed one cannot be opened again.
3. The study's page lists every attempt with its outcome. **Open session** shows the replay
   with the **Task evaluation** tab: the outcome, which rules were met and when, and signs of
   trouble such as rage clicks.

The session list shows each outcome too, and filters by task and outcome. Changing a task's
rules grades its earlier attempts again, usually within a minute; earlier results are kept.

## Recording your own site

### Visitors

Add this tag to every page, inside the `<head>`:

```html
<script async src="http://localhost:8000/recorder/bl.js"
  data-project-key="pk_demo_shop_local"
  data-api="http://localhost:8000"></script>
```

Every visit is recorded from the moment the script loads.

Optional calls: `BehaviorLens.identify(name)` names the visitor,
`BehaviorLens.setTask(id)` links the visit to a study task,
`BehaviorLens.setVariant(code)` names the version of the site, and
`BehaviorLens.stop()` ends the session. Text typed into fields is always
masked; add the class `bl-block` to anything that must not be recorded at all.

### AI agent runs

The agent chooses browser actions using its model; the recorder captures those
actions for replay. Both human and agent recordings use the same event format.
Agent events pass through the runner process to the ingest API.

For the runnable Python persona experiment, follow the
[Experiment 1 setup and run guide](examples/experiment-1-persona-openness/README.md).
The examples below show recorder integration; they do not implement an LLM agent.

#### Node.js / Playwright integration

In this repository, install workspace dependencies with `npm ci` and build the
recorder with `npm run build --workspace recorder` (Compose also builds it).
With the API running and an existing Playwright browser context, attach before
opening the pages you want recorded:

```js
import { attachRecorder } from '@behaviorlens/recorder/node';

const recording = await attachRecorder(context, {
  apiUrl: 'http://localhost:8000',
  projectKey: 'pk_agent_experiments_local',
  runId: 'run-001',      // optional: links the session to a persona run
  taskId: 'checkout'     // optional
});
const page = await context.newPage();
// ... drive the page ...
await recording.stop(page); // flushes, ends the session, waits for uploads
```

#### Python / Experiment 1 integration

Experiment 1 uses [run_experiment.py](examples/experiment-1-persona-openness/run_experiment.py) and the
Python adapter [behaviorlens_recorder.py](examples/experiment-1-persona-openness/behaviorlens_recorder.py):

```python
from behaviorlens_recorder import BehaviorLensRecorder

recorder = BehaviorLensRecorder(
    run_id='task66-neutral-1', label='Neutral', task_id='66',
)
if recorder.attach(env.unwrapped.context):
    env.unwrapped.page.reload()
    # run_experiment.py refreshes its observation before choosing the next action.
# ... run the agent loop ...
recorder.stop(env.unwrapped.page)  # run_experiment.py calls this in finally
```

Here `env` is the BrowserGym environment created by `run_experiment.py`. BrowserGym has
already opened its start page, so the agent reloads it after attaching. The
adapter fetches `/recorder/bl-agent.js`, installs it as a Playwright init script,
and uploads batches through Python. Recording uses the project's ingest key;
viewing it in the dashboard requires signing in as a member of that project.
The experiment guide covers model settings, run options, results, and recording
failures.

### Project settings

The local stack seeds Demo Shop, Agent Experiments, and Load Test
(`backend/app/seed.py`), plus Partner Site in development (see the accounts above).
Demo Shop is used by the shop snippet:

| Setting | Value |
| --- | --- |
| Project | Demo Shop (`demo-shop`) |
| Ingest key | `pk_demo_shop_local` |
| Allowed origins | `http://localhost:5174`, `http://127.0.0.1:5174` |
| Retention | 90 days |

Agent examples use **Agent Experiments** (`agent-experiments`) with the public
ingest key `pk_agent_experiments_local`. This keeps experiment recordings separate
from shop visits. In development the demo reviewer owns these three projects and is an
admin of Partner Site, which `demo-owner` owns.
The experiments project's initial site URL is `http://localhost:9999` for the
Reddit benchmark; the agent bridge can record runs on other sites too. Use run
and task ids and persona labels to distinguish experiments within the project.

The ingest key is public by design; recordings are accepted only from the
allowed origins, so to record another site, add its origin on the project's
Settings page (`/app/p/demo-shop/settings`), which also shows the snippet.
`GET /api/v1/projects/demo-shop` returns the same to signed-in members.

Members of a project share notes on sessions, mention each other with `@username`,
and put sessions through review; [docs/api-contract.md](docs/api-contract.md)
describes that API.

Everything under `/api/v1` except health, sign-in and profile pictures needs a
signed-in member of the project in the URL; recording (`/ingest/v1`) only needs the
ingest key. Profile pictures (`/api/v1/avatars/{user_id}`) are public to anyone with
the link, like a profile picture on most sites. The
scripts and end-to-end tests sign in as the demo reviewer, or as `BL_USERNAME` /
`BL_PASSWORD` when those are set.
