# Experiment 2: high vs low epistemic curiosity (`examples/experiment-2-persona-curiosity`)

An LLM shopping agent buys running headphones in a small test shop, under one of
three conditions: a **high curiosity** persona, a **low curiosity** persona, or
**neutral** (no persona). Each persona is defined on five behavioural dimensions,
compiled with one fixed template, and **validated on short decision scenarios
(Phase A) before it is used for shopping (Phase B)**. The runs are then scored by
a three-layer evaluator: deterministic metrics, rule-based action labels, and a
model judge on a sample. Every shopping run is recorded into BehaviorLens, so it
can be replayed in the dashboard.

This folder rebuilds the pipeline described in the report *Persona Pipeline: High
vs Low Epistemic Curiosity* (experiment `persona-curiosity-v1`). The report's run
data is not included, so a run here gives new results, not the report's numbers.

## Pipeline

| Stage | What it does | File(s) |
| --- | --- | --- |
| 1. Persona definition | Five dimensions: trigger, tendency, information preference, stopping, trade-off | `personas.json` |
| 2. Persona compiler | Fixed-template instruction + one-sentence per-step reminder; version hash; rejects task-specific terms; checks lengths are comparable | `lib/persona-compiler.mjs`, `compile-personas.mjs` |
| 3. Phase A validation | 8 non-headphone decision scenarios x 3 arms x reps; pass/fail against pre-set criteria | `validate-personas.mjs`, `lib/scenarios.mjs`, `lib/validation-analysis.mjs` |
| 4. Agent + website | Task + compiled persona + code-built state summary + reminder each step; exact prompt stored per step | `run-experiment.mjs`, `lib/agent-prompt.mjs`, `lib/knowledge.mjs`, `lib/page-state.mjs`, `lib/browser-actions.mjs`, `shop/` |
| 5. Evaluator | Layer 1 metrics, layer 2 action labels (`analyze.mjs`); layer 3 sampled judge (`judge.mjs`) | `lib/behaviour-evaluator.mjs`, `lib/analysis.mjs`, `lib/stats.mjs` |

Phase B refuses to start unless `results/persona-validation/` holds a **passing**
Phase A run for the **same persona versions on the same model**. If you edit
`personas.json`, the version hashes change and you must validate again.

## Tech

- Node.js 20+ (ES modules), Playwright Chromium for the browser, and the OpenAI
  Chat Completions API over plain `fetch` with strict JSON-schema outputs (no SDK).
- The shop is a Vite + React app in `shop/`, styled like the Harbor & Pine demo shop,
  on port 5175. It loads **no** recorder snippet: the runner injects the agent
  recorder (`recorder/node/attach.mjs`) into each run's browser before the first page.
- Statistics are hand-written in `lib/stats.mjs`: Welch's t-test, Fisher's exact test,
  Hedges' g, Holm correction. Vitest covers the compiler, evaluator, statistics and shop.

## The task and the shop

Task: buy one pair of running headphones; price at most $160, surroundings audible,
water resistance at least IPX4; among products that meet all of these, longer battery
is better. The shop sells 11 headphones (`shop/src/catalog.js`). Only **p4 Tide Echo
Open Sport** (18 h) and **p11 Cadence Bone Run** (8 h) meet every requirement; p4 is
best. Price shows on listings; battery on the product page; **water resistance and
ambient awareness only under "Full specifications"** (`expand_specs`). Listing order is
shuffled per run from a stored seed (the same seed for repetition *n* in every arm).
Search matches words in visible text only, so it cannot reveal hidden specs.

Agent actions: `search`, `open_category`, `click_product`, `expand_specs`, `go_back`,
`add_to_cart` (buys and ends the run; the runner then checks out), `finish` (ends
without buying). A run stops after the action budget (25), a purchase, `finish`, or 3
invalid or repeated actions in a row.

## v1 and v2

v2 changes how the agent gets around the shop, plus the wording the agent needs to
do that reliably. Personas, task, model, action budget, scoring and product orders
are the same; v2 reuses v1's order seeds, so run *n* sees the same shelf in both. v1
is kept exactly as it was run.

| | v1 (`persona-curiosity-v1`) | v2 (`persona-curiosity-v2`) |
| --- | --- | --- |
| `click_product` | any product seen in a listing during the run; if its link is not on the current page, the runner opens the product URL directly | only a product shown on the current page; otherwise invalid, and the agent must `go_back`, `open_category` or `search` itself |
| Browser input (`input`) | `direct`: Playwright's instant clicks and fills | `human`: the mouse travels to each target, the page scrolls with the wheel, search text is typed key by key |
| Prompt: `click_product` line | "any product you have seen in a listing during this session" | "it must be shown on the page you are on" |
| Prompt: `finish` line | "end the task without buying anything" | "leave the shop WITHOUT buying anything; nothing is purchased. To buy a product, open its product page and use add_to_cart there." |
| Product page, as the agent reads it | `Button: "Add to cart"` | `Button: "Add to cart" (adds p4)` and "Links to other products: none on this page (product links are on listing and search result pages)." |
| Refused `click_product` / `add_to_cart` | short messages ("Open p4 first.") | says where the product was seen and how to get there ("To buy p4, open the Sport listing again (or go back), click p4, then use add_to_cart on its page.") |
| Prompt version | `e56885194a91` | `e1162bddcaf4` |
| Session label | `High curiosity · run 3 · Harbor & Pine Audio · v1` | `High curiosity · run 3 · Harbor & Pine Audio · v2` |

