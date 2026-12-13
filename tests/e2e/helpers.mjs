import { randomBytes } from 'node:crypto';
import { apiFetch, CREDENTIALS } from '../../scripts/api-session.mjs';
import { DEFAULTS } from '../../scripts/run-journey.mjs';

// Opens the dashboard's Demo Shop project and signs in through its form as the demo
// reviewer. The project is named in the URL because the reviewer owns several seeded
// projects and /app alone opens whichever comes first.
export const signInToDashboard = async page => {
  await page.goto('/app/p/demo-shop');
  await page.getByLabel('Username or email').fill(CREDENTIALS.username);
  await page.getByLabel('Password', { exact: true }).fill(CREDENTIALS.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  // Signed in once the header's account menu shows; Sign out sits inside it.
  await page.getByRole('button', { name: /^Account: / }).waitFor();
};

// Runs code in the page against the dashboard's own service layer: the module the
// app itself loaded, so the calls carry the page's sign-in, CSRF token and project.
// `run(service, ...args)` must be self-contained; API errors come back as
// { error: { status, data } } from `attempt`, its last argument's helper.
export const withService = (page, run, ...args) => page.evaluate(async ([source, runArgs]) => {
  const service = await import('/src/services/BehaviorLensService.js');
  // eslint-disable-next-line no-new-func
  const fn = new Function(`return (${source})`)();
  const attempt = promise => Promise.resolve(promise).then(
    value => ({ value }),
    error => ({ error: { status: error?.response?.status ?? 0, data: error?.response?.data ?? null } })
  );
  return fn(service, attempt, ...runArgs);
}, [run.toString(), args]);

// Records a minimal session in the demo shop straight through ingest: enough to
// hang notes, reviews and bookmarks on, without driving a browser through a visit.
export const recordStubSession = async () => {
  const sessionId = randomBytes(18).toString('hex');
  const now = Date.now();
  const response = await fetch(`${DEFAULTS.api}/ingest/v1/sessions/${sessionId}/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-BL-Project-Key': DEFAULTS.key },
    body: JSON.stringify({
      seq: 0,
      meta: { url: `${DEFAULTS.site}/`, title: 'Contract test', username: 'contract-test' },
      events: [
        { type: 4, timestamp: now, data: { href: `${DEFAULTS.site}/`, width: 1280, height: 800 } },
        { type: 3, timestamp: now + 1000, data: { source: 2, type: 2, id: 1, x: 10, y: 10 } }
      ]
    })
  });
  if (response.status !== 202) throw new Error(`Stub session: HTTP ${response.status}`);
  return sessionId;
};

// A second person in the demo project: registers through the API in a fresh browser
// context and joins with an invitation the signed-in owner page creates. Returns the
// context (signed in), a page on the dashboard, and a request helper that sends CSRF.
export const joinDemoProject = async (browser, ownerPage, account) => {
  const invitation = await withService(ownerPage, service => service.createInvitation('member'));
  const origin = new URL(ownerPage.url()).origin;
  const context = await browser.newContext();
  const registered = await context.request.post(`${origin}/api/v1/auth/register`, {
    data: {
      username: account.username,
      email: account.email,
      display_name: account.name,
      password: account.password
    }
  });
  if (registered.status() !== 201) throw new Error(`Register: HTTP ${registered.status()}`);
  const headers = { 'X-BL-CSRF': (await registered.json()).csrf_token };
  const accepted = await context.request.post(
    `${origin}/api/v1/auth/invitations/${invitation.token}/accept`,
    { headers }
  );
  if (accepted.status() !== 200) throw new Error(`Accept invitation: HTTP ${accepted.status()}`);
  const api = (method, path, data) => context.request.fetch(
    `${origin}/api/v1/projects/demo-shop${path}`,
    { method, headers, data }
  );
  return { api, context, origin, page: await context.newPage() };
};

// A throwaway account for one run. Its membership is removed again at the end of
// the test; the account itself stays behind in the local database.
export const throwawayAccount = () => {
  const suffix = randomBytes(4).toString('hex');
  return {
    name: `E2E Member ${suffix}`,
    username: `e2e-${suffix}`,
    email: `e2e-${suffix}@example.test`,
    password: randomBytes(12).toString('hex')
  };
};

export const fetchReplay = async sessionId => {
  const response = await apiFetch(DEFAULTS.api, `/api/v1/projects/demo-shop/sessions/${sessionId}/replay`);
  if (!response.ok) throw new Error(`Replay ${sessionId}: HTTP ${response.status}`);
  return response.text();
};

// What a recording is made of, independent of timing and node ids: event kinds,
// incremental sources, the pages visited and the interactions in order.
// Every string in a stored replay (keys and values), joined. Typed text can only
// leak through strings; numbers such as timestamps are left out so a secret's
// digits cannot match a millisecond timestamp by chance.
export const recordedText = replay => {
  const strings = [];
  const walk = value => {
    if (typeof value === 'string') strings.push(value);
    else if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === 'object') {
      Object.entries(value).forEach(([key, item]) => { strings.push(key); walk(item); });
    }
  };
  walk(replay);
  return strings.join('|');
};

export const recordingShape = events => {
  const kinds = new Set();
  const sources = new Set();
  const pages = [];
  const interactions = [];
  events.forEach(event => {
    // DomContentLoaded/Load (0/1) only appear when recording starts before the
    // page finishes loading, which depends on when the loader runs, not on the format.
    if (event.type !== 0 && event.type !== 1) kinds.add(event.type);
    if (event.type === 3) sources.add(event.data.source);
    if (event.type === 4) pages.push(new URL(event.data.href).pathname);
    if (event.type === 5 && event.data.tag === 'bl.interaction') {
      interactions.push(`${event.data.payload.type} ${event.data.payload.selector}`);
    }
  });
  return {
    kinds: [...kinds].sort(), sources: [...sources].sort(), pages, interactions
  };
};

// Console errors worth failing on: not failed requests the dashboard expects (a 401
// before sign-in, a 404 for a session that is not in review yet) or React's
// defaultProps deprecation notice.
export const watchConsoleErrors = page => {
  const errors = [];
  page.on('pageerror', error => errors.push(`pageerror: ${error.message}`));
  page.on('console', message => {
    const text = message.text();
    if (message.type() !== 'error') return;
    if (text.includes('defaultProps') || text.includes('Failed to load resource')) return;
    errors.push(text.slice(0, 300));
  });
  return errors;
};
