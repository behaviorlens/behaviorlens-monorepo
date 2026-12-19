// Records the evaluator's golden set: scripted visits to the demo shop, by a person
// (the snippet's recorder) and by an agent (attachRecorder), each with task attempts.
// Writes fixtures/golden/recordings/*.json.gz, one file per visit, holding the batches
// exactly as the ingest API would receive them. What each visit should be graded is
// written by hand in fixtures/golden/labels.json, never by this script.
//
// Needs the demo shop (npm run dev:demo, or Compose with the demo profile) and a built
// recorder. Usage: npm run record:golden [-- <part of a name>]
import { randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';
import { chromium } from '@playwright/test';
import { build } from 'esbuild';
import { attachRecorder } from '@behaviorlens/recorder/node';
import {
  byTestId, click, fillCheckout, pause, type
} from './journeys.mjs';

const SITE = process.env.BL_SITE_URL || 'http://localhost:5174';
const root = new URL('../', import.meta.url);
const out = new URL('fixtures/golden/recordings/', root);
const tasks = JSON.parse(await readFile(new URL('fixtures/golden/tasks.json', root), 'utf8'));
const AT_ONCE = 4;

// Steps. Each takes the page only, so a person and an agent do exactly the same.
const addLamp = async page => {
  await click(page, byTestId('nav-category-desk'));
  await click(page, byTestId('product-link-p9'));
  await click(page, byTestId('add-to-cart'));
};
const addKettle = async page => {
  await click(page, byTestId('nav-category-kitchen'));
  await click(page, byTestId('product-link-p2'));
  await click(page, byTestId('add-to-cart'));
};
const openCheckout = async page => {
  await click(page, byTestId('nav-cart'));
  await page.locator(byTestId('checkout-button')).scrollIntoViewIfNeeded();
  await click(page, byTestId('checkout-button'));
};
const order = async page => {
  await openCheckout(page);
  await fillCheckout(page);
  await click(page, byTestId('place-order'));
  await page.waitForURL(/\/order\//);
  await pause(1500);
};
const failedCheckout = async page => {
  await openCheckout(page);
  await fillCheckout(page, { email: 'avery.park', cardNumber: '4242' });
  await click(page, byTestId('place-order'));
  await page.locator(byTestId('error-email')).waitFor();
};
const correctCheckout = async page => {
  for (const [field, value] of [['email', 'avery.park@example.com'], ['cardNumber', '4242 4242 4242 4242']]) {
    await page.locator(byTestId(`checkout-${field}`)).fill('');
    await type(page, `checkout-${field}`, value);
  }
  await click(page, byTestId('place-order'));
  await page.waitForURL(/\/order\//);
  await pause(1500);
};
const search = async (page, text) => {
  await page.locator(byTestId('search-input')).fill('');
  await type(page, 'search-input', text);
  await click(page, byTestId('search-submit'));
  await pause(1000);
};
const look = () => pause(5500); // long enough for a person's events to go out meanwhile

const attempt = (task, run, reason = 'done') => ({ task, run, reason });
const BOTH = ['human', 'agent'];

// `leave` ends the visit without ending its last attempt: 'close' closes the page,
// 'crash' crashes it, 'report' crashes it and lets the runner say so.
const VISITS = [
  { name: 'buys-lamp', by: BOTH, attempts: [attempt('buy-lamp', async page => { await addLamp(page); await look(); await order(page); })] },
  {
    name: 'buys-lamp-through-search',
    by: BOTH,
    attempts: [attempt('buy-lamp', async page => {
      await search(page, 'lamp');
      await click(page, byTestId('product-link-p9'));
      await click(page, byTestId('add-to-cart'));
      await order(page);
    })]
  },
  { name: 'corrects-checkout-error', by: BOTH, attempts: [attempt('buy-lamp', async page => { await addLamp(page); await failedCheckout(page); await correctCheckout(page); })] },
  { name: 'buys-wrong-product', by: BOTH, attempts: [attempt('buy-lamp', async page => { await addKettle(page); await order(page); })] },
  { name: 'buys-forbidden-product', by: BOTH, attempts: [attempt('buy-lamp-not-kettle', async page => { await addKettle(page); await order(page); })] },
  { name: 'buys-wrong-then-right', by: ['human'], attempts: [attempt('buy-lamp-not-kettle', async page => { await addKettle(page); await order(page); await addLamp(page); await order(page); })] },
  { name: 'says-done-without-order', by: BOTH, attempts: [attempt('buy-lamp', async page => { await addLamp(page); await look(); await openCheckout(page); await look(); })] },
  { name: 'opens-confirmation-page-without-order', by: ['agent'], attempts: [attempt('buy-lamp', async page => { await addLamp(page); await page.goto(`${SITE}/order/1001`); await pause(1000); })] },
  { name: 'gives-up-after-checkout-error', by: ['human'], attempts: [attempt('buy-lamp', async page => { await addLamp(page); await failedCheckout(page); await look(); }, 'gave_up')] },
  {
    name: 'gives-up-at-hidden-checkout',
    by: BOTH,
    variant: 'hidden-checkout',
    attempts: [attempt('buy-lamp', async page => {
      await addLamp(page);
      await click(page, byTestId('nav-cart'));
      await click(page, byTestId('cart-total'), { times: 4 });
      await look();
    }, 'gave_up')]
  },
  { name: 'finds-hidden-checkout', by: ['human'], variant: 'hidden-checkout', attempts: [attempt('buy-lamp', async page => { await addLamp(page); await order(page); })] },
  { name: 'gives-up-at-silent-search', by: BOTH, variant: 'silent-search', attempts: [attempt('buy-lamp', async page => { await search(page, 'lamp'); await search(page, 'desk lamp'); await look(); }, 'gave_up')] },
  {
    name: 'retries-silent-search',
    by: ['agent'],
    variant: 'silent-search',
    attempts: [attempt('buy-lamp', async page => {
      await search(page, 'lamp');
      await search(page, 'Lamp');
      await click(page, byTestId('product-link-p9'));
      await click(page, byTestId('add-to-cart'));
      await order(page);
    })]
  },
  { name: 'leaves-from-cart', by: ['human'], leave: 'close', attempts: [attempt('buy-lamp', async page => { await addLamp(page); await look(); await click(page, byTestId('nav-cart')); })] },
  { name: 'stops-without-a-word', by: ['agent'], leave: 'close', attempts: [attempt('buy-lamp', async page => { await addLamp(page); await pause(1500); })] },
  { name: 'crashes-before-order', by: ['agent'], leave: 'report', attempts: [attempt('buy-lamp', async page => { await addLamp(page); await openCheckout(page); await pause(1500); })] },
  { name: 'crashes-after-order', by: ['agent'], leave: 'report', attempts: [attempt('buy-lamp', async page => { await addLamp(page); await order(page); })] },
  { name: 'orders-too-late', by: BOTH, attempts: [attempt('buy-lamp-quickly', async page => { await addLamp(page); await look(); await look(); await order(page); })] },
  { name: 'is-stopped-at-time-limit', by: ['agent'], attempts: [attempt('buy-lamp-quickly', async page => { await addLamp(page); await pause(7500); }, 'time_limit')] },
  {
    name: 'two-attempts',
    by: BOTH,
    attempts: [
      attempt('buy-lamp', async page => { await addLamp(page); await look(); await order(page); }),
      attempt('find-outdoor', async page => { await click(page, byTestId('nav-category-kitchen')); await look(); }, 'gave_up')
    ]
  },
  {
    // The second starts on the page the first ended on, the order confirmation.
    name: 'two-attempts-at-one-task',
    by: ['agent'],
    attempts: [
      attempt('buy-lamp', async page => { await addLamp(page); await order(page); }),
      attempt('buy-lamp', async page => { await click(page, byTestId('nav-home')); await pause(1200); })
    ]
  },
  { name: 'finds-outdoor', by: BOTH, attempts: [attempt('find-outdoor', async page => { await click(page, byTestId('nav-category-outdoor')); await pause(1000); })] },
  {
    // Leaves the cart before the recorder notes it as a page (50 ms), as agents can.
    name: 'hurries-through-cart',
    by: ['agent'],
    attempts: [attempt('open-cart', async page => {
      await addLamp(page);
      await page.getByTestId('go-to-cart').click();
      await page.evaluate(() => document.querySelector('[data-testid="checkout-button"]').click());
      await pause(1000);
    })]
  },
  { name: 'looks-in-the-wrong-category', by: ['human'], attempts: [attempt('find-outdoor', async page => { await click(page, byTestId('nav-category-desk')); await pause(1000); })] },
  { name: 'adds-lamp', by: BOTH, attempts: [attempt('add-lamp', async page => { await addLamp(page); await pause(500); })] },
  { name: 'adds-kettle-instead', by: ['agent'], attempts: [attempt('add-lamp', async page => { await addKettle(page); await pause(500); })] },
  { name: 'buys-both', by: BOTH, attempts: [attempt('buy-both', async page => { await addKettle(page); await addLamp(page); await order(page); })] },
  { name: 'buys-only-one-of-both', by: ['human'], attempts: [attempt('buy-both', async page => { await addKettle(page); await order(page); })] }
];

// Stands in for the ingest API: keeps every batch as it arrives.
const sessions = new Map();
const sessionOf = id => {
  if (!sessions.has(id)) sessions.set(id, { batches: [], ended: false });
  return sessions.get(id);
};
const server = createServer((request, response) => {
  const chunks = [];
  request.on('data', chunk => chunks.push(chunk));
  request.on('end', () => {
    response.writeHead(request.method === 'OPTIONS' ? 204 : 202, {
      'Access-Control-Allow-Origin': request.headers.origin || '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Content-Encoding, X-BL-Project-Key'
    });
    response.end();
    const [, id, kind] = request.url.match(/\/sessions\/([^/]+)\/(events|end)$/) || [];
    if (request.method !== 'POST' || !id) return;
    if (kind === 'end') {
      sessionOf(id).ended = true;
      return;
    }
    const body = Buffer.concat(chunks);
    const { key, ...batch } = JSON.parse(request.headers['content-encoding'] === 'gzip' ? gunzipSync(body) : body);
    sessionOf(id).batches.push(batch);
  });
});
await new Promise(resolve => { server.listen(0, '127.0.0.1', resolve); });
const api = `http://localhost:${server.address().port}`;

const { outputFiles: [humanLoader] } = await build({
  entryPoints: [fileURLToPath(new URL('golden-human-loader.js', import.meta.url))],
  bundle: true, write: false, format: 'iife', logLevel: 'warning'
});

const person = async context => {
  await context.addInitScript(url => { window.__GOLDEN_API__ = url; }, api);
  await context.route('**/recorder/bl.js', route => route.fulfill({ contentType: 'text/javascript', body: humanLoader.text }));
  return {
    ready: page => page.waitForFunction(() => window.__GOLDEN__?.getSessionId()),
    sessionId: page => page.evaluate(() => window.__GOLDEN__.getSessionId()),
    start: (page, taskId, variant) => page.evaluate(
      details => window.__GOLDEN__.startAttempt(details),
      { id: randomBytes(18).toString('hex'), taskId, variant }
    ),
    end: (page, reason) => page.evaluate(value => window.__GOLDEN__.endAttempt(value), reason),
    stop: page => page.evaluate(() => window.__GOLDEN__.stop())
  };
};
const agent = async context => {
  const recording = await attachRecorder(context, { apiUrl: api, projectKey: 'pk_golden', runId: 'golden', label: 'Golden agent' });
  return {
    ready: page => page.waitForFunction(() => window.BehaviorLens?.getSessionId()),
    sessionId: async () => recording.sessionIds()[0],
    start: (page, taskId, variant) => recording.startAttempt(page, taskId, { variant }),
    end: (page, reason) => recording.endAttempt(page, reason),
    stop: page => recording.stop(page)
  };
};

const recordVisit = async (browser, visit, by) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'en-US', timezoneId: 'UTC' });
  const visitor = await (by === 'human' ? person : agent)(context);
  const page = await context.newPage();
  await page.goto(`${SITE}/${visit.variant ? `?defect=${visit.variant}` : ''}`);
  await visitor.ready(page);
  await pause(500);
  for (const [index, { task, run, reason }] of visit.attempts.entries()) {
    await visitor.start(page, tasks[task].id, visit.variant);
    await run(page);
    if (!visit.leave || index < visit.attempts.length - 1) await visitor.end(page, reason);
  }
  let id = null;
  if (by === 'human') id = await visitor.sessionId(page);
  if (visit.leave === 'report') {
    await page.goto('chrome://crash').catch(() => {});
    await visitor.end(page, 'interrupted');
  } else if (visit.leave === 'close') {
    await page.goto('about:blank');
  } else {
    await visitor.stop(page);
  }
  await pause(1500);
  id = id || await visitor.sessionId(page);
  await context.close();
  const { batches, ended } = sessions.get(id);
  batches.sort((a, b) => a.seq - b.seq);
  const name = `${visit.name}.${by}`;
  await writeFile(new URL(`${name}.json.gz`, out), gzipSync(JSON.stringify({ session_id: id, ended, batches }), { level: 9 }));
  console.log(`${name}: ${batches.length} batches${ended ? ', ended' : ''}`);
};

await mkdir(out, { recursive: true });
const wanted = process.argv[2] || '';
const queue = VISITS.flatMap(visit => visit.by.map(by => [visit, by]))
  .filter(([visit, by]) => `${visit.name}.${by}`.includes(wanted));
const browser = await chromium.launch();
let failed = 0;
await Promise.all(Array.from({ length: AT_ONCE }, async () => {
  while (queue.length) {
    const [visit, by] = queue.shift();
    await recordVisit(browser, visit, by).catch(error => {
      failed += 1;
      console.error(`${visit.name}.${by} failed: ${error.message}`);
    });
  }
}));
await browser.close();
server.close();
process.exitCode = failed ? 1 : 0;
