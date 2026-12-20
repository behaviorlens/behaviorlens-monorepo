# BehaviorLens agent guide

## Project and scope

BehaviorLens is a UX research and session-replay platform for the CS491/CS492
senior design project. It records website visits, replays them, and supports
behavioral analysis; task evaluation, persona testing, and UX recommendations
are part of the broader project, not a promise that every endpoint exists.

- Apply this guide across the monorepo; follow verified imports before crossing packages.
- Keep changes scoped to the requested behavior and preserve unrelated work.
- Read the relevant package README and implementation before assuming a feature exists.

## Repository layout

- `frontend`: React 18 + Vite dashboard; styled-components, Mantine 8 adapters,
  lucide-react icons, Highcharts, and rrweb-player.
- `backend`: Python 3.12, FastAPI, SQLAlchemy 2, Alembic, Pydantic v2,
  Celery + Redis, and boto3 for SeaweedFS S3; persistent metadata uses Postgres 16.
- `examples/demo-site`: Harbor & Pine shop with deterministic products and optional defects.
- `examples/agent-spike`: the experiment's agent loop on the demo shop (BrowserGym open-ended
  environment); it imports Experiment 1's `behaviorlens_recorder.py`, and
  `docs/agent-spike-report.md` lists what the Phase 4 agent package takes over.
- `examples/experiment-1-persona-openness`: Python Big Five Openness persona experiment (BrowserGym,
  OpenAI API over stdlib urllib, Phase A validation + Phase B runner + 3-layer evaluator);
  `behaviorlens_recorder.py` is the Python counterpart of `recorder/node/attach.mjs`.
- `examples/experiment-2-persona-curiosity`: Node persona-curiosity experiment (Playwright, OpenAI API
  over fetch) with its own headphone shop on port 5175; records runs through `recorder/node/attach.mjs`.
- `recorder`: shared rrweb core, human/agent loaders, HTTP/bridge transports.
- `scripts`: session seeding, golden-set recording, ingest load testing, API generation, and
  content scanning.
- `fixtures/golden`: recorded shop visits with hand-written labels that the evaluator must match.
- `fixtures/signals`: short recordings in which the server and the dashboard must find the same
  rage clicks and inactivity.
- `tests/e2e`: Playwright tests against the full running stack.
- `docs/api-contract.md`: the requests and responses the dashboard and the API agree on.
- `infra`: shared Docker build support; `docker-compose.yml` defines local services.
- `.github/workflows/ci.yml`: validation jobs; inspect it before changing check commands.

## Run locally

- Run commands from the repository root unless a different directory is stated.
- Use Docker Desktop with WSL 2 on Windows, Node.js 20+, and Python 3.12.
- Start the stack with `docker compose up --build`. The demo shop is opt-in, behind the
  `demo` Compose profile: `docker compose --profile demo up --build` adds it.
- The API reloads application code automatically; the worker does not. After changing
  Python settings or task code, run `docker compose restart worker`.
- Compose's `recorder` service watches source changes and rebuilds `recorder/dist`
  automatically while running.
- Dashboard: http://localhost:5173/app. It needs a sign-in: `python -m app.seed` (run by
  the API container on start) creates the demo reviewer in development, `demo-reviewer`
  with the password in `demo_password` in `backend/app/config.py`. It also creates
  teammates with the same password for membership testing (`DEMO_TEAM` in
  `backend/app/seed.py`) and the Partner Site project, and restores their seeded
  memberships and roles on every run.
- API health: http://localhost:8000/health; interactive API docs: http://localhost:8000/docs.
- Demo shop (demo profile only): http://localhost:5174; SeaweedFS S3 gateway: http://localhost:8333.
- Postgres and Redis expose local ports 5432 and 6379 respectively.
- For host-side JavaScript work, install locked dependencies with `npm ci`.
- Run the dashboard with `npm run dev:frontend`; run the shop with `npm run dev:demo`.
- Keep the API running for recording and dashboard data; front-end dev servers alone
  do not start the backend. Avoid running host dev servers on occupied Compose ports.
- The dashboard proxies API calls to `VITE_API_ORIGIN`, defaulting to http://localhost:8000.
- Install the seeding browser with `npx playwright install chromium`, then run
  `npm run seed:sessions` against the running stack, demo profile included, to create
  scripted visits.
