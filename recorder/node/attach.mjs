// Records agent (persona) sessions from a Playwright browser context:
// init-script loader + bridge transport. Batches arrive here in Node and are
// forwarded to the same ingest endpoint human sessions use.
//
//   const recording = await attachRecorder(context, { apiUrl, projectKey, runId, taskId });
//   const attemptId = await recording.startAttempt(page, taskId);   // once the start page is open
//   ... drive the page ...
//   await recording.endAttempt(page, 'done');   // or gave_up, time_limit, interrupted
//   await recording.stop(page);   // flushes, ends the session, waits for uploads
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

const DEFAULT_BUNDLE = fileURLToPath(new URL('../dist/bl-agent.js', import.meta.url));

// Event batches are gzipped like the human snippet's uploads: a page's first batch
// carries a full DOM snapshot, which on a long page is over the API's 1 MB limit
// as plain JSON. The end call stays plain; that endpoint reads plain JSON.
const postJson = async (url, body, { compress = false, attempts = 4 } = {}) => {
  const json = JSON.stringify(body);
  const headers = { 'Content-Type': 'application/json' };
  if (compress) headers['Content-Encoding'] = 'gzip';
  const payload = compress ? gzipSync(json) : json;
  for (let attempt = 1; ; attempt += 1) {
    try {
      const response = await fetch(url, { method: 'POST', headers, body: payload });
      if (response.ok || (response.status < 500 && response.status !== 429)) {
        return response.status;
      }
    } catch (error) {
      if (attempt >= attempts) throw error;
    }
    if (attempt >= attempts) return 0;
    await new Promise(resolve => { setTimeout(resolve, 250 * 2 ** attempt); });
  }
};

export const attachRecorder = async (context, {
  apiUrl,
  projectKey,
  runId,
  taskId,
  studyId,
  label,
  bundlePath = DEFAULT_BUNDLE
}) => {
  const base = String(apiUrl).replace(/\/$/, '');
  const bundle = await readFile(bundlePath, 'utf8');
  // One session for the whole run, on every site it visits. Each site keeps its
  // own sessionStorage, so the pages cannot agree on an id or a sequence number:
  // the runner sets the id and numbers the batches as they arrive.
  const sessionId = randomBytes(18).toString('hex');
  let nextSeq = 0;
  const sessionIds = new Set();
  // Event uploads and end calls are tracked apart: an end call waits for the
  // uploads, and stop() waits for both.
  const uploads = new Set();
  const endings = new Set();
  const track = (set, promise) => {
    set.add(promise);
    promise.finally(() => set.delete(promise)).catch(() => {});
    return promise;
  };
  const settle = async set => {
    while (set.size) {
      await Promise.allSettled([...set]);
    }
  };
  const drain = async () => {
    await settle(uploads);
    await settle(endings);
  };
  const sendBatch = (id, batch) => {
    sessionIds.add(id);
    const numbered = { ...batch, seq: nextSeq, key: projectKey };
    nextSeq += 1;
    return track(uploads, postJson(`${base}/ingest/v1/sessions/${id}/events`, numbered, { compress: true }));
  };
  const flush = async page => {
    await page.evaluate(() => window.BehaviorLens?.flush?.()).catch(() => {});
    await drain();
  };
  let attempt = null;
  // Marks the start or end of an attempt. The runner writes the event, not the page,
  // so it is recorded even when the page has crashed.
  const mark = async (page, tag, payload) => {
    await flush(page);
    const meta = { source: 'persona', personaRunId: runId, taskId, studyId, username: label };
    const event = { type: 5, timestamp: Date.now(), data: { tag, payload } };
    await sendBatch(sessionId, { meta, events: [event] }).catch(() => {});
  };

  await context.exposeFunction('__blBridge', (kind, pageSessionId, batch) => {
    const id = pageSessionId || sessionId;
    if (kind === 'events') {
      return sendBatch(id, batch);
    }
    if (kind === 'end') {
      return track(endings, settle(uploads).then(() => postJson(`${base}/ingest/v1/sessions/${id}/end`, { key: projectKey })));
    }
    return undefined;
  });
  await context.addInitScript({
    content: `window.__BL_AGENT__ = ${JSON.stringify({ sessionId, runId, taskId, studyId, label })};`
  });
  await context.addInitScript({ content: bundle });

  return {
    sessionIds: () => [...sessionIds],
    drain,
    // Sends what is buffered in the page without ending the session.
    flush,
    // Starts an attempt at a BehaviorLens task (its id on the Tasks page) and returns the
    // attempt's id. Only one runs at a time. variant names the version of the site, when
    // there are several to compare.
    async startAttempt(page, attemptTaskId, { variant } = {}) {
      if (attempt) throw new Error('End the current attempt before starting another.');
      attempt = { attemptId: randomBytes(18).toString('hex'), taskId: attemptTaskId };
      await mark(page, 'bl.task.start', { ...attempt, variant });
      return attempt.attemptId;
    },
    // reason: done | gave_up | time_limit | interrupted (the run broke down).
    async endAttempt(page, reason) {
      if (!attempt) return;
      const ending = { ...attempt, reason };
      attempt = null;
      await mark(page, 'bl.task.end', ending);
    },
    // Ends the session: final flush, end call, and every upload finished. An attempt
    // still open counts as interrupted.
    async stop(page) {
      await page.evaluate(() => window.BehaviorLens?.stop?.()).catch(() => {});
      await drain();
    }
  };
};
