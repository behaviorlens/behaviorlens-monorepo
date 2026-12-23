// Demo Shop participant recordings. The recorder supplies the evidence and the worker
// grades it. Expected reasons below are checks on the results, never written to the API.
//
// Usage: npm run seed:showcase   (stack: docker compose --profile demo up)
// Env:   as for seed-sessions.mjs; the notes also need the seeded teammate demo-member
import { chromium } from 'playwright';
import { PROJECT, checkDemoShop, runVisits } from './demo-shop.mjs';
import { participants } from './study-journeys.mjs';
import { apiFetch, CREDENTIALS } from './api-session.mjs';
import {
  byTestId, click, pause, type
} from './journeys.mjs';
import { DEFAULTS, waitForSession } from './run-journey.mjs';

const WEB_URL = (process.env.BL_WEB_URL || 'http://localhost:5173').replace(/\/$/, '');
const TEAMMATE = { username: 'demo-member', password: CREDENTIALS.password };
const VISITOR = 'Casey Morgan';
// Lower than the other journeys' window, so pages are worth scrolling.
const VIEWPORT = { width: 1280, height: 600 };

// Wheels in small steps, as a person does, and rests for `rest` ms.
const scrollBy = async (page, distance, rest = 800) => {
  const step = Math.sign(distance) * 60;
  for (let moved = 0; Math.abs(moved) < Math.abs(distance); moved += step) {
    await page.mouse.wheel(0, step);
    await pause(45);
  }
  await pause(rest);
};

// Scrolls until the element is comfortably inside the window, then clicks it.
const findAndClick = async (page, selector, options) => {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const box = await page.locator(selector).first().boundingBox();
    if (!box) throw new Error(`Not on the page: ${selector}`);
    const middle = box.y + box.height / 2;
    if (middle > 60 && middle < VIEWPORT.height - 60) break;
    const before = await page.evaluate(() => window.scrollY);
    await page.mouse.wheel(0, middle >= VIEWPORT.height - 60 ? 60 : -60);
    await pause(50);
    if (await page.evaluate(() => window.scrollY) === before) break;
  }
  await click(page, selector, options);
};

// The task panel sits inside a closed shadow root; CDP lets Playwright inspect and click it.
const panelNodes = async page => {
  const client = await page.context().newCDPSession(page);
  const { root } = await client.send('DOM.getDocument', { depth: -1, pierce: true });
  const all = node => [node, ...[...(node.children || []), ...(node.shadowRoots || [])].flatMap(all)];
  const host = all(root).find(node => node.attributes?.includes('data-bl-task-panel'));
  const text = node => (node.nodeType === 3 ? node.nodeValue : (node.children || []).map(text).join(' '));
  return { client, text, nodes: host ? all(host.shadowRoots[0]) : [] };
};

const panelText = async page => {
  const { client, nodes, text } = await panelNodes(page);
  await client.detach();
  const section = nodes.find(node => node.nodeName === 'SECTION');
  return section ? text(section) : '';
};

const waitForPanelText = async (page, expected, timeoutMs = 20000) => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const current = await panelText(page).catch(() => '');
    if (current.includes(expected)) return;
    await pause(250);
  }
  throw new Error(`Task panel did not show "${expected}" within ${timeoutMs} ms`);
};

const pressInPanel = async (page, label) => {
  const { client, nodes, text } = await panelNodes(page);
  const button = nodes.find(node => node.nodeName === 'BUTTON' && text(node).trim() === label);
  if (!button) throw new Error(`Task panel button not found: ${label}`);
  const { model } = await client.send('DOM.getBoxModel', { backendNodeId: button.backendNodeId });
  await client.detach();
  const [left, top, , , right, bottom] = model.content;
  await page.mouse.click((left + right) / 2, (top + bottom) / 2);
};

const DETAILS = {
  fullName: VISITOR,
  email: 'casey.morgan@example.com',
  address: '48 Example Avenue',
  city: 'Dublin',
  cardNumber: '4242 4242 4242 4242'
};

const fillDetails = async (page, overrides) => {
  for (const [field, value] of Object.entries({ ...DETAILS, ...overrides })) {
    await findAndClick(page, byTestId(`checkout-${field}`));
    await page.keyboard.type(value, { delay: 60 });
    await pause(300);
  }
};