- `npm run seed:showcase` records one long visit to Demo Shop with notes, a review and a
  bookmark, for showing the session workspace. Each run adds another session.
- Dashboard URLs carry the project: `/app/p/<slug>/…`. `/app` opens the project used last in
  that browser, otherwise the signed-in user's first; `/app/new-project` creates one and
  `/app/invite/<token>` accepts an invitation. `/study/<token>` is for study participants and
  needs no account.
- Scripts and e2e tests that read `/api/v1` sign in through `scripts/api-session.mjs`
  (`BL_USERNAME` / `BL_PASSWORD`, defaulting to the demo reviewer). Ingest needs no sign-in.

## Check a change

- Choose checks for the changed parts; run cross-part checks when changing shared behavior.
- Web: `npm run lint --workspace frontend` runs ESLint. The JavaScript dashboard is not
  type-checked: `frontend/src/services/schema.d.ts` is generated for reference and possible
  typed use later, but nothing imports it, so it does not validate dashboard API calls.
- Web tests: `npm test --workspace frontend` runs Vitest.
- Recorder tests: `npm test --workspace recorder` runs Vitest.
- Recorder build: `npm run build --workspace recorder` builds both loaders.
- There is no recorder lint script; do not invent a lint command for that workspace.
- Demo build: `npm run build --workspace examples/demo-site`; it has no lint or unit-test script.
- All JavaScript unit tests: `npm test --workspaces --if-present`.
- All workspace builds: `npm run build`.
- In `backend`, use an activated Python 3.12 environment and install development
  dependencies with `pip install -e ".[dev]"`.
- In `backend`, run `pytest`, `ruff check .`, `ruff format --check .`, and `pyright`.
- For database changes, in `backend` with Postgres available, run
  `alembic upgrade head` and `alembic check`; seed locally with `python -m app.seed`.
- Run `npm run generate:api` after API schema changes; review the generated diff.
- Run `npm run test:e2e` with the stack running with the demo profile and Playwright
  Chromium available.
- Run `npm run scan` before handing off; it rejects forbidden vendor references and
  public IPv4 addresses. Passing it is not a substitute for reviewing sensitive data.
- For dashboard behavior changes, check the affected page in a browser as well as tests.
- Report checks actually run, failures, and any checks skipped because dependencies or
  services are unavailable; never describe an unrun check as passing.

## CI coverage

- `scan` runs the forbidden-content scanner.
- `web` installs with `npm ci`, lints the web workspace, tests all workspaces that
  have tests, and builds all workspaces. Its scope includes the demo and recorder.
- `api` installs Python development dependencies, runs Ruff lint/format checks,
  Pyright and pytest, then applies/checks migrations and seeds an empty Postgres database.
- `api-contract` regenerates the API schema and rejects diffs in
  `backend/openapi.json` and `frontend/src/services/schema.d.ts`. It detects drift between
  the backend-generated OpenAPI schema and the committed files; it does not establish
  that the frontend and backend are compatible.
- `e2e` starts Compose with the demo profile, waits for the API, recorder bundle and both front ends,
  runs Playwright, then runs `npm run load:ingest -- 20 30`.

## Dashboard rules

- Route all dashboard HTTP through `frontend/src/services/BehaviorLensService.js`.
  Keep endpoint construction and response handling out of pages.
- Use controls from `frontend/src/ui` and icons through its adapters; pages must not
  import `@mantine/*` or `lucide-react` directly. Extend an adapter when necessary.
- Preserve the adapters' `bl-*` style hooks and reuse existing styled components.
- Use only GET, POST, PUT and DELETE for application API operations.
- `docs/api-contract.md` is the contract between the service layer and the API. The service
  file holds only functions the dashboard calls, and each one has an endpoint. When you add
  a service function, add its row to the contract and call it in
  `tests/e2e/contract.spec.mjs`, which fails for any export it does not cover.
- AI Summary routes exist but answer "not available" until Phase 5; the card shows that
  state and offers no Generate action. Session insights have no service function or route.
- The HTTP client resolves with the response body itself; there is no response envelope.
  Read API errors from `error.response.status` and `error.response.data.message`.
- Isolate optional API failures: they must never hide the session list or replay.
  Preserve explicit loading, empty, error and oversized-replay states.
- Keep named routes ahead of the session-ID route and retain the shared Saved Filters
  provider across list navigation; session detail does not use the list shell.
