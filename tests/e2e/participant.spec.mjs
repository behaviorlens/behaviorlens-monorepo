// A study participant's visit, from the link to the graded attempts, in a real browser
// with no account.
import { randomBytes } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { fillCheckout } from '../../scripts/journeys.mjs';
import { DEFAULTS } from '../../scripts/run-journey.mjs';
import { recordedText } from './helpers.mjs';
import {
  callProjects as call, panelText, pressInPanel, recordInto
} from './studyHelpers.mjs';

const CONSENT = 'Your visit to the shop is recorded for this study.';

// A study of one task in `project`, open to take part in.
const openStudy = async project => {
  const base = `/${project.slug}`;
  const task = await call('POST', `${base}/tasks`, {
    title: 'Order something',
    instructions: 'Instructions for: ordering',
    start_url: `${DEFAULTS.site}/products/p9`,
    success_criteria: { rule: { type: 'custom_event', name: 'order_placed' } }
  });
  const body = { name: 'Study', consent_text: CONSENT, task_ids: [task.id] };
  const study = await call('POST', `${base}/studies`, body);
  await call('PUT', `${base}/studies/${study.id}`, { ...body, status: 'open' });
  return { study, task };
};

// One joined and started without its study page: the address its participant opens.
const startedTask = async project => {
  const { study, task } = await openStudy(project);
  const link = `${DEFAULTS.api}/api/v1/study-links/${study.link_token}`;
  const send = async (path, data, headers = {}) => (await fetch(`${link}${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(data)
  })).json();
  const { consent_version } = await (await fetch(link)).json();
  const { participant_token } = await send('/participants', { consent_version });
  const { start_url } = await send('/attempts', { task_id: task.id }, { 'X-BL-Participant': participant_token });
  return start_url;
};

const uploadsOf = page => {
  const uploads = [];
  page.on('request', request => { if (/\/events$/.test(request.url())) uploads.push(request.url()); });
  return uploads;
};

test('nothing is recorded outside a task, even when a page is left early or storage is blocked', async ({ browser }) => {
  const name = `E2E study ${randomBytes(4).toString('hex')}`;
  const project = await call('POST', '', { name, site_url: DEFAULTS.site });
  const contexts = [];
  const open = async prepare => {
    const context = await browser.newContext();
    contexts.push(context);
    await recordInto(context, project.ingest_key);
    await prepare(context);
    const page = await context.newPage();
    const uploads = uploadsOf(page);
    await page.goto(await startedTask(project), { waitUntil: 'commit' });
    return { page, uploads };
  };
  const useTheShop = async page => {
    await page.getByTestId('add-to-cart').click();
    await page.waitForTimeout(6000);
  };
  try {
    // Reloaded while the code is exchanged, which is out of the address by then.
    const early = await open(context => context.route('**/attempts/redeem', () => {}));
    await expect.poll(() => early.page.url()).not.toContain('bl_code');
    await early.page.reload();
    await expect.poll(() => panelText(early.page)).toContain('could not be opened');
    await useTheShop(early.page);
    expect(early.uploads).toEqual([]);

    const blocked = await open(context => context.addInitScript(() => {
      Object.defineProperty(window, 'sessionStorage', { get() { throw new DOMException('blocked', 'SecurityError'); } });
    }));
    await expect.poll(() => panelText(blocked.page)).toContain('this browser blocks');
    await blocked.page.reload();
    await useTheShop(blocked.page);
    expect(blocked.uploads).toEqual([]);

    // Full storage can still be read, so the next page finds no mark in it.
    const full = await open(context => context.addInitScript(() => {
      const write = Storage.prototype.setItem;
      Storage.prototype.setItem = function setItem(key, value) {
        if (key.startsWith('bl:')) throw new DOMException('full', 'QuotaExceededError');
        write.call(this, key, value);
      };
    }));
    await expect.poll(() => panelText(full.page)).toContain('has no room for');
    await full.page.reload();
    await useTheShop(full.page);
    expect(full.uploads).toEqual([]);
  } finally {
    await Promise.all(contexts.map(context => context.close()));
    await call('DELETE', `/${project.slug}`, { name });
  }
});

test('an order lost after a tab switch is not taken for someone who left', async ({ browser }) => {
  const name = `E2E study ${randomBytes(4).toString('hex')}`;
  const project = await call('POST', '', { name, site_url: DEFAULTS.site });
  const base = `/${project.slug}`;
  const context = await browser.newContext();
  try {
    await recordInto(context, project.ingest_key);
    const page = await context.newPage();
    const uploads = uploadsOf(page);
    await page.goto(await startedTask(project));
    await expect.poll(() => panelText(page)).toContain('Instructions for:');
    await page.getByTestId('add-to-cart').click();
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
      delete document.visibilityState;
    });
    await expect.poll(() => uploads.length).toBeGreaterThan(1);
    await page.waitForTimeout(1000);
    // Back on the page, but nothing gets through any more.
    await page.evaluate(() => {
      document.dispatchEvent(new Event('visibilitychange'));
      window.fetch = () => Promise.reject(new TypeError('offline'));
    });
    await page.getByTestId('nav-cart').click();
    await page.getByTestId('checkout-button').click();
    await fillCheckout(page);
    await page.getByTestId('place-order').click();
    await page.waitForURL(/\/order\//);
    await page.close({ runBeforeUnload: true });

    const attempt = async () => (await call('GET', `${base}/attempts`)).items[0];
    const { session_id: session } = await attempt();
    await fetch(`${DEFAULTS.api}/ingest/v1/sessions/${session}/end`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: project.ingest_key })
    });
    await expect.poll(async () => (await attempt()).evaluation?.reason, { timeout: 30_000 }).toBe('recording_incomplete');
    expect((await attempt()).evaluation).toMatchObject({ outcome: 'inconclusive', recording_complete: false });
  } finally {
    await context.close();
    await call('DELETE', base, { name });
  }
});

test('closing the tab counts as leaving, but a reload whose uploads were lost does not', async ({ browser }) => {
  const name = `E2E study ${randomBytes(4).toString('hex')}`;
  const project = await call('POST', '', { name, site_url: DEFAULTS.site });
  const base = `/${project.slug}`;
  const context = await browser.newContext();
  // Opens a task from its study page, then `visit`s the shop and closes the tab.
  const outcomeOf = async visit => {
    const { study } = await openStudy(project);
    const page = await context.newPage();
    await page.goto(`/study/${study.link_token}`);
    await page.getByRole('button', { name: 'I agree and want to take part' }).click();
    const [shop] = await Promise.all([
      context.waitForEvent('page'), page.getByRole('button', { name: 'Start task' }).click()
    ]);
    await expect.poll(() => panelText(shop)).toContain('Instructions for:');
    const attempt = async () => (await call('GET', `${base}/attempts?study_id=${study.id}`)).items[0];
    await expect.poll(async () => (await attempt()).session_id).toBeTruthy();
    await visit(shop);
    await Promise.all([
      page.waitForResponse(response => response.url().endsWith('/tab-closed') && response.status() === 204),
      shop.close({ runBeforeUnload: true })
    ]);
    const { session_id: session } = await attempt();
    await fetch(`${DEFAULTS.api}/ingest/v1/sessions/${session}/end`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: project.ingest_key })
    });
    await expect.poll(async () => (await attempt()).evaluation, { timeout: 30_000 }).toBeTruthy();
    const { evaluation } = await attempt();
    return [evaluation.outcome, evaluation.reason, evaluation.recording_complete];
  };
  try {
    await recordInto(context, project.ingest_key);
    expect(await outcomeOf(async shop => {
      await shop.getByTestId('add-to-cart').click();
      await shop.reload();
      await expect.poll(() => panelText(shop)).toContain('Instructions for:');
      await shop.waitForTimeout(1000);
    })).toEqual(['failure', 'abandoned', true]);

    expect(await outcomeOf(async shop => {
      // Nothing gets through from the moment the next page opens.
      await shop.addInitScript(() => { window.fetch = () => Promise.reject(new TypeError('offline')); });
      await shop.reload();
      await expect.poll(() => panelText(shop)).toContain('Instructions for:');
      await shop.getByTestId('add-to-cart').click();
      await shop.getByTestId('nav-cart').click();
      await shop.getByTestId('checkout-button').click();
      await fillCheckout(shop);
      await shop.getByTestId('place-order').click();
      await shop.waitForURL(/\/order\//);
    })).toEqual(['inconclusive', 'recording_incomplete', false]);
  } finally {
    await context.close();
    await call('DELETE', base, { name });
  }
});

test('a participant agrees, does two tasks, and leaves a clean recording behind', async ({ browser }) => {
  const name = `E2E study ${randomBytes(4).toString('hex')}`;
  const project = await call('POST', '', { name, site_url: DEFAULTS.site });
  const base = `/${project.slug}`;
  const context = await browser.newContext();
  try {
    const taskBody = (title, defect, rule) => ({
      title, instructions: `Instructions for: ${title}`, start_url: `${DEFAULTS.site}/?defect=${defect}#top`, success_criteria: { rule }
    });
    const taskFor = (...task) => call('POST', `${base}/tasks`, taskBody(...task));
    const buy = await taskFor('Buy the desk lamp', 'silent-search', {
      type: 'custom_event', name: 'order_placed', properties: [{ name: 'product_ids', match: 'contains', value: 'p9' }]
    });
    const findRule = { type: 'url_matches', part: 'path', match: 'equals', value: '/products/none' };
    const find = await taskFor('Find the umbrella', 'none', findRule);
    const study = await call('POST', `${base}/studies`, { name: 'Shop study', consent_text: CONSENT, task_ids: [buy.id, find.id] });
    await call('PUT', `${base}/studies/${study.id}`, { name: study.name, consent_text: CONSENT, task_ids: study.task_ids, status: 'open' });

    // The shop records into this project instead of the demo one.
    await recordInto(context, project.ingest_key);
    const codes = [];
    context.on('request', request => {
      const code = new URL(request.url()).searchParams.get('bl_code');
      if (code) codes.push({ code, referrer: request.headers().referer });
    });

    const page = await context.newPage();
    await page.goto(`/study/${study.link_token}`);
    await expect(page.getByText(CONSENT)).toBeVisible();
    await page.getByRole('button', { name: 'I agree and want to take part' }).click();
    const openTask = async () => {
      const [shop] = await Promise.all([
        context.waitForEvent('page'), page.getByRole('button', { name: 'Start task' }).click()
      ]);
      await expect.poll(() => panelText(shop)).toContain('Instructions for:');
      return shop;
    };

    const shop = await openTask();
    expect(new URL(shop.url()).search + new URL(shop.url()).hash).toBe('?defect=silent-search#top');
    expect(await shop.evaluate(() => [document.referrer, window.opener])).toEqual(['', null]);
    await shop.getByTestId('nav-category-desk').click();
    await shop.getByTestId('product-link-p9').click();
    await shop.getByTestId('add-to-cart').click();
    // The task is still there after a page load.
    await shop.reload();
    await expect.poll(() => panelText(shop)).toContain('Buy the desk lamp');
    await shop.getByTestId('nav-cart').click();
    await pressInPanel(shop, 'Hide');
    await shop.getByTestId('checkout-button').click();
    await fillCheckout(shop);
    await shop.getByTestId('place-order').click();
    await shop.waitForURL(/\/order\//);
    await pressInPanel(shop, 'Show');
    await pressInPanel(shop, 'I’m done');
    await expect.poll(() => panelText(shop)).toContain('your recording is saved');

    // The task is over, so nothing more is recorded in this tab, whatever page it opens.
    const uploads = [];
    const note = request => { if (/\/events$/.test(request.url())) uploads.push(request.url()); };
    shop.on('request', note);
    await shop.reload();
    await shop.getByTestId('nav-category-desk').click();
    await shop.waitForTimeout(6000);
    expect(uploads).toEqual([]);
    expect(await panelText(shop)).toBe('');
    await shop.close();

    // An edit while people take part does not reach them.
    await call('PUT', `${base}/tasks/${find.id}`, {
      ...taskBody('Renamed', 'none', findRule), instructions: 'Changed.', start_url: 'http://elsewhere.test/'
    });

    await expect(page.getByText('Task 2 of 2')).toBeVisible();
    const second = await openTask();
    await second.getByTestId('nav-category-outdoor').click();
    await pressInPanel(second, 'Give up');
    await expect.poll(() => panelText(second)).toContain('your recording is saved');
    await second.close();
    await expect(page.getByText('That was everything')).toBeVisible();

    const attempts = async () => (await call('GET', `${base}/attempts?study_id=${study.id}`)).items;
    await expect.poll(async () => (await attempts()).map(item => [
      item.task_id, item.end_reason, item.evaluation?.outcome, item.evaluation?.recording_complete, item.variant
    ]), { timeout: 30_000 }).toEqual([
      [find.id, 'gave_up', 'failure', true, null],
      [buy.id, 'done', 'success', true, 'silent-search']
    ]);
    const [last, first] = await attempts();
    expect(first.participant_id).toBe(last.participant_id);
    expect(first.session_id).not.toBe(last.session_id);
    // Graded by the version it ran under and by the edited one.
    expect(last.task_version).toBe(1);
    const history = await call('GET', `${base}/attempts/${last.id}/evaluations`);
    expect(history.items.map(item => item.task_version)).toEqual([2, 1]);

    // Neither the study's secrets nor the panel are in the recording.
    const replay = await call('GET', `${base}/sessions/${first.session_id}/replay`);
    const recorded = recordedText(JSON.stringify(replay));
    const participantToken = await page.evaluate(() => Object.entries(sessionStorage).find(([key]) => key.startsWith('bl:participant:'))[1]);
    expect(codes).toHaveLength(2);
    codes.forEach(({ referrer }) => expect(referrer).toBeUndefined());
    for (const secret of [study.link_token, participantToken, codes[0].code, 'bl_code', 'Instructions for:', 'Give up']) {
      expect(recorded, secret).not.toContain(secret);
    }
    const clicked = replay.events.filter(event => event.data?.tag === 'bl.interaction' && event.data.payload.type === 'click');
    expect(clicked.length).toBeGreaterThan(5);
    expect(clicked.every(event => event.data.payload.testId)).toBe(true);
    // rrweb's own clicks (incremental, mouse interaction, click) are the same ones.
    const rrwebClicks = replay.events.filter(event => event.type === 3 && event.data.source === 2 && event.data.type === 2);
    expect(rrwebClicks).toHaveLength(clicked.length);

    // A used code opens nothing, and the visit says so.
    const again = await context.newPage();
    await again.goto(`${DEFAULTS.site}/?bl_code=${codes[0].code}`);
    await expect.poll(() => panelText(again)).toContain('could not be opened');
  } finally {
    await context.close();
    await call('DELETE', base, { name });
  }
});
