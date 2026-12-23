// Records the scripted journeys against the running stack
// (docker compose --profile demo up),
// through the real recorder and ingest API: every journey once as a human
// visitor, plus scripted agent visits for comparison.
//
// Usage: npm run seed:sessions
// Env:   BL_SITE_URL, BL_API_URL, BL_PROJECT_KEY (defaults: local compose stack);
//        BL_USERNAME, BL_PASSWORD to confirm the sessions arrived (default: the demo reviewer)
import { chromium, devices } from 'playwright';
import { randomUUID } from 'node:crypto';
import { checkDemoShop, runVisits } from './demo-shop.mjs';
import { JOURNEYS, pause } from './journeys.mjs';
import {
  DEFAULTS, recordAgentVisit, recordHumanVisit, waitForSession
} from './run-journey.mjs';

const check = async (url, what) => {
  try {
    const response = await fetch(url);
    if (response.ok) return;
    throw new Error(`HTTP ${response.status}`);
  } catch (error) {
    throw new Error(`${what} is not reachable at ${url} (${error.message}). Start the stack with: docker compose --profile demo up`);
  }
};

// Use touch input and actual phone layouts. The same shoppers return on a second device.
const mobileVisits = [
  ['Jordan Lee', 'Pixel 8', '/', ['nav-category-desk', 'product-link-p9', 'add-to-cart', 'go-to-cart']],
  ['Avery Park', 'Pixel 9', '/products/p2', ['add-to-cart', 'go-to-cart', 'increase-p2', 'decrease-p2', 'checkout-button']],
  ['Sam Rivera', 'Pixel 8 landscape', '/products?category=outdoor', ['product-link-p6', 'nav-category-outdoor', 'product-link-p8']],
  ['Taylor Kim', 'Pixel 8', '/products/p10', ['add-to-cart', 'go-to-cart', 'decrease-p10', 'cart-browse', 'product-link-p11']],
  ['Riley Chen', 'Pixel 9', '/?defect=hidden-checkout', ['product-link-p1', 'add-to-cart', 'go-to-cart', 'cart-total', 'cart-total', 'cart-total']]
];

const main = async () => {
  await check(`${DEFAULTS.api}/health`, 'The API');
  await check(`${DEFAULTS.api}/recorder/bl.js`, 'The recorder bundle');
  await checkDemoShop();

  const browser = await chromium.launch();
  const recorded = [];
  try {
    const humans = JOURNEYS.map((journey, index) => async () => {
      const viewport = [3, 10].includes(index) ? { width: 1440, height: 1200 } : undefined;
      const result = await recordHumanVisit(browser, journey, { viewport });
      recorded.push(result);
      console.log(`human  ${String(index + 1).padStart(2)}  ${result.sessionId}  ${journey.path}`);
    });
    const agents = [
      [0, 'Direct buyer · Featured kettle'],
      [1, 'Search first · Desk lamp'],
      [2, 'Bulk shopper · Wool blankets'],
      [4, 'Persistent shopper · Search retry'],
      [6, 'Impatient shopper · Cart abandonment'],
      [11, 'Window shopper · Category comparison']
    ].map(([index, label]) => async () => {
      const result = await recordAgentVisit(browser, JOURNEYS[index], {
        runId: `seed-${randomUUID()}`, label
      });
      recorded.push(result);
      console.log(`agent     ${result.sessionId}  ${label}`);
    });
    const mobile = mobileVisits.map(([visitor, model, path, steps]) => async () => {
      const run = async page => {
        for (const step of steps) {
          await page.getByTestId(step).tap({ timeout: 8000 });
          await pause(step === 'cart-total' ? 120 : 1300);
        }
        await pause(2300);
      };
      const result = await recordHumanVisit(browser, { path, run }, { visitor, device: devices[model] });
      recorded.push(result);
      console.log(`mobile    ${result.sessionId}  ${visitor} · ${model}`);
    });
    await runVisits(process.argv.includes('--mobile-only') ? mobile : [...humans, ...agents, ...mobile]);
  } finally {
    await browser.close();
  }

  for (const { sessionId } of recorded) {
    await waitForSession(sessionId);
  }
  console.log(`Recorded ${recorded.length} sessions; all processed. Open http://localhost:5173/app`);
};

main().catch(error => {
  console.error(error.message || error);
  process.exit(1);
});
