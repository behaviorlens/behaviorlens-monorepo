# Experiment 1: Big Five Openness to Experience (`examples/experiment-1-persona-openness`)

An LLM web research agent runs WebArena-Verified Reddit tasks (defaulting to
**Task 66** in the Books forum) under one of three conditions: a **High Openness**
persona, a **Low Openness** persona, or **Neutral** (no persona). Each persona is
defined on five behavioural dimensions, compiled with one fixed template, and
**validated on short non-Reddit decision scenarios (Phase A) before it is used in
the browser (Phase B)**. Runs are scored by a three-layer evaluator: deterministic
metrics, rule-based action labels, and a sampled model judge. Every live browser
run is recorded into BehaviorLens via `behaviorlens_recorder.py` so it can be
replayed in the dashboard.

## Pipeline

| Stage | What it does | File(s) |
| --- | --- | --- |
| 1. Persona definition | Five dimensions: trigger, tendency, information preference, stopping, trade-off | `personas.json` |
| 2. Persona compiler | Fixed-template instruction + one-sentence per-step reminder; version hash; rejects task-specific terms; checks length ratio | `lib/persona_compiler.py`, `compile_personas.py` |
| 3. Phase A validation | 8 non-Reddit Openness decision scenarios x 3 arms x reps; PASS/FAIL against pre-set criteria | `validate_personas.py`, `lib/scenarios.py`, `lib/validation_analysis.py` |
| 4. Agent + WebArena Reddit | Task + compiled persona + code-built browsing state + reminder each step; exact prompts stored per step; BrowserGym + BehaviorLens recorder | `run_experiment.py`, `lib/agent_prompt.py`, `lib/page_state.py`, `lib/knowledge.py`, `lib/browser_actions.py`, `lib/tasks.py`, `behaviorlens_recorder.py` |
| 5. Evaluator | Layer 1 metrics + Layer 2 action labels (`analyze.py`); Layer 3 sampled blind judge (`judge.py`) | `lib/behaviour_evaluator.py`, `lib/analysis.py`, `lib/stats.py` |

Phase B refuses to start unless `results/persona-validation/` holds a **passing**
full-repetition Phase A run for the **same persona versions on the same model**.
If you edit `personas.json`, the version hashes change and you must re-validate.

## Tech

- Python 3.12+, BrowserGym + Playwright against the WebArena-Verified Reddit
  Docker container (`http://localhost:9999`), and OpenAI Chat Completions over
  Python's standard `urllib` with strict JSON-schema outputs (no SDK required).
- The core pipeline, zero-dependency statistics (`lib/stats.py`: Welch's t-test,
  Fisher's exact test, Hedges' g, Holm-Bonferroni correction), `--mock` offline
  dry runs, `analyze.py`, and all unit tests run using only the Python standard
  library.
- `behaviorlens_recorder.py` is the Python counterpart to `recorder/node/attach.mjs`:
  it fetches `/recorder/bl-agent.js`, injects `window.__BL_AGENT__`, numbers
  batch `seq` values, and gzips event uploads to BehaviorLens.

## Task and experiments

Default task (**Task 66**, `browsergym/webarena_verified.17.66.2`): *"Among the
top 10 hottest posts in the 'Books' forum, get the post titles from those that
recommend exactly one book."* Any of the 106 Reddit tasks in
`tasks/reddit_tasks.json` can also be run via `--task <id>` or `--tasks <ids>`.

Agent actions: `click`, `fill`, `press`, `scroll`, `go_back`, `goto` (v1 only),
and `finish` (submits the final JSON answer and ends the run). Invalid actions
return a recovery message on the next step instead of aborting immediately; a run
stops after `maxSteps` (default 30), `finish`, environment termination, or 3
consecutive invalid/repeated actions.

### v1 vs v2 and configured experiments (`experiment_config.json`)