- Build every dashboard link with `dashboard/shared/behaviorLensPaths.js`; never write an
  `/app/...` path by hand. The project in the URL is the active project: `ProjectScope` in
  `App.jsx` sets it on the service before any page renders, and the header's project menu
  switches with a full page load so nothing cached about one project shows in another.
- Read the project and the user's role from `contexts/ProjectContext.js`. A project has one
  owner plus admins and members; hide controls the user's role lacks (`isOwner`,
  `canManageMembers`), but rely on the API to refuse them.
- Keep list filters in the URL via `useSessionListSearchParams.js`; preserve `returnTo`
  when opening a session. Keep layout preferences out of the query string.
- Keep dashboard metrics and pagination based on the same complete filtered catalog,
  not just the visible page or an independently fetched statistics result.
- Read browser storage through `frontend/src/lib/storage.js`; tolerate blocked storage.
- Tie player cleanup and resize observation to the actual player mount node, since
  workspace mode changes can replace the replay stage without unmounting the page.
- Preserve embedded playback behavior when changing the full-page workspace.
- Keep Page Insights scoped to this recording and selected page view; do not invent
  aggregate user counts, percentages, geolocation or console/network telemetry.
- Keep AI summary generation an explicit action, separate from replay loading.
- Show an attempt's outcome and signals as the API stored them; never work them out in the
  dashboard. Task criteria must survive the editor unchanged, or renaming a task would make a new version.
- Open notes, reply threads and the Mentions & Notes list refresh every `NOTES_REFRESH_MS`
  (30 s) through `lib/useVisibleInterval.js`, only while the tab is visible. Keep that
  refresh quiet: no loading or error state, no change when the data is the same, and never
  over a save in progress.

## Frontend file map

Paths are relative to `frontend/src`.

- `dashboard/`: entry `index.js`, `DashboardRoutes.jsx`, the list shell `BehaviorLensShell.jsx`
  and `useCompactShellNav.js`. Feature folders:
  - `sessions/`: `SessionListPage.jsx`, `SessionListRow.jsx`, `DashboardPage.jsx`, filters and
    sorting (`useSessionListSearchParams.js`, `behaviorLensSessionFilters.js`,
    `behaviorLensSessionListCatalog.js`).
  - `workspace/`: `SessionDetailPage.jsx`, `useWorkspaceChrome.js`, `sessionDetailHooks.js`,
    mode tabs, the rail splitter, the activity rail `SessionEventRail.jsx`, the signals in its
    log (`useSessionSignals.js`, `activitySignals.js`), which never change the event counts.
  - `replay/`: `SessionReplayPlayerStack.jsx`, `ReplayControlBar.jsx`, `SessionTimeline.jsx`,
    `useReplayTransport.js`.
  - `page-insights/`: `PageInsightsWorkspace.jsx`, `PageInsightsPlaybackStage.jsx`, click and
    scroll maps, inspect mode.
  - `notes/`: `SessionNotesRail.jsx`, `SessionNotesUI.jsx`, `NoteSharePopover.jsx`, and the
    Mentions & Notes page `SharedWithMePage.jsx`.
  - `saved-filters/`: `BehaviorLensSavedFiltersContext.jsx`, `SavedFiltersNavigation.jsx`,
    `behaviorLensSavedFilters.js`, `useBehaviorLensSavedFilters.js`.
  - `ai-summary/`: `SessionAiSummaryFeature.jsx`, `useSessionAiSummary.js`.
  - `review/`: bookmarks, reviewers and review queue (`SessionReviewMetadataPanel.jsx`,
    `ReviewInlineControls.jsx`, `useSessionReviewQueue.js`), the Review popover's form
    `SessionReviewQueuePanel.jsx` and its In review / Reviewed switch `MarkReviewedControl.jsx`.
  - `project/`: `ProjectSettingsPage.jsx` (recorder snippet, ingest key, settings),
    `ProjectMembersPage.jsx` (members and invitation links), `NewProjectPage.jsx`,
    `ProjectSwitcher.jsx`, `projectHelpers.js`.
  - `tasks/`: `TasksPage.jsx`, `TaskPage.jsx` (create and edit), the rule editor
    `CriteriaEditor.jsx` with `PickRuleDialog.jsx` and `TestRulesDialog.jsx`; `taskCriteria.js`
    turns API criteria into the editor's model and back, `taskForm.js` checks the form.
  - `studies/`: `StudiesPage.jsx`, `NewStudyPage.jsx` (set up and open), `StudyPage.jsx` (link,
    setup, close) with `StudyResults.jsx`, `studyHelpers.js`.
  - `evaluation/`: the Task evaluation rail tab `SessionEvaluationPanel.jsx`, `OutcomeBadge.jsx`,
    `CheckGroups.jsx`, its boxes `EvidenceBox.jsx`, the wording of outcomes `evaluationText.js`.
  - `shared/`: activity derivation `behaviorLensEvents.jsx`, dashboard URLs
    `behaviorLensPaths.js`, layout storage `behaviorLensLayoutPreferences.js`, replay element
    and timestamp helpers.
