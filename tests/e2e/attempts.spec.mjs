import { randomBytes } from 'node:crypto';
import { chromium, expect, test } from '@playwright/test';
import { attachRecorder } from '@behaviorlens/recorder/node';
import { apiFetch } from '../../scripts/api-session.mjs';
import { fillCheckout, JOURNEYS } from '../../scripts/journeys.mjs';
import { DEFAULTS, recordHumanVisit, waitForSession } from '../../scripts/run-journey.mjs';
import { fetchReplay } from './helpers.mjs';

let browser;

test.beforeAll(async () => {
  browser = await chromium.launch();
});

test.afterAll(async () => {
  await browser.close();
});

const send = async (method, path, body) => {
  const response = await apiFetch(DEFAULTS.api, `/api/v1/projects${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  expect(response.ok, `${method} ${path}: ${response.status}`).toBe(true);
  return response.status === 204 ? null : response.json();
};

const customEvents = (events, tag) => events
  .filter(event => event.type === 5 && event.data.tag === tag)
  .map(event => event.data.payload);

const openCheckoutWithLamp = async page => {
  await page.getByTestId('add-to-cart').click();
  await page.getByTestId('go-to-cart').click();
  await page.getByTestId('checkout-button').click();
};

test('two attempts in one session are graded apart, and again when the task changes', async () => {
  // The worker looks for attempts to grade again once a minute.
  test.setTimeout(180_000);
  // A project of its own: a task with attempts cannot be deleted, a project can.
  const name = `E2E attempts ${randomBytes(4).toString('hex')}`;
  const project = await send('POST', '', { name, site_url: DEFAULTS.site });
  const base = `/${project.slug}`;
  const context = await browser.newContext();
  try {
    const task = await send('POST', `${base}/tasks`, {
      title: 'Buy the desk lamp',
      instructions: 'Order the desk lamp.',
      start_url: `${DEFAULTS.site}/products/p9`,
      success_criteria: {
        rule: {
          type: 'custom_event',
          name: 'order_placed',
          properties: [{ name: 'product_ids', match: 'contains', value: 'p9' }]
        }
      }
    });
    const recording = await attachRecorder(context, {
      apiUrl: DEFAULTS.api, projectKey: project.ingest_key, runId: 'e2e-attempts'
    });
    const page = await context.newPage();
    await page.goto(task.start_url);

    const first = await recording.startAttempt(page, task.id, { variant: 'baseline' });
    await openCheckoutWithLamp(page);
    await page.getByTestId('place-order').click();
    await expect(page.getByTestId('error-email')).toBeVisible();
    await fillCheckout(page);
    await page.getByTestId('place-order').click();
    await page.waitForURL(/\/order\//);
    await recording.endAttempt(page, 'done');

    const second = await recording.startAttempt(page, task.id);
    await page.goto(task.start_url);
    await openCheckoutWithLamp(page);
    await recording.endAttempt(page, 'gave_up');
    await recording.stop(page);

    const [sessionId] = recording.sessionIds();
    const attempts = async () => (
      await (await apiFetch(DEFAULTS.api, `/api/v1/projects${base}/attempts?session_id=${sessionId}`)).json()
    ).items;
    const items = await attempts();
    expect(items.map(item => [item.id, item.end_reason, item.task_version, item.variant])).toEqual([
      [second, 'gave_up', 1, null], [first, 'done', 1, 'baseline']
    ]);
    const results = async () => (await attempts())
      .map(({ evaluation }) => evaluation && [evaluation.outcome, evaluation.reason, evaluation.task_version]);
    await expect.poll(results, { timeout: 30_000 }).toEqual([
      ['failure', 'gave_up', 1], ['success', 'criteria_met', 1]
    ]);

    await waitForSession(sessionId, { project: project.slug });
    const response = await apiFetch(DEFAULTS.api, `/api/v1/projects${base}/sessions/${sessionId}/replay`);
    const { events } = await response.json();
    // One order, although the form was submitted twice, recorded inside the first attempt.
    expect(customEvents(events, 'bl.track')).toEqual([
      { name: 'order_placed', properties: { product_ids: ['p9'], item_count: 1, total: 55 } }
    ]);
    const order = events.findIndex(event => event.data?.tag === 'bl.track');
    const marks = events.flatMap((event, index) => (/^bl\.task\./.test(event.data?.tag) ? [index] : []));
    expect(marks).toHaveLength(4);
    expect(order).toBeGreaterThan(marks[0]);
    expect(order).toBeLessThan(marks[1]);

    // The result points at the order in the replay.
    const { evaluation } = (await attempts())[1];
    expect(evaluation.checks).toHaveLength(1);
    expect(evaluation.checks[0].evidence.replay_time_ms).toBe(events[order].timestamp - events[0].timestamp);

    // Opening the cart is now enough, which both attempts did.
    await send('PUT', `${base}/tasks/${task.id}`, {
      title: task.title,
      instructions: task.instructions,
      start_url: task.start_url,
      success_criteria: { rule: { type: 'url_matches', part: 'path', match: 'equals', value: '/cart' } }
    });
    await expect.poll(results, { timeout: 90_000, intervals: [2000] }).toEqual([
      ['success', 'criteria_met', 2], ['success', 'criteria_met', 2]
    ]);
    const history = await apiFetch(DEFAULTS.api, `/api/v1/projects${base}/attempts/${second}/evaluations`);
    expect((await history.json()).items.map(item => item.outcome)).toEqual(['success', 'failure']);
  } finally {
    await context.close();
    await send('DELETE', base, { name });
  }
});

test('a person\'s order is reported by the shop too', async () => {
  const { sessionId } = await recordHumanVisit(browser, JOURNEYS[0]);
  await waitForSession(sessionId);
  const { events } = JSON.parse(await fetchReplay(sessionId));
  const orders = customEvents(events, 'bl.track');
  expect(orders).toHaveLength(1);
  expect(orders[0].name).toBe('order_placed');
  expect(orders[0].properties.product_ids.length).toBeGreaterThan(0);
});
