// A visitor who struggles, recorded in a real browser: the signals the API then gives.
import { expect, test } from '@playwright/test';
import { apiFetch } from '../../scripts/api-session.mjs';
import { DEFAULTS, waitForSession } from '../../scripts/run-journey.mjs';
import { fetchReplay } from './helpers.mjs';

const signalsOf = async sessionId => {
  const response = await apiFetch(DEFAULTS.api, `/api/v1/projects/demo-shop/sessions/${sessionId}/signals`);
  expect(response.status).toBe(200);
  return response.json();
};

test('a frustrated visit gives signals that point at what was recorded', async ({ browser }) => {
  const context = await browser.newContext();
  // Another tab stays open: closing the last one ends the browser, and with it the upload
  // of what was recorded last.
  await context.newPage();
  const page = await context.newPage();
  await page.goto(`${DEFAULTS.site}/`);
  await page.waitForFunction(() => window.BehaviorLens?.getSessionId?.());
  const sessionId = await page.evaluate(() => window.BehaviorLens.getSessionId());
  await page.waitForTimeout(1500);

  // The heading does nothing, however often it is clicked.
  const heading = page.getByRole('heading', { name: 'Simple things, made well.' });
  for (let count = 0; count < 4; count += 1) {
    await heading.click();
    await page.waitForTimeout(100);
  }
  await page.waitForTimeout(2000);
  // These all do something: a field, a link, a button and the way back.
  await page.getByTestId('search-input').click();
  await page.waitForTimeout(1500);
  await page.getByTestId('nav-category-desk').click();
  await page.getByTestId('product-link-p9').click();
  await page.getByTestId('add-to-cart').click();
  await page.waitForTimeout(1500);
  await page.goBack();
  await page.waitForTimeout(1000);
  const closed = page.waitForEvent('close');
  await page.close({ runBeforeUnload: true });
  await closed;

  await waitForSession(sessionId, { state: null });
  // The last batch has the way back to the list. (The first time there can lack a page event
  // of its own: the recorder waits 50 ms, and the click on a product may come sooner.)
  await expect.poll(async () => {
    const { events } = JSON.parse(await fetchReplay(sessionId));
    const pages = events.filter(event => event.type === 4).map(event => event.data.href);
    return pages.some(href => href.endsWith('/p9')) && pages.at(-1).endsWith('category=desk');
  }).toBe(true);
  await context.close();
  await apiFetch(DEFAULTS.api, `/ingest/v1/sessions/${sessionId}/end`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key: DEFAULTS.key })
  });
  await expect.poll(async () => (await signalsOf(sessionId)).ready, { timeout: 90_000 }).toBe(true);
  const { items } = await signalsOf(sessionId);
  expect(items.map(item => [item.kind, item.count, new URL(item.page_url).pathname + new URL(item.page_url).search])).toEqual([
    ['dead_click', 4, '/'],
    ['rage_click', 4, '/'],
    ['backtrack', 1, '/products?category=desk'],
    ['quick_exit', 1, '/products?category=desk']
  ]);
  for (const item of items) {
    expect(item.events.length).toBeGreaterThan(0);
    expect(item.attempt_id).toBeNull();
  }
  expect(items[0].events.map(event => event.timestamp_ms)).toEqual(items[1].events.map(event => event.timestamp_ms));
});
