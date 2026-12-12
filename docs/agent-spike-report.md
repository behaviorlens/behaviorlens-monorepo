# Agent spike report (Phase 2)

13 November 2026. Script: [`examples/agent-spike/spike.py`](../examples/agent-spike/spike.py).

The original script was never committed and was lost. It was rewritten on 12 December 2026
from this report and rerun with the scripted policy; see [Rerun on 12 December](#rerun-on-12-december).
The rewrite imports the recorder adapter and the model client from
`examples/experiment-1-persona-openness`, which replaced `experiment-1-source-code`.

## Question

Experiment 1 already records a persona agent into BehaviorLens, but only on a benchmark
task (WebArena-Verified Task 66, the benchmark's Reddit site). Phase 4 needs agents on
any site. The spike asks:

1. Does the same agent loop run in BrowserGym's open-ended environment against the demo
   shop?
2. Is the run recorded as one persona session that replays in the dashboard?
3. What must the Phase 4 agent package take over from the experiment script?

## Answer

- **The loop runs on the demo shop.** `browsergym/openended` opened Harbor & Pine, and
  the loop bought a Desk Lamp in 13 steps: search, product page, cart, checkout form,
  order confirmation.
- **The run is one replayable persona session.** It replays in the dashboard from the
  search to the confirmation page, labelled with the persona.
- **The model did not make the decisions in this run.** This machine has no
  `OPENAI_API_KEY`, so the 13 decisions came from a fixed list (`--policy scripted`) in the
  same JSON shape the model returns. Everything after the decision is the code path a
  model run uses. The model call itself is the one experiment 1 ran on Reddit on 12 and
  13 November. One command finishes the check (see [What is left](#what-is-left)).
- **No blocker was found** for recording or replay.

## What was run

```bash
cd examples/agent-spike
python spike.py --persona neutral --policy scripted
```

With experiment 1's virtual environment: Python 3.12.15, `browsergym-core` 0.14.3,
`gymnasium` 1.4.0, Playwright 1.44.0 (headless Chromium 125), against the local stack
from `docker compose up`. The run was made twice, once into each project the recorder's
default key had pointed at (Demo Shop, then Agent Experiments), with the same result;
the table describes the second.

| What | Result |
| --- | --- |
| Run status | `finished`, 13 of 20 allowed steps, answer `{"order_number": "1001"}` |
| BehaviorLens session | `36d40a13314e4e218f6e3f1a9711e32657d6` in the Agent Experiments project, one session for the whole run |
| Session row | `source` persona, `username` Neutral, `task_id` demo-shop-buy-desk-lamp, `study_id` agent-spike, status completed, 24 s |
| Recording | 132 raw events, 6 page views (home, search results, product, cart, checkout, order), 14 interaction events |
| Activity Log | 12 activities: 6 edits and 6 clicks, named by the shop's `data-testid` values |
| Replay in the dashboard | Plays to the end; at 0:22 the replayed page shows "Thank you for your order" |
| Input masking | The stored replay contains none of the typed name, email, address, city or card number |
| Page session id | Equal to the id the runner chose, so the shop's human snippet did not start a session |

## What differs from experiment 1

1. **The environment has no task.** `browsergym/openended` takes a start URL and a goal
   in place of a task id. It gives no reward and never ends the episode: sending the
   final answer with `send_msg_to_user` does not stop it. The loop has to stop on its own
   `finish` action, and something outside BrowserGym has to judge success. That is the
   Phase 3 evaluator's job.
2. **The recorder must be attached before the site's first page load.** The spike starts
   the environment on `about:blank`, attaches the recorder, then opens the shop. The
   shop loads the human snippet; when the agent loader is already on the page, the
   snippet does nothing. Experiment 1 attaches after the first load and reloads. On the
   shop that still puts the run in the runner's session, but the first load is left
   behind as a separate short human session. (Tested: the page reported a human session
   id before attaching and the runner's id after the reload.)
3. **`goto` was limited to Reddit's address** in Experiment 1's first agent, `agent.py`.
   The spike passes the allowed site in.
4. **The prompt named the benchmark task** ("the top 10 HOT posts in Books"). The spike
   keeps the general sentences and takes the rest from the goal.
5. **Five steps are not enough.** Experiment 1 defaults to 5 steps; this purchase needs
   13, so the spike allows 20.
6. **Printing page text can crash on Windows.** The cart page contains a character the
   default console code page lacks, and printing the accessibility tree raised
   `UnicodeEncodeError`. The spike sets its output to UTF-8.
7. **A client-side route change counts as a page.** The shop is a single-page app; the
   recorder still produced six page views and BrowserGym read each new page correctly.

## What the Phase 4 agent package must take over

- **Environment setup**: making and resetting the BrowserGym environment for an
  open-ended site, with the attach order from point 2 above. Benchmark tasks can stay a
  second entry point.
- **The recorder** (`behaviorlens_recorder.py`), kept in step with
  `recorder/node/attach.mjs` as today.
- **The action schema and its validation**, with the allowed site taken from the task
  instead of a constant.
- **Prompt assembly** from a persona, a task goal and the final-answer format. Today the
  persona texts are duplicated in Experiment 1 and `spike.py`.
- **The model client behind one interface.** The spike's `decide(goal, url, tree,
  history)` is that seam. A scripted implementation lets tests and CI run the whole
  loop without a model or a key.
- **Stopping rules and the status words** (`finished`, `step_limit_reached`,
  `invalid_model_action`, `environment_stopped`, `error`, `interrupted`).
- **Success judgment**, handed to the Phase 3 evaluator, because the open-ended
  environment has no reward.
- **The run trace and its link to the session.** The trace JSON holds the session id,
  but BehaviorLens stores only the label, task id, study id and run id. The persona,
  model, prompt and policy of a run are not in BehaviorLens yet; Phase 4's persona and
  run tables need them.
- **Trace privacy.** The recording masks inputs, but the trace does not: it stores each
  accessibility tree, which includes field values, so this run's trace contains the test
  card number six times. Traces are git-ignored today. Phase 4 must mask them or decide
  where they may be stored.
- **Configuration**: API address, project key, dashboard address and model name are
  constants or environment variables in the scripts. The spike sends runs to the Agent
  Experiments project (`pk_agent_experiments_local`), whose allowed origins list only the Reddit
  site; the bridge uploads from Python, so runs on other sites are accepted anyway.
- **Dependencies**: the spike runs in Experiment 1's virtual environment, or in any Python
  3.12 environment with `browsergym-core` and its Chromium. Open-ended runs need only
  `browsergym-core`; the WebArena packages are needed only for benchmark tasks.

## Rerun on 12 December

`python spike.py --persona neutral --policy scripted` with the rewritten script, in a fresh
Python 3.12.15 environment with `browsergym-core` 0.14.3, `gymnasium` 1.4.0 and Playwright
1.44.0, against the local stack with the demo profile:

| What | Result |
| --- | --- |
| Run status | `finished`, 13 of 20 allowed steps, answer `{"order_number": "1001"}` |
| BehaviorLens session | One session in the Agent Experiments project: `source` persona, `username` Neutral, `task_id` demo-shop-buy-desk-lamp, `study_id` agent-spike, status completed |
| Recording | 137 raw events, 6 page views (home, search results, product, cart, checkout, order), 14 interaction events |
| Activity Log | 12 activities |
| Replay | The stored events contain "Thank you for your order" |
| Input masking | The stored events contain none of the typed name, email, address, city or card number |

The rerun matches the November run apart from 5 more raw events. It still used the scripted
policy, because no `OPENAI_API_KEY` is set on this machine either.

## What is left

The model-driven run on the shop. With a key set, in experiment 1's environment:

```bash
cd examples/agent-spike
python spike.py --persona neutral
python spike.py --persona high_openness
```

Each prints its session id and dashboard link. Expect a different path from the scripted
one (the model chooses its own steps), and note in this report whether it finishes within
20 steps.
