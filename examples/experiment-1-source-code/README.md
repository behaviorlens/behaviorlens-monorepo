# Experiment 1: Big Five persona web agents (`examples/experiment-1-source-code`)

An LLM web agent (BrowserGym + Playwright, model through the OpenAI API) runs
WebArena-Verified Task 66 on the benchmark's Reddit site, once per persona:
Neutral and High Openness. Both personas run the same `agent.py`; only the
persona instruction differs. Each run is recorded into BehaviorLens, so the
agent's session can be replayed and inspected in the dashboard.

## Layout

| Path | What it is |
| --- | --- |
| `agent.py` | The agent loop; `--persona neutral` or `--persona high_openness` |
| `behaviorlens_recorder.py` | Records the run's browser into BehaviorLens |
| `config.json` | WebArena-Verified site config (the local Reddit URL) |
| `tasks/reddit_tasks.json` | The 106 Reddit tasks from the benchmark |
| `pilot/` | The original setup and pilot scripts, kept as they were run (paths point to `D:\bitirme`) |
| `results/` | Run traces (JSON), created on the first run and not committed |

## How to run

1. Start the benchmark's Reddit site:

   ```bash
   docker run -d --name webarena-verified-reddit -p 9999:80 -p 9998:8877 am1n3e/webarena-verified-reddit:latest
   ```

2. Start BehaviorLens from the repository root (`docker compose up --build`).
3. In this folder, with Python 3.12:

   ```bash
   python -m venv .venv
   .venv\Scripts\activate          # macOS/Linux: source .venv/bin/activate
   pip install -r requirements.txt
   playwright install chromium
   ```

4. Set `OPENAI_API_KEY`, then run each persona:

   ```bash
   python agent.py --persona neutral
   python agent.py --persona high_openness
   ```

Each run prints its BehaviorLens session id and stores it in the trace. The
session appears in the dashboard (http://localhost:5173/app) as a persona
session labelled with the persona. `--no-record` runs without BehaviorLens;
`BEHAVIORLENS_API` and `BEHAVIORLENS_PROJECT_KEY` point the recorder elsewhere.

BrowserGym requires a URL for every WebArena site (`WA_REDDIT`, `WA_SHOPPING`,
…). `agent.py` sets `WA_REDDIT` to `http://localhost:9999` and the others to
placeholders that Reddit tasks never open; set any of them yourself to override.

BrowserGym opens the start page before the recorder can attach, so `agent.py`
reloads it once after attaching and reads the page again. That is fine for the
benchmark's Reddit site. On a site that already loads the BehaviorLens snippet,
attach before the first page load instead, or the run joins the snippet's
human session.