- `ui/`: Mantine adapters, icons and generic controls such as `ConfirmationDialog.jsx`.
- `services/`: `BehaviorLensService.js`, `httpClient.js` and the generated `schema.d.ts`.
- `auth/`: `SignedOutPages.jsx` (`SignInPage.jsx`, `RegisterPage.jsx`), `AcceptInvitePage.jsx`,
  `accountRules.js` and `useAuthSession.js`, which reads `GET /me`, feeds `UserContext` and
  returns the app to the sign-in page when any call answers 401.
- `participant/`: `StudyPage.jsx`, the page a study's link opens (consent, then each task), and
  its helpers `studyVisit.js`. It renders outside the dashboard and never calls `GET /me`.
- `contexts/UserContext.js`, `contexts/ProjectContext.js`, `lib/` (storage, message bus, prop
  defaults), `styles/` (`base.css`, `app.css`).

## API and worker rules

- Add an Alembic migration under `backend/alembic/versions` for every model change
  in `backend/app/models.py`; keep schema and model definitions aligned.
- After any API schema change, regenerate with `npm run generate:api` and include
  the resulting schema changes. The generator uses `BL_PYTHON`, a local API virtual
  environment if available, or Python on PATH.
- Keep models portable: `backend/tests/conftest.py` uses in-memory SQLite and object
  storage; preserve dialect variants rather than introducing Postgres-only test failures.
- Keep metadata in Postgres and compressed recording chunks in object storage;
  `backend/app/storage.py` owns the storage abstraction.
- Put ingest behavior in `backend/app/ingest.py`, session read endpoints in
  `backend/app/sessions_api.py`, project settings and members in
  `backend/app/projects_api.py`, and background processing in `backend/app/tasks.py`.
- Collaboration lives in `backend/app/notes_api.py` (notes, replies, mentions and each
  member's Mentions & Notes list), `backend/app/reviews_api.py` (review records, bookmarks,
  entered sessions) and `backend/app/saved_filters_api.py`; `backend/app/collab.py` holds
  their shared helpers. Take a session from `ProjectSession`, which answers 404 for a
  session of another project, and give every new table a `project_id`.
- Tasks, studies and attempts live in `backend/app/studies_api.py`; `backend/app/criteria.py`
  defines the criteria format. `backend/app/tasks.py` is the Celery jobs, not these tasks. A stored
  `TaskVersion` never changes: a task's new instructions, start URL, criteria or time limit are
  a new version, and each attempt keeps the version it ran under. A study is
  open as soon as it is created, and can then only be closed, for good. It keeps the versions and
  titles its tasks had: read a study's tasks through `backend/app/study_tasks.py`, never through
  `Task.current_version`, and send nobody to a start address outside the allowed origins.
  `backend/app/criteria_api.py` offers a recording's interactions as rules and tries criteria on it,
  storing nothing.
- `backend/app/evaluator.py` grades an attempt from its recording: a pure function, with no
  database, clock or model. `backend/app/evaluations.py` runs it on stored recordings and only
  ever adds results. Attempts are graded against the version they ran under and then their task's
  current version, whose result stays the newest, so changing a task grades its earlier
  attempts again within about a minute. Raise `EVALUATOR_VERSION` when a change there can
  change a result.
- The golden set (`fixtures/golden/README.md`) must match completely. Label a visit by what its
  visitor did, never by copying what the evaluator says.
