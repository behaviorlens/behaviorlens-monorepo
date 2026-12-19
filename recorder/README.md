# BehaviorLens recorder (`recorder`)

Records website visits with rrweb and sends them to the BehaviorLens ingest API.
One shared core, two ways to load it, two ways to send events, so human and
agent sessions have the same format:

| Who | Loader | Transport |
| --- | --- | --- |
| Human visitors | Snippet `<script src=".../recorder/bl.js" data-project-key=...>` | HTTP to `/ingest/v1`, gzip, retries |
| AI agents | Playwright init script (`attachRecorder` from `./node`) | Bridge to the Node runner, which uploads |

Recording starts as soon as the loader runs. Inputs are always masked, and
every click, change and submit adds a
`bl.interaction` event describing the element (test id, role, name, selector).

## Custom events

A site can report something that happened, which task criteria can then check:

```js
window.BehaviorLens?.track('order_placed', { product_ids: ['p9'], total: 55 });
```

Only the properties listed in `src/core/track.js` are kept, and only numbers, booleans and
short codes (or lists of them). Anything else, such as an email, is left out with a warning.
Call it once the thing is certain, not when a form is submitted.

## The site's version

A site with several versions can say which one the visitor has, so that task attempts can be
compared between them. The name is a short code, such as `new-checkout`, and the call works
before or during a task:

```js
const report = () => window.BehaviorLens.setVariant('new-checkout');
if (window.BehaviorLens) report();
else window.addEventListener('behaviorlens:ready', report, { once: true });
```

## Complete recordings

A batch marked `checkpoint: true` says that the recording ends there, and that everything in it
is in batches 0 to that one. The recorder sends one when the visitor goes to another site, when
a task attempt ends and when recording stops. It sends none when the visitor goes quiet, switches
tabs or goes to another page of the site, because what they do next could be lost. A recording
is confirmed complete when its newest batch is a checkpoint and none before it is missing.

The browser's Navigation API says where a page is going (`src/core/departure.js`), but a closed
tab looks just like the browser's own Reload button. So the last batch of such a page is no
checkpoint: it carries `exitAt`, the time the page went away. The study page, which opened the
task's tab, sees when it is closed and reports that to the API. Only when both happened at the
same time, within 3 seconds, is the recording confirmed complete and the person taken to have
left. Otherwise a task left open is graded inconclusive rather than failed: when the study page
was closed or reloaded before the tab, when the browser had blocked the new tab so that the
task was opened from a link, or when the site cuts itself off from the page that opened it
(a `Cross-Origin-Opener-Policy` header).

The call that ends the session goes out after the last batch has arrived, except when the page
is closing: a batch that came later would open the session again.

## Task attempts

`bl.task.start` and `bl.task.end` events mark an attempt at a task. For an agent the runner
writes them: `startAttempt(page, taskId)` once the start page is open, then
`endAttempt(page, 'done' | 'gave_up' | 'time_limit' | 'interrupted')`. `taskId` here is a task
of the project; the `taskId` option of `attachRecorder` is only a label on the session.
`startAttempt(page, taskId, { variant })` also names the version of the site, such as the
demo shop's active defect, so results can be compared between versions.

### Study participants

A task opened from a study page has a one-time code in its address (`?bl_code=…`). The snippet
takes the code out before recording starts, exchanges it for the attempt, and shows a panel
with the task, **I'm done** and **Give up** on every page of the visit. Once the task is
over, recording stops and the rest is sent until it arrives. The panel says the recording is
saved only when the API has every batch of it.

People agree to have the task recorded and nothing else. However the task ended, by a button,
the time limit or 10 minutes without activity, the tab records nothing more until another
task opens in it. The tab is marked before the code is exchanged, so leaving the page in the
middle of that starts no recording either, nor does a code that does not work.

The mark is in the tab's session storage. Where that is blocked or full, a task does not open
and no visit to the site is recorded, because a page could not tell whether it follows a task.

The panel is in a closed shadow root: the site's styles do not reach it, and it is not recorded or counted.
A visit belongs to one site and one tab; a task that moves to another origin loses its panel.

## Layout

| Path | What it is |
| --- | --- |
| `src/core` | Recorder, batching, session identity, element descriptions |
| `src/core/departure.js` | What a page that goes away means for the visit |
| `src/core/participant.js` | A participant's visit; `studyCode.js` exchanges the code, `taskPanel.js` is the panel |
| `src/transports` | HTTP and bridge transports |
| `src/loaders` | Snippet (`bl.js`) and agent (`bl-agent.js`) entry points |
| `node/attach.mjs` | `attachRecorder(context, options)` for Playwright agents |
| `tests` | Unit tests (vitest) |

## How to run

```bash
npm run build --workspace recorder   # writes dist/bl.js and dist/bl-agent.js
npm run dev --workspace recorder     # rebuilds on change (docker compose does this)
```

The API serves the built bundles at `/recorder/bl.js` and `/recorder/bl-agent.js`.