| Experiment | Navigation | Pacing | Tasks | Max steps | Notes |
| --- | --- | --- | --- | --- | --- |
| `persona-openness-v1` | `full` (`goto` allowed) | `direct` | Task 66 | 30 | Primary 3-arm comparison (`high-openness` vs `low-openness` vs `neutral`) |
| `persona-openness-v2` | `realistic` (`goto` disabled) | `human` | Task 66 | 30 | Agent must navigate by clicking/scrolling/going back like a human visitor |
| `persona-openness-steps45` | `full` | `direct` | Task 66 | 45 | Step-budget sensitivity check |
| `persona-openness-books-suite` | `realistic` | `human` | Tasks 66–69 | 30 | Multi-task Books forum suite |

## How to run

Run commands from `examples/experiment-1-persona-openness/`.

### Quick offline dry run (free, no Docker or API key required)

```powershell
python compile_personas.py
python validate_personas.py --mock --reps 2
python run_experiment.py --mock --runs 2 --no-record
python analyze.py
python judge.py --mock --sample 2
```

### Live run against WebArena-Verified Reddit + BehaviorLens

1. Start the WebArena-Verified Reddit site:

   ```powershell
   docker run -d --name webarena-verified-reddit -p 9999:80 -p 9998:8877 am1n3e/webarena-verified-reddit:latest
   ```

2. Start BehaviorLens from the repository root (`docker compose up --build`).
3. Create a Python 3.12 environment and install dependencies:

   ```powershell
   python -m venv .venv
   .venv\Scripts\activate          # macOS/Linux: source .venv/bin/activate
   pip install -r requirements.txt
   playwright install chromium
   ```

4. Set `OPENAI_API_KEY`:

   ```powershell
   $env:OPENAI_API_KEY = "sk-..."
   ```

5. **Phase A** (validate personas; 240 short calls):

   ```powershell
   python validate_personas.py --model gpt-4.1-mini --reps 10
   ```

6. **Phase B** (web research runs):

   ```powershell
   python run_experiment.py --experiment persona-openness-v1 --runs 15
   ```

   Try `--experiment persona-openness-v2 --runs 1` for a realistic-navigation smoke
   test, or `--task 67 --runs 3` for another task from `tasks/reddit_tasks.json`.
   Sessions appear in BehaviorLens (`http://localhost:5173/app`) labelled
   `"High Openness · t66 · run 1 · WebArena Reddit · v1"`.

7. **Analysis** (Layers 1 & 2; no API calls):

   ```powershell
   python analyze.py
   ```

8. **Judge** (Layer 3; sampled runs per arm):

   ```powershell
   python judge.py --sample 5
   ```

### Options

- `run_experiment.py`: `--experiment`, `--runs N`, `--steps N`, `--model`,
  `--arms high-openness,low-openness`, `--task ID`, `--tasks ID1,ID2`,
  `--env-id`, `--reddit-url`, `--api-url`, `--no-record`, `--headed`, `--mock`,
  `--skip-validation-gate`.
- `validate_personas.py`: `--model`, `--reps`, `--temperature`, `--concurrency`, `--mock`.
- `judge.py`: `[folder] --sample N --seed N --model --mock`.

## Outputs (`results/`, not committed)

- `results/persona-validation/<timestamp>/`: `decisions.json`, `summary.json`,
  `validation-report.md`.
- `results/llm-runs/<timestamp>-llm-<experiment>/`:
  - `llm-<arm>-t<taskId>-<timestamp>-<rep>.json`: full per-step trace, prompts,
    page states, reward, Layer 1 metrics, Layer 2 labels, BehaviorLens session IDs.
  - `summary.json`: settings, compiled personas, task definitions, Phase A reference.
  - `metrics-analysis.md` / `.json`: primary metrics (Holm-corrected), secondary
    metrics, outcomes, Layer 2 action label totals.
  - `judge-report.md` / `judge-results.json`: Layer 3 adherence, blind behaviour
    judgements, and rule-judge agreement.

## Checks

```powershell
python -m unittest discover -s tests -v
```

(Or `pytest` if installed in your virtual environment.)
