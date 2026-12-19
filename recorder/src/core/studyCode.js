// The one-time code a study page puts in a task's address. It is taken out before
// anything is recorded, so no recording, link or later page carries it, and then
// exchanged for the participant's attempt.

// Keep in step with CODE_PARAMETER in backend/app/participants_api.py.
export const CODE_PARAMETER = 'bl_code';

const CODE = new RegExp(`[?&]${CODE_PARAMETER}=([^&#]*)`);
const ATTEMPTS = 3;
const TIMEOUT_MS = 10_000;

// Returns the code, or null, and removes it from the address. The rest of the address
// stays exactly as it was written.
export const takeStudyCode = (win = window) => {
  const { search, pathname, hash } = win.location;
  const found = search.match(CODE);
  if (!found) return null;
  const rest = search.replace(CODE, '').replace(/^&/, '?');
  win.history.replaceState(win.history.state, '', `${pathname}${rest}${hash}`);
  return decodeURIComponent(found[1]) || null;
};

// Resolves to { id, taskId, title, instructions, timeLimitSeconds }, or null when the
// code is used, too old or unknown, or the API cannot be reached.
export const redeemStudyCode = async ({
  api,
  key,
  code,
  fetch: send = (...args) => globalThis.fetch(...args),
  wait = ms => new Promise(resolve => { setTimeout(resolve, ms); })
}) => {
  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const response = await send(`${String(api).replace(/\/$/, '')}/ingest/v1/attempts/redeem`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key, code }),
        credentials: 'omit',
        signal: controller.signal
      });
      if (response.ok) {
        const body = await response.json();
        return {
          id: body.attempt_id,
          taskId: body.task_id,
          title: body.title,
          instructions: body.instructions,
          timeLimitSeconds: body.time_limit_seconds
        };
      }
      if (response.status < 500 && response.status !== 429) return null;
    } catch (error) { /* network failure or timeout: try again */ } finally {
      clearTimeout(timer);
    }
    if (attempt < ATTEMPTS) await wait(1000 * attempt);
  }
  return null;
};
