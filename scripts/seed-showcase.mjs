// Seeds rich showcase data in Demo Shop so every dashboard screen has realistic examples:
//   tasks            4 tasks covering Site events (with properties & versions), Page path,
//                    Full URL, Element clicks, multi-rule All, failure rules and time limits
//   studies          2 studies (one Open with graded Success & Failure attempts, one Draft)
//   showcase session 1 full participant visit by Casey Morgan lighting up Session Replay,
//                    Click Maps, Scroll Maps, Inspect Mode, Activity Log, Task Evaluation
//                    (Success + evidence clocks + signals), Notes, Mentions, Review & Bookmark
//   failed attempt   1 quick participant visit by Alex Rivera who hits the search defect,
//                    rage-clicks and gives up, so the Study Results table shows both outcomes
//
// Usage: npm run seed:showcase   (stack: docker compose --profile demo up)
// Env:   as for seed-sessions.mjs; the notes also need the seeded teammate demo-member
import { chromium } from 'playwright';
import { apiFetch, CREDENTIALS } from './api-session.mjs';
import {
  byTestId, click, pause, type
} from './journeys.mjs';
import { DEFAULTS, waitForSession } from './run-journey.mjs';

const PROJECT = '/api/v1/projects/demo-shop';
const WEB_URL = (process.env.BL_WEB_URL || 'http://localhost:5173').replace(/\/$/, '');
const TEAMMATE = { username: 'demo-member', password: CREDENTIALS.password };
const VISITOR = 'Casey Morgan';
const SECOND_VISITOR = 'Alex Rivera';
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
  const { nodes, text } = await panelNodes(page);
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
    throw new Error(`${method} /study-links/${token}${path}: HTTP ${response.status} ${await response.text()}`);
  }
  return response.status === 204 ? null : response.json();
};

const criteria = rule => ({ schema_version: 1, rule });

const ensureTasks = async () => {
  const existing = (await call('GET', '/tasks?limit=100')).items || [];
  const byTitle = new Map(existing.map(task => [task.title, task]));

  const ensure = async (definition, v2Update = null) => {
    const found = byTitle.get(definition.title);
    if (found) {
      if (definition.start_url && found.start_url !== definition.start_url) {
        return call('PUT', `/tasks/${found.id}`, {
          title: found.title,
          instructions: found.instructions,
          start_url: definition.start_url,
          success_criteria: found.success_criteria,
          failure_criteria: found.failure_criteria,
          time_limit_seconds: found.time_limit_seconds
        });
      }
      return found;
    }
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

  return {
    buyLamp, addLampToCart, findOutdoor, buyTwoItems
  };
};

const ensureStudies = async tasks => {
  const existing = (await call('GET', '/studies?limit=100')).items || [];
  const byName = new Map(existing.map(study => [study.name, study]));

  let checkoutStudy = byName.get('Checkout usability study');
  if (!checkoutStudy) {
    checkoutStudy = await call('POST', '/studies', {
      name: 'Checkout usability study',
      consent_text: 'Your clicks, page visits and scrolls on the demo shop are recorded during this study to evaluate checkout usability. Typed form fields are masked, and you can stop at any time.',
      task_ids: [tasks.buyLamp.id, tasks.addLampToCart.id]
    });
  }
  if (checkoutStudy.status !== 'open') {
    checkoutStudy = await call('PUT', `/studies/${checkoutStudy.id}`, {
      name: checkoutStudy.name,
      consent_text: checkoutStudy.consent_text,
      task_ids: checkoutStudy.task_ids,
      status: 'open'
    });
  }

  let draftStudy = byName.get('Catalog navigation study');
  if (!draftStudy) {
    draftStudy = await call('POST', '/studies', {
      name: 'Catalog navigation study',
      consent_text: 'Your navigation on the demo shop is recorded to see how easily people find categories and complete multi-item orders.',
      task_ids: [tasks.findOutdoor.id, tasks.buyTwoItems.id]
    });
  }

  return { checkoutStudy, draftStudy };
};

const recordStudyAttempt = async (browser, {
  endButton, run, studyToken, taskId, visitor
}) => {
  const invitation = await callStudyLink('GET', studyToken, '');
  const { participant_token: participantToken } = await callStudyLink(
    'POST', studyToken, '/participants', { consent_version: invitation.consent_version }
  );
  const { start_url: startUrl } = await callStudyLink(
    'POST', studyToken, '/attempts', { task_id: taskId }, participantToken
  );

  const context = await browser.newContext({ viewport: VIEWPORT, locale: 'en-US' });
  const page = await context.newPage();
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
    await pressInPanel(page, endButton);
    await waitForPanelText(page, 'your recording is saved');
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

const main = async () => {
  const tasks = await ensureTasks();
  const { checkoutStudy } = await ensureStudies(tasks);

  const marks = {};
  const mark = name => { marks[name] = Date.now(); };
  const browser = await chromium.launch();
  let showcaseSessionId;
  let failedSessionId;
  try {
    showcaseSessionId = await recordStudyAttempt(browser, {
      endButton: 'I’m done',
      run: page => runShowcaseVisit(page, mark),
      studyToken: checkoutStudy.link_token,
      taskId: tasks.buyLamp.id,
      visitor: VISITOR
    });
    failedSessionId = await recordStudyAttempt(browser, {
      endButton: 'Give up',
      run: runGiveUpVisit,
      studyToken: checkoutStudy.link_token,
      taskId: tasks.buyLamp.id,
      visitor: SECOND_VISITOR
    });
  } finally {
    await browser.close();
  }

  await waitForSession(showcaseSessionId);
  await waitForSession(failedSessionId);
  await addReview(showcaseSessionId, marks);

  console.log(`Tasks:            ${WEB_URL}/app/p/demo-shop/tasks`);
  console.log(`Studies:          ${WEB_URL}/app/p/demo-shop/studies/${checkoutStudy.id}`);
  console.log(`Showcase session: ${WEB_URL}/app/p/demo-shop/${showcaseSessionId} (${VISITOR} · Success)`);
  console.log(`Failed attempt:   ${WEB_URL}/app/p/demo-shop/${failedSessionId} (${SECOND_VISITOR} · Failure)`);
};

main().catch(error => {
  console.error(error.message || error);
  process.exit(1);
});