const correct = async (page, field) => {
  await findAndClick(page, byTestId(`checkout-${field}`));
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type(DETAILS[field], { delay: 60 });
  await pause(300);
};

const runShowcaseVisit = async (page, mark) => {
  // Home: a look down the page and back.
  await scrollBy(page, 360, 1500);
  await scrollBy(page, -360, 600);

  // Defect silent-search: search is case-sensitive, and no product's text has "desk lamp"
  // in lower case, so the page is empty and says nothing.
  await type(page, 'search-input', 'desk lamp');
  await click(page, byTestId('search-submit'));
  await pause(1500);
  if (await page.locator(byTestId('product-results')).count()) {
    throw new Error('The search found products; the showcase needs it to come up empty.');
  }
  mark('emptySearch');
  await click(page, byTestId('search-submit'), { times: 5 });
  await pause(1800);

  // The full catalogue: a quick pass, a long look at the third row, then back up.
  await click(page, byTestId('nav-all'));
  await pause(1500);
  await scrollBy(page, 240, 1500);
  await scrollBy(page, 480, 3500);
  mark('catalogue');
  await scrollBy(page, -300, 2000);
  // There it is: the lamp the search did not find.
  await findAndClick(page, byTestId('product-link-p9'));
  await pause(1000);

  // The product picture looks zoomable but does nothing (dead clicks).
  await click(page, '.product-swatch.large');
  await pause(1300);
  await click(page, '.product-swatch.large');
  await pause(900);
  await click(page, byTestId('add-to-cart'));
  await pause(700);

  await click(page, byTestId('nav-category-kitchen'));
  await pause(1200);
  await findAndClick(page, byTestId('product-link-p2'));
  await pause(900);
  await click(page, byTestId('add-to-cart'));
  await pause(600);
  await click(page, byTestId('go-to-cart'));
  await pause(1200);

  // Defect hidden-checkout: the visitor expects the total to lead on, then stops.
  await click(page, byTestId('increase-p2'));
  await click(page, byTestId('decrease-p2'));
  mark('hiddenCheckout');
  await findAndClick(page, byTestId('cart-total'), { times: 5 });
  await pause(13000);
  await findAndClick(page, byTestId('checkout-button'));
  await pause(800);

  // A rejected form, then a corrected one.
  await fillDetails(page, { email: 'casey.morgan', cardNumber: '4242' });
  await findAndClick(page, byTestId('place-order'));
  mark('formErrors');
  await pause(2200);
  await correct(page, 'email');
  await correct(page, 'cardNumber');
  await findAndClick(page, byTestId('place-order'));
  await page.locator(byTestId('order-confirmation')).waitFor();
  mark('ordered');
  await pause(2500);
};

// A shorter second attempt that struggles on empty search and gives up,
// so the study results table shows both Success and Failure rows.
const runGiveUpVisit = async page => {
  await pause(800);
  await type(page, 'search-input', 'desk lamp');
  await click(page, byTestId('search-submit'));
  await pause(1200);
  await click(page, byTestId('search-submit'), { times: 5 });
  await pause(1500);
};