- `backend/app/signals.py` finds rage clicks, dead clicks, inactivity, backtracking and quick
  exits, as a pure function like the evaluator; `backend/app/stored_signals.py` runs it when a
  session closes. A signal never affects an outcome, and never spans two attempts. Report
  none where a missing batch or something the recorder cannot see could explain it. Raise
  `SIGNALS_VERSION` when a change there can change a result.
- Collaboration ids are 36 hexadecimal characters (`collab.new_id()`), people are named by
  username in requests and responses and stored as user ids, and timestamps go out through
  `collab.iso()`. Explain an error the dashboard shows with `AuthError(status, code, message)`.
- Notes are visible to every project member; bookmarks, Saved Filters, entered sessions and
  inbox rows are per member. Another member's row answers 404, never 403.
- Taking part in a study lives in `backend/app/participants_api.py`, with no sign-in. Never give
  a participant the outcome of an attempt, or the site under test the study's link or the
  participant's token: it only gets a code that works once.
- Sign-in lives in `backend/app/auth.py`. Put every dashboard route under
  `/api/v1/projects/{project_ref}` and take its project from `MemberProject` (or
  `AdminProject` / `OwnerProject`), which answers 404 to non-members; never look a project up directly in a
  route. `backend/tests/test_authorization.py` checks every declared route for this, so a
  route outside that prefix fails the suite unless it is a sign-in route listed there.
- Profile pictures are the one public read: `backend/app/avatars.py` serves them from object
  storage at `/api/v1/avatars/{user_id}` with no sign-in. The seed uploads the demo
  accounts' photos from `backend/app/seed_avatars` (credits in `CREDITS.md` there).
- Requests that change something need the session's CSRF token in `X-BL-CSRF`; the
  dashboard's HTTP client sends it from the `bl_csrf` cookie. Session cookies are stored
  hashed, in Postgres (`auth_sessions`).

## Recorder rules

- Keep one core under `recorder/src/core`; share it between loaders under
  `recorder/src/loaders` and transports under `recorder/src/transports`.
- Build output lives in `recorder/dist`; the API serves the bundles at
  `/recorder/bl.js` and `/recorder/bl-agent.js` (and their source maps).
- Preserve human HTTP upload and agent bridge upload through `recorder/node/attach.mjs`.
- Agent runners (`recorder/node/attach.mjs`, `examples/experiment-1-persona-openness/behaviorlens_recorder.py`)
  choose one session id per run, pass it as `sessionId` in `window.__BL_AGENT__`, renumber
  batch `seq` as batches arrive, and gzip event uploads; keep the two runners in step. The
  agent loader then keeps the run in one session on every site and flushes within a second
  and after each interaction, because runners can drop bridge calls made during unload.
- `track()` (`recorder/src/core/track.js`) records only approved properties holding numbers,
  booleans or short codes; never loosen it to accept free text.
- Batches marked `checkpoint` let `is_confirmed_complete` in `backend/app/attempts.py` tell a
  complete recording from one whose last batch was lost. Every path that ends a recording must
  send one; the end call proves nothing. Never send one while the visit may go on: not when
  the visitor is quiet, switches tabs or opens another page of the site
  (`recorder/src/core/departure.js`), and when in doubt, not at all. Send the end call after the
  last batch: a batch that arrives later opens the session again.
- A closed tab looks like a reloaded one, so neither sends a checkpoint: the last batch carries
  `exitAt`, and only the study page, which sees a task's tab close (`followTab` in
  `frontend/src/participant/studyVisit.js`), confirms that the person left. Grade attempts with
  `is_confirmed_complete`; `seems_complete` is for ordinary visits, never for an outcome.
- Batches of one session can arrive at the same moment, its first ones included. Lock the
  session before changing it, and call a batch a duplicate only when its number is stored.
- A participant's visit is `recorder/src/core/participant.js`. From the moment a code is found,
  that tab must record only while a task is under way in it; where session storage is blocked or
  full nobody can tell, so nothing is recorded there. The one-time code must leave the
  address before recording starts, and the task panel must stay in its closed shadow root, out
  of the recording and of the interactions. Keep `CODE_PARAMETER` in
  `recorder/src/core/studyCode.js` equal to the one in `backend/app/participants_api.py`.
- Attempt marks (`bl.task.start`, `bl.task.end`) come from the runner for agents, so they
  survive a page crash, and from the recorder core for people.
