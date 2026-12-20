// Signed-in calls to the dashboard API for scripts and tests. The API answers
// 401 without a sign-in; ingest (/ingest/v1) needs none and does not use this.
//
// Env: BL_USERNAME, BL_PASSWORD (defaults: the demo reviewer `python -m app.seed`
// creates in development; see backend/app/config.py).
export const CREDENTIALS = {
  username: process.env.BL_USERNAME || 'demo-reviewer',
  password: process.env.BL_PASSWORD || 'behaviorlens-demo'
};

const sessions = new Map();

const signIn = async (api, credentials) => {
  let response;
  try {
    response = await fetch(`${api}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(credentials)
    });
  } catch (error) {
    throw new Error(`The API is not reachable at ${api} (${error.message}).`);
  }
  if (!response.ok) {
    throw new Error(
      `Could not sign in to ${api} as ${credentials.username} (HTTP ${response.status}). `
      + 'Set BL_USERNAME and BL_PASSWORD, or create the demo reviewer with: python -m app.seed'
    );
  }
  const { csrf_token: csrf } = await response.json();
  const cookie = response.headers.getSetCookie().map(value => value.split(';')[0]).join('; ');
  return { cookie, csrf };
};

// fetch() against the API, signed in once per API origin and account. `path` starts
// with /api/v1.
export const apiFetch = async (api, path, init = {}, credentials = CREDENTIALS) => {
  const account = `${api} ${credentials.username}`;
  if (!sessions.has(account)) {
    sessions.set(account, signIn(api, credentials).catch(error => {
      sessions.delete(account);
      throw error;
    }));
  }
  const { cookie, csrf } = await sessions.get(account);
  return fetch(`${api}${path}`, {
    ...init,
    headers: { ...init.headers, Cookie: cookie, 'X-BL-CSRF': csrf }
  });
};