const call = async (method, path, body, credentials) => {
  const response = await apiFetch(DEFAULTS.api, `${PROJECT}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body)
  }, credentials);
  if (!response.ok) {
    throw new Error(`${method} ${path}: HTTP ${response.status} ${await response.text()}`);
  }
  return response.json();
};

const callStudyLink = async (method, token, path, body, participantToken) => {
  const response = await fetch(`${DEFAULTS.api}/api/v1/study-links/${token}${path}`, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(participantToken ? { 'X-BL-Participant': participantToken } : {})
    },
    body: body && JSON.stringify(body)
  });
  if (!response.ok) {
    throw new Error(`${method} study link ${path}: HTTP ${response.status}`);
  }
  return response.status === 204 ? null : response.json();
};

const criteria = rule => ({ schema_version: 1, rule });

const ensureTasks = async () => {
  const existing = (await call('GET', '/tasks?limit=100')).items || [];
  const byTitle = new Map(existing.map(task => [task.title, task]));

  const ensure = async (definition, v2Update = null) => {
    const found = byTitle.get(definition.title);
    if (found) return found;
    let task = await call('POST', '/tasks', definition);
    if (v2Update) {
      task = await call('PUT', `/tasks/${task.id}`, { ...definition, ...v2Update });
    }
    byTitle.set(task.title, task);
    return task;
  };

  const buyLamp = await ensure(
    {
      title: 'Buy the desk lamp',
      instructions: 'Find the desk lamp in the shop and complete the checkout order.',
      start_url: `${DEFAULTS.site}/?defect=silent-search,hidden-checkout`,
      success_criteria: criteria({
        type: 'url_matches', part: 'path', match: 'starts_with', value: '/order/'
      }),
      failure_criteria: null,
      time_limit_seconds: 300
    },
    // Saving a second version gives the Versions accordion two entries right away.
    {
      success_criteria: criteria({
        type: 'all',
        rules: [
          {
            type: 'custom_event',
            name: 'order_placed',
            properties: [{ name: 'product_ids', match: 'contains', value: 'p9' }]
          },
          {
            type: 'url_matches', part: 'path', match: 'starts_with', value: '/order/'
          }
        ]
      }),
      failure_criteria: criteria({
        type: 'custom_event',
        name: 'order_placed',
        properties: [{ name: 'product_ids', match: 'contains', value: 'p1' }]
      })
    }
  );

  const addLampToCart = await ensure({
    title: 'Add the desk lamp to the cart',
    instructions: 'Open the desk lamp product page and add it to your shopping cart.',
    start_url: `${DEFAULTS.site}/`,
    success_criteria: criteria({
      type: 'all',
      rules: [
        { type: 'url_matches', part: 'path', match: 'equals', value: '/products/p9' },
        { type: 'interaction_occurred', interaction: 'click', selector: '[data-testid="add-to-cart"]' }
      ]
    }),
    failure_criteria: null,
    time_limit_seconds: 180
  });

  const baseline = await ensure({
    title: 'Buy the desk lamp on the standard storefront',
    instructions: buyLamp.instructions,
    start_url: `${DEFAULTS.site}/`,
    success_criteria: buyLamp.success_criteria,
    failure_criteria: buyLamp.failure_criteria,
    time_limit_seconds: buyLamp.time_limit_seconds
  });

  const findOutdoor = await ensure({
    title: 'Find the outdoor products',
    instructions: 'Browse to the Outdoor category in the catalog.',
    start_url: `${DEFAULTS.site}/`,
    success_criteria: criteria({
      type: 'url_matches', part: 'url', match: 'contains', value: 'category=outdoor'
    }),
    failure_criteria: null,
    time_limit_seconds: 120
  });

  const buyTwoItems = await ensure({
    title: 'Order at least two items',
    instructions: 'Add two items to your cart and place one combined order.',
    start_url: `${DEFAULTS.site}/`,
    success_criteria: criteria({
      type: 'custom_event',
      name: 'order_placed',
      properties: [{ name: 'item_count', match: 'equals', value: 2 }]
    }),
    failure_criteria: null,
    time_limit_seconds: null
  });

  const path = value => ({ type: 'url_matches', part: 'path', match: 'equals', value });
  const product = id => path(`/products/${id}`);
  const order = (...properties) => ({ type: 'custom_event', name: 'order_placed', properties });
  const contains = value => ({ name: 'product_ids', match: 'contains', value });
  const compare = await ensure({
    title: 'Compare the lantern and trail bottle',
    instructions: 'Plan a camping trip. Read the details of both the Camp Lantern and Trail Bottle before deciding what to pack.',
    start_url: `${DEFAULTS.site}/`,
    success_criteria: criteria({ type: 'all', rules: [product('p5'), product('p7')] }),
    time_limit_seconds: 120
  });
  const budget = await ensure({
    title: 'Find a desk accessory under $25',
    instructions: 'Choose a gift from the Desk range for less than $25. Open its product page to check the details.',
    start_url: `${DEFAULTS.site}/`,
    success_criteria: criteria({ type: 'any', rules: [product('p10'), product('p11')] }),
    time_limit_seconds: 120
  });
  const editCart = await ensure({
    title: 'Change a kitchen order',
    instructions: 'Add the mug and kettle to your cart. You already own a mug, so remove it and order just one kettle using test details.',
    start_url: `${DEFAULTS.site}/products?category=kitchen`,
    success_criteria: criteria({ type: 'all', rules: [
      { type: 'interaction_occurred', interaction: 'click', selector: byTestId('decrease-p1') },
      order(contains('p2'), { name: 'item_count', match: 'equals', value: 1 })
    ] }),
    failure_criteria: criteria(order(contains('p1'))),
    time_limit_seconds: 240
  });
  const checkout = await ensure({
    title: 'Reach checkout in one minute',
    instructions: 'You need a blanket for a weekend away. Take a Wool Blanket to the checkout form. Stop before entering payment details.',
    start_url: `${DEFAULTS.site}/?defect=hidden-checkout`,
    success_criteria: criteria({ type: 'all', rules: [product('p6'), path('/checkout')] }),
    time_limit_seconds: 60
  });
  return { buyLamp, baseline, addLampToCart, findOutdoor, buyTwoItems, compare, budget, editCart, checkout };
};

const ensureStudies = async tasks => {
  const existing = (await call('GET', '/studies?limit=100')).items || [];
  // A closed study takes nobody any more, so another one takes its place.
  const byName = new Map(existing
    .filter(study => study.status !== 'closed').map(study => [study.name, study]));

  const ensure = (name, purpose, ...steps) => {
    const found = byName.get(name);
    if (found && steps.every(task => found.task_ids.includes(task.id))) return found;
    if (found) throw new Error(`Existing study has different tasks: ${name}`);
    return call('POST', '/studies', {
      name,
      consent_text: `We are studying ${purpose}. We record clicks, scrolling and pages visited on the demo shop during each task. Typed values are masked. Use fictional details only. You can stop at any time.`,
      task_ids: steps.map(task => task.id)
    });
  };
  return {
    baseline: await ensure('Desk lamp checkout baseline', 'checkout with the standard search and cart', tasks.baseline),
    lamp: await ensure('Checkout usability study', 'how shoppers find and purchase a lamp',
      tasks.buyLamp, tasks.addLampToCart),
    outdoor: await ensure('Catalog navigation study', 'how people browse categories and build a basket',
      tasks.findOutdoor, tasks.buyTwoItems),
    gifts: await ensure('Product discovery on a budget', 'how shoppers compare products and check prices',
      tasks.compare, tasks.budget),
    cart: await ensure('Cart changes and checkout visibility', 'how shoppers correct an order and locate checkout',
      tasks.editCart, tasks.checkout)
  };
};

const recordStudyAttempt = async (browser, {
  reason, run, studyToken, taskId, visitor, participantToken, viewport
}) => {
  const { start_url: startUrl } = await callStudyLink(
    'POST', studyToken, '/attempts', { task_id: taskId }, participantToken
  );

  if (new URL(startUrl).origin !== new URL(DEFAULTS.site).origin) {
    throw new Error('Study task points outside the demo shop.');
  }
  const context = await browser.newContext({ viewport, locale: 'en-US' });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  try {
    await page.goto(startUrl);
    await page.waitForFunction(() => window.BehaviorLens?.getSessionId(), null, { timeout: 15000 });
    await waitForPanelText(page, 'I’m done');
    if (visitor) {
      await page.evaluate(value => window.BehaviorLens.identify(value), visitor);
    }
    await pause(800);
    await run(page);
    const sessionId = await page.evaluate(() => window.BehaviorLens.getSessionId());
    if (reason === 'recording_incomplete') {
      // Simulate the site stopping capture mid-task, without a completion checkpoint.
      await page.evaluate(() => window.BehaviorLens.stop());
    } else if (reason === 'time_limit') {
      await waitForPanelText(page, 'Time is up', 70000);
    } else {
      await pressInPanel(page, reason === 'gave_up' ? 'Give up' : 'I’m done');
      await waitForPanelText(page, 'your recording is saved');
    }
    await pause(800);
    return sessionId;
  } finally {
    await context.close();
  }
};

const addReview = async (sessionId, marks) => {
  const { events } = await call('GET', `/sessions/${sessionId}/replay`);
  // A note opens the replay a moment before what it describes.
  const at = (name, leadMs = 1000) => Math.max(0, marks[name] - events[0].timestamp - leadMs);
  const note = (text, replayTimeMs, credentials) => call(
    'POST', `/sessions/${sessionId}/notes`, { text, replay_time_ms: replayTimeMs }, credentials
  );

  await note('Searching "desk lamp" gives an empty page with no message, so the visitor keeps '
    + 'clicking Search. We do sell a Desk Lamp: search looks case-sensitive.', at('emptySearch'));
  await note('They scroll the whole catalogue to find the lamp and slow down around the middle. '
    + 'See the scroll map of /products.',
  at('catalogue', 3000), TEAMMATE);
  const checkout = await note(`@${TEAMMATE.username} they rage-click the total, then stop for over `
    + 'ten seconds. The checkout button is below the note and almost invisible. Can you confirm?',
  at('hiddenCheckout'));
  await call('POST', `/notes/${checkout.id}/replies`, {
    text: `@${CREDENTIALS.username} confirmed, it reads as plain text. I would put it back under the total.`
  }, TEAMMATE);
  await note('The errors for the email and the card number are clear: both are fixed on the first try.',
    at('formErrors'));

  await call('POST', '/reviews', {
    session_id: sessionId, review_status: 'in_review', priority: 'high', reviewer: CREDENTIALS.username
  });
  await call('PUT', `/sessions/${sessionId}/metadata`, { bookmarked: true });
};

const checkResult = async (sessionId, expected) => {
  await waitForSession(sessionId);
  for (let i = 0; i < 60; i += 1) {
    const { items } = await call('GET', `/attempts?session_id=${sessionId}`);
    const reason = items[0]?.evaluation?.reason;
    if (reason === expected) return;
    if (reason) throw new Error(`${sessionId}: expected ${expected}, got ${reason}`);
    await pause(1000);
  }
  throw new Error(`Timed out waiting for evaluation of ${sessionId}`);
};

const reviewAttempt = async (sessionId, { text, priority, resolved, bookmark }) => {
  await call('POST', `/sessions/${sessionId}/notes`, { text, replay_time_ms: 2500 }, TEAMMATE);
  await call('POST', '/reviews', {
    session_id: sessionId, priority, review_status: resolved ? 'resolved' : 'in_review',
    reviewer: resolved ? TEAMMATE.username : CREDENTIALS.username
  });
  if (bookmark) await call('PUT', `/sessions/${sessionId}/metadata`, { bookmarked: true });
};

const main = async () => {
  const selected = process.argv.find(arg => arg.startsWith('--study='))?.slice(8);
  if (selected && !participants.some(person => person.study === selected)) {
    throw new Error('Choose --study=baseline, cart, outdoor, gifts or lamp.');
  }
  await checkDemoShop();
  const tasks = await ensureTasks();
  const studies = await ensureStudies(tasks);
  const marks = {};
  const people = [
    ...participants,
    { visitor: 'Alex Rivera', study: 'lamp', attempts: [{
      task: 'buyLamp', reason: 'gave_up', run: runGiveUpVisit,
      review: { priority: 'high', text: 'A lowercase search returns a blank page. Show a no-results message and suggest browsing the Desk range.' }
    }] },
    { visitor: VISITOR, study: 'lamp', attempts: [{
      task: 'buyLamp', reason: 'criteria_met',
      run: page => runShowcaseVisit(page, name => { marks[name] = Date.now(); })
    }] }
  ].filter(person => studies[person.study] && (!selected || person.study === selected));
  const browser = await chromium.launch();
  try {
    await runVisits(people.map(({ visitor, study, attempts }, index) => async () => {
      const studyToken = studies[study].link_token;
      const invitation = await callStudyLink('GET', studyToken, '');
      const { participant_token: participantToken } = await callStudyLink(
        'POST', studyToken, '/participants', { consent_version: invitation.consent_version }
      );
      for (const attempt of attempts) {
        const viewport = visitor === VISITOR ? VIEWPORT : [
          { width: 1366, height: 768 }, { width: 1440, height: 900 }, { width: 1280, height: 800 }
        ][index % 3];
        const sessionId = await recordStudyAttempt(browser, {
          ...attempt, studyToken, participantToken, visitor, viewport, taskId: tasks[attempt.task].id
        });
        await checkResult(sessionId, attempt.reason);
        if (attempt.review) await reviewAttempt(sessionId, attempt.review);
        if (visitor === VISITOR) await addReview(sessionId, marks);
        console.log(`${visitor} · ${attempt.task} · ${attempt.reason} · ${WEB_URL}/app/p/demo-shop/${sessionId}`);
      }
    }));
  } finally {
    await browser.close();
  }
  console.log(`Checkout study: ${WEB_URL}/app/p/demo-shop/studies/${studies.lamp.id}`);
};

main().catch(error => {
  console.error(error);
  process.exit(1);
});