- Human and agent sessions must retain the same rrweb and `bl.interaction` event format.
- Always mask inputs for both loaders; preserve `maskAllInputs` and password masking
  in `recorder/src/core/recorder.js`, plus the `bl-block` exclusion hook.
- Rebuild both loaders after core changes; do not patch generated bundles by hand.

## Demo shop rules

- Keep product data deterministic in `examples/demo-site/src/catalog.js`.
- Preserve stable, descriptive, hyphenated `data-testid` values for scripted interactions:
  `search-input`, `add-to-cart`, `checkout-button`, and `place-order` are existing examples.
- For repeated items, preserve ID-based patterns such as `product-link-${product.id}`
  and `cart-line-${product.id}`; update dependent scripts/tests if changing selectors.
- Give every defect a `checkedBy` in `defects.js`: how to tell that a fix for it worked.
- Defects in `examples/demo-site/src/defects.js` stay off by default; explicit `?defect=`
  enables them, persists them for the tab, and `?defect=none` clears them.

## Cross-part contracts

- Public session `event_count` means Activity Log activity, not raw rrweb event volume.
  Keep `backend/app/activity.py` aligned with `buildActivityInsights` in the dashboard's
  `dashboard/shared/behaviorLensEvents.jsx`; change both implementations and relevant tests
  together.
- Keep `backend/app/signals.py` giving the same rage clicks and inactivity as
  `clusterRageClickZones` (`dashboard/shared/behaviorLensEvents.jsx`) and `buildInactivityGaps`
  (`dashboard/replay/behaviorLensInactivity.js`). Both are tested on
  `fixtures/signals/cases.json`, recordings without attempts; change all three together.
- The database's session `event_count` stores raw events; API responses expose it as
  `raw_event_count` and expose `activity_count` as public `event_count`.
- Keep idle timeouts equal: `session_idle_seconds` in `backend/app/config.py` is
  600 seconds; `SESSION_IDLE_MS` in `recorder/src/core/session.js` is
  10 minutes in milliseconds. Update both sides together.
- Keep `BLOCKED_PROPERTY_TOKENS` in `backend/app/criteria.py` equal to the list in
  `recorder/src/core/track.js`, and `VARIANT_PATTERN` in `backend/app/attempts.py` equal to the
  one in `recorder/src/core/variant.js`; `backend/tests/test_attempts.py` compares them.
- Serialize session start times as ISO 8601 UTC with a trailing `Z`, as implemented
  in `backend/app/sessions_api.py`; never send ambiguous naive/local timestamps.

## Conventions

- Use `.jsx` for files that contain JSX and `.js` for plain JavaScript; Vite has no
  JSX-in-`.js` workaround, so JSX in a `.js` file fails to build.
- Name component files in PascalCase (`SessionListRow.jsx`) and helper, hook and
  service files in camelCase (`sharedWithMeHelpers.js`). Do not mix components and
  plain helpers in one file.
- The saved list filter feature is called **Saved Filters** everywhere: UI text,
  identifiers, files and API paths (`/api/v1/projects/{project_ref}/saved-filters`).
- Put tests that live outside the source tree in a `tests` folder (`backend/tests`,
  `recorder/tests`, root `tests/e2e`); frontend unit tests sit next to their code.
- Organize dashboard code by feature under `frontend/src/dashboard`: `sessions`, `workspace`,
  `replay`, `page-insights`, `notes`, `saved-filters`, `ai-summary`, `review`, `project`,
  `tasks`, `studies` and `evaluation`, each
  owning the screens, hooks, styles and helpers for that feature (see the file map).
  Routes and the list shell stay at the dashboard root.
- Keep a feature's components, hooks, styled components and helpers together in its
  folder. A feature may own code that other features import; reuse alone is no reason
  to move it.
- Put generic, domain-free controls in `frontend/src/ui`; dashboard-specific code shared
  by several features with no clear owner goes in `frontend/src/dashboard/shared`, which
  must not import from feature folders.
- Keep general utilities with no dashboard knowledge in `frontend/src/lib`.

## Do not

- Do not manually edit `frontend/src/services/schema.d.ts` or `backend/openapi.json`;
  regenerate them with `npm run generate:api`.
- Do not commit secrets, real recordings, or real visitor data.
- Do not add PATCH endpoints or PATCH service calls.
- Do not change recorder capture as a side effect of dashboard-only review work.
