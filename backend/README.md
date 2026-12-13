# BehaviorLens API (`backend`)

FastAPI service and Celery worker. It receives recordings from the recorder,
stores event chunks in S3-compatible storage and session details in Postgres,
closes idle sessions and computes their stats, and serves the session list,
stats and replays to the dashboard.

## Layout

| Path | What it is |
| --- | --- |
| `app/main.py` | FastAPI application, CORS for ingest, recorder bundle route |
| `app/ingest.py` | `POST /ingest/v1/sessions/{id}/events` and `/end` |
| `app/sessions_api.py` | `/api/v1/projects/{project}/sessions`: list, stats, replay |
| `app/projects_api.py` | `/api/v1/projects`: create, settings, ingest key, members |
| `app/notes_api.py` | Notes on sessions, reply threads, mentions, and each member's Mentions & Notes list |
| `app/reviews_api.py` | Review records, bookmarks and entered sessions |
| `app/saved_filters_api.py` | Each member's Saved Filters |
| `app/collab.py` | Helpers the collaboration routes share (ids, timestamps, session lookup) |
| `app/models.py` | SQLAlchemy models (projects, sessions, chunks, stats) |
| `app/storage.py` | Object storage (S3 or in-memory) |
| `app/tasks.py`, `app/worker.py` | Celery jobs: close idle sessions, process sessions, retention |
| `app/auth.py` | Sign-in (`/api/v1/auth`, `/api/v1/me`), invitations, and the project membership and role checks every project route uses |
| `app/avatars.py` | Profile pictures from object storage at `/api/v1/avatars/{user_id}`, the one route with no sign-in |
| `app/seed.py` | Creates Demo Shop, Agent Experiments, and Load Test projects and, in development, the demo accounts (with their photos from `app/seed_avatars`) and Partner Site |
| `alembic/` | Database migrations |
| `tests/` | pytest tests |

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