Why the extra wording: in v2 pilot runs, a high-curiosity agent repeated
`click_product` for a product not on the page until the 3-invalid stop ended the run,
and another chose `finish` while naming the product it meant to buy. Both are interface
misunderstandings, not curiosity, and both would make high curiosity look as if it
buys less (the report's superseded first run had the same kind of artefact).

Comparing v1 and v2:

- In v1 about half of all product opens were direct URL jumps, which look unlike a
  person in a replay. In v2 a return trip to a listing costs the agent an action, so
  curious agents fit fewer product checks into 25 actions. More `budget_exhausted`
  runs in v2 partly reflect navigation cost; compare actions per product opened, and
  treat a 40-action v2 run as the follow-up if budget exhaustion appears.
- A high-curiosity run that ends on `finish` while its reason names a product meeting
  every requirement is a sign the `finish` misreading persists; check the reasons.
- The input driver (`lib/browser-input.mjs`) only changes how actions are carried
  out, never what the agent sees. Cursor paths, click points, scrolling and typing
  speed are generated by code, so pointer data in v2 sessions (click maps, hover,
  scroll depth) is synthetic and not a finding about the personas.

The settings live per experiment in `experiment-config.json` (`input`, `productAccess`,
`orderSeedKey`, `sessionLabelSuffix`); `productAccess: "visible-only"` also turns on the
v2 prompt lines, page hints and error messages.

## v3: room for curiosity

In v1 and v2 the neutral model already checked every Sport product, because the task
forces a check of hidden facts on each candidate. High curiosity had nowhere further
to go, so high and neutral looked alike (4.5 vs 4.3 products opened in v2). v3 changes
the shop so that curiosity can show, building in the situations where Phase A found
high curiosity investigating and no persona committing:

| v3 change | Why |
| --- | --- |
| Water resistance and ambient awareness on the product page itself; "Full specifications" holds only secondary details | Checking requirements becomes cheap, so it no longer forces every arm to dig |
| Every product has a feature term with "What's this?" and a Reviews button | Optional information, like Phase A's "unfamiliar optional spec" |
| Tide Echo Sport ($139) and Tide Echo Sport Pro ($159) with a comparison page | An unexplained price gap, like Phase A's "40% price gap" |
| Best product **h10 Lumen Graphene** (24 h, "graphene drivers") is under **Everyday**, not Sport | Unfamiliar option outside the obvious category; finding it pays off |
| No name hints ("Open", "Bone", "Air" removed) | The answer cannot be read from names |
| "Add to cart" on listing cards and on the comparison page | Removes the "buy from where I decided" trap behind every v2 non-purchase (and, in a v3 pilot, a run that compared and then tried to buy from the comparison page) |

The v3 catalog lives in `shop/src/catalog-v3.js` (ids `h1`-`h15`) and is switched on by
`?catalog=v3` on the run's first page; without it the shop is the v1/v2 shop. v3 uses
v2's browsing (agent navigates itself, human-style input). Its experiment entry sets the
task's catalog and products, three extra agent actions (`explain_term`,
`open_reviews`, `open_comparison`, wording neutral about whether to use them), its own
contrasts with **high curiosity vs neutral first**, and these primary metrics (fixed
before running, Holm-corrected per contrast).

The four product-page actions (`expand_specs` and the three above) act on the product
page the agent is on. The v3 prompt says so and tells the agent to leave `product_id`
empty for them ("Unlike add_to_cart, they do not work on listing cards"), because in a
v3 pilot an agent tried `expand_specs h3` from the listing until the 3-invalid stop
ended its run. If one is still used with another product's id, it is refused with
directions to that product's page (the same kind of message as `click_product`).

In v3, `product_id` must be a product id: "(h3)" or "H3" count as h3; a product's exact name
is refused with its id (`use add_to_cart with product_id "h3"`), anything else with the
expected format. The v3 prompt also says that `product_id` is always the id in brackets,
because in a pilot an agent put a product's name there until the 3-invalid stop ended its run.

Primary metrics:

- `optionalInfoActions`: pieces of optional information opened for the first time
  (explanations, reviews, comparisons, full specifications);
- `leftObviousCategory`: looked at any listing other than Sport (or searched);
- `relevantFactsAcquired`, `boughtBest` (bought h10), `taskSuccess`.

Utility: h10 = 1.0, h2/h3 = 0.75, h4 = 0.5. v3 prompt version `a30d44216863`; session
labels `... · Harbor & Pine Audio · v3`. Because the shop differs, compare v3 with v1/v2
only in direction, not in raw numbers.

## What was reconstructed

The report does not include everything needed to run it again, so these were written
here to match what it does say. Treat them as this folder's own choices:

- the other 9 headphones (names, prices, specs); p7 is deliberately in budget and
  open-ear but only IPX2, a near miss like the report's p7;
- the 8 Phase A scenario texts (from the report's Table 9 descriptions);
- the compiler template and reminder sentence, the agent's system prompt and action
  schema, and the judge's prompts;
- the exact rules behind some metrics (see `lib/behaviour-evaluator.mjs`): e.g. a
  failing product scores 0.33 / 0.17 / 0 for meeting 2 / 1 / 0 requirements.

## How to run

All commands run from the **repository root** in PowerShell. Steps 1-3 are one-off.

1. Install dependencies and the browser:

   ```powershell
   npm ci
   npx playwright install chromium
   ```

2. Start BehaviorLens (it also builds `recorder/dist`, which the runner needs):

   ```powershell
   docker compose up --build
   ```

3. In a second terminal, start the experiment shop and leave it running
   (http://localhost:5175):

   ```powershell
   npm run experiment:shop
   ```

4. In a third terminal, set your OpenAI key for that terminal only:

   ```powershell
   $env:OPENAI_API_KEY = "sk-..."
   ```

5. Optional, free: check the personas compile, and dry-run everything with a scripted
   mock agent (no API calls, no tokens):

   ```powershell
   npm run experiment:compile-personas
   ```

   ```powershell
   npm run experiment:llm-research -- --mock --runs 1 --no-record
   ```

6. **Phase A**: validate the personas on the model you will use in Phase B
   (240 short calls):

   ```powershell
   npm run experiment:validate-personas -- --model gpt-4.1-mini --reps 10
   ```

   It prints PASS/FAIL per criterion. If it is not validated, revise `personas.json`
   and repeat; Phase B will not start without a pass.

7. **Phase B**: the shopping runs (45 runs; the report's run used about 1.8 million tokens):

   ```powershell
   npm run experiment:llm-research -- --experiment persona-curiosity-v1 --concurrency 4
   ```

   For v2 or v3 use `--experiment persona-curiosity-v2` (or `-v3`). Try one run per arm first if you
   like: add `--runs 1`. Each run prints its outcome; the sessions appear in the
   dashboard (http://localhost:5173/app) labelled
   "High curiosity · run 3 · Harbor & Pine Audio · v1" (or `· v2`, `· v3`) and so on.

8. **Analysis** (layers 1 and 2; no API calls). With no folder given it uses the newest run:

   ```powershell
   npm run experiment:analyze
   ```

9. **Judge** (layer 3) on 5 sampled runs per arm (about 25 calls):

   ```powershell
   npm run experiment:judge -- --sample 5
   ```

To analyse or judge an older run, pass its folder, e.g.
`npm run experiment:analyze -- examples/experiment-2-persona-curiosity/results/llm-runs/<folder>`.

### Options

`run-experiment.mjs`: `--experiment <name>` (from `experiment-config.json`), `--runs N`
per arm, `--steps N`, `--arms high-curiosity,low-curiosity`, `--concurrency N`,
`--model`, `--no-record`, `--headed` (watch the browser), `--shop-url`, `--api-url`,
`--mock`, `--skip-validation-gate` (say so if you report such a run).
`validate-personas.mjs`: `--model`, `--reps`, `--temperature`, `--concurrency`, `--mock`.
`judge.mjs`: `[folder] --sample N --seed N --model --mock`.

`experiment-config.json` also defines the report's recommended follow-ups:
`persona-curiosity-steps40` (40-action budget) and `persona-curiosity-no-unopened`
(state summary without the "listed but not opened" line).

## Outputs (`results/`, not committed)

`results/persona-validation/<timestamp>/`: `decisions.json`, `summary.json` (settings,
persona versions, verdict), `validation-report.md`.

`results/llm-runs/<timestamp>-llm-<experiment>/`:

| File | Content |
| --- | --- |
| `llm-<arm>-persona-<timestamp>-<rep>.json` | One run: persona id, version and instruction; task; order seed; system prompt; the exact user message, model reply, page before/after and new facts for every step; outcome; BehaviorLens session ids; metrics |
| `summary.json` | Settings, compiled personas, experiment definition, the Phase A run used |
| `metrics-analysis.md` / `.json` | All metrics per arm, contrasts, primary metrics with Holm correction, outcomes, action labels, tokens per successful run |
| `judge-report.md` / `judge-results.json` | Layer 3: persona adherence, blind behaviour questions, rule agreement |

## Checks

```powershell
npm test --workspace examples/experiment-2-persona-curiosity
```

```powershell
npm run build --workspace examples/experiment-2-persona-curiosity
```
