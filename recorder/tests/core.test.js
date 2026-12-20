import {
  afterEach, beforeEach, describe, expect, it, vi
} from 'vitest';
import { createBatcher } from '../src/core/batcher';
import { describeElement } from '../src/core/describe';
import {
  ATTEMPT_END_TAG, ATTEMPT_START_TAG, ATTEMPT_VARIANT_TAG, createRecorder, INTERACTION_TAG, RRWEB_OPTIONS
} from '../src/core/recorder';
import {
  createFixedSessionStore, createSessionStore, generateSessionId, SESSION_IDLE_MS
} from '../src/core/session';
import { TRACK_TAG, trackedEvent } from '../src/core/track';

const html = markup => {
  document.body.innerHTML = markup;
};

describe('describeElement', () => {
  it('prefers data-testid, even from an inner element', () => {
    html('<button data-testid="add-to-cart"><span id="inner">Add to cart</span></button>');
    expect(describeElement(document.getElementById('inner'))).toMatchObject({
      tag: 'button', testId: 'add-to-cart', role: 'button', name: 'Add to cart',
      selector: '[data-testid="add-to-cart"]'
    });
  });

  it('falls back to role and accessible name', () => {
    html('<a href="/cart">View   cart</a>');
    expect(describeElement(document.querySelector('a')).selector).toBe('role=link[name="View cart"]');
  });

  it('names fields by their label and never reads the typed value', () => {
    html('<label for="email">Email</label><input id="email" type="email" value="secret@example.com">');
    const description = describeElement(document.getElementById('email'));
    expect(description).toMatchObject({ role: 'textbox', name: 'Email' });
    expect(JSON.stringify(description)).not.toContain('secret');
  });

  it('uses a stable id, then a short CSS path', () => {
    html('<div id="hero"><p>One</p><p>Two</p></div><section><div><span>x</span><span>y</span></div></section>');
    expect(describeElement(document.getElementById('hero')).selector).toBe('#hero');
    const second = document.querySelectorAll('section span')[1];
    expect(describeElement(second).selector).toBe('section > div > span:nth-of-type(2)');
  });
});

describe('createBatcher', () => {
  it('flushes at maxEvents, on its timer, and marks the final flush', () => {
    vi.useFakeTimers();
    const batches = [];
    const batcher = createBatcher({ maxEvents: 3, intervalMs: 1000, onBatch: (events, info) => batches.push([events.length, info.final]) });
    batcher.start();
    [1, 2, 3, 4].forEach(event => batcher.add(event));
    expect(batches).toEqual([[3, false]]);
    vi.advanceTimersByTime(1000);
    expect(batches).toEqual([[3, false], [1, false]]);
    batcher.add(5);
    batcher.flush({ final: true });
    expect(batches.at(-1)).toEqual([1, true]);
    batcher.stop();
    vi.useRealTimers();
  });
});

describe('createSessionStore', () => {
  it('generates 36 hex character ids', () => {
    expect(generateSessionId()).toMatch(/^[0-9a-f]{36}$/);
  });

  it('keeps the id across loads, numbers batches, and rotates after idle', () => {
    let now = 1000;
    const values = new Map();
    const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
    const ids = ['first', 'second'];
    const options = { storage, now: () => now, generateId: () => ids.shift() };
    const store = createSessionStore(options);
    expect(store.current().id).toBe('first');
    expect([store.nextSeq(), store.nextSeq()]).toEqual([0, 1]);

    const reloaded = createSessionStore(options);
    expect(reloaded.current()).toMatchObject({ id: 'first', seq: 2 });

    now += SESSION_IDLE_MS + 1;
    expect(reloaded.isIdle()).toBe(true);
    expect(reloaded.rotate()).toMatchObject({ id: 'second', seq: 0 });
  });
});

describe('createFixedSessionStore', () => {
  it('keeps the id the runner chose for the whole run and stores nothing per site', () => {
    window.sessionStorage.clear();
    const store = createFixedSessionStore('run-session-id');
    expect(store.current().id).toBe('run-session-id');
    expect([store.nextSeq(), store.nextSeq()]).toEqual([0, 1]);
    expect(store.isIdle()).toBe(false);
    expect(store.rotate().id).toBe('run-session-id');
    expect(window.sessionStorage.length).toBe(0);
  });
});

describe('createRecorder', () => {
  let record;
  let transport;

  const makeRecord = () => {
    const fn = vi.fn(options => {
      fn.emit = options.emit;
      options.emit({ type: 4, timestamp: Date.now(), data: { href: window.location.href } });
      options.emit({ type: 2, timestamp: Date.now(), data: {} });
      return vi.fn();
    });
    fn.addCustomEvent = vi.fn((tag, payload) => fn.emit({ type: 5, timestamp: Date.now(), data: { tag, payload } }));
    fn.takeFullSnapshot = vi.fn();
    return fn;
  };

  beforeEach(() => {
    vi.useFakeTimers();
    window.sessionStorage.clear();
    record = makeRecord();
    transport = { send: vi.fn(), end: vi.fn() };
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('records with masking on and sends batches with metadata once', () => {
    const recorder = createRecorder({ record, transport, meta: { source: 'persona', personaRunId: 'run-1' }, batchOptions: { intervalMs: 1000 } });
    recorder.start();
    expect(record.mock.calls[0][0]).toMatchObject({ maskAllInputs: RRWEB_OPTIONS.maskAllInputs, blockClass: 'bl-block' });
    expect(RRWEB_OPTIONS.maskAllInputs).toBe(true);

    vi.advanceTimersByTime(1000);
    record.emit({ type: 3, timestamp: Date.now(), data: {} });
    vi.advanceTimersByTime(1000);

    const [first, second] = transport.send.mock.calls.map(call => call[1]);
    expect(first.seq).toBe(0);
    expect(first.meta).toMatchObject({ source: 'persona', personaRunId: 'run-1', url: window.location.href });
    expect(second.seq).toBe(1);
    expect(second.meta).toBeUndefined();
    expect(transport.send.mock.calls[0][0]).toMatch(/^[0-9a-f]{36}$/);
    recorder.stop();
  });

  it('reports the landing page, not the page at the first flush', () => {
    window.history.pushState({}, '', '/landing');
    const recorder = createRecorder({ record, transport, batchOptions: { intervalMs: 1000 } });
    recorder.start();
    window.history.pushState({}, '', '/later');
    vi.advanceTimersByTime(1000);
    expect(transport.send.mock.calls[0][1].meta.url).toMatch(/\/landing$/);
    recorder.stop();
    window.history.pushState({}, '', '/');
  });

  it('adds a bl.interaction event for clicks, with the element description', () => {
    html('<button data-testid="checkout-button">Go to checkout</button>');
    const recorder = createRecorder({ record, transport });
    recorder.start();
    document.querySelector('button').click();
    expect(record.addCustomEvent).toHaveBeenCalledWith(INTERACTION_TAG, expect.objectContaining({
      type: 'click', testId: 'checkout-button', selector: '[data-testid="checkout-button"]'
    }));
    recorder.stop();
  });

  it('sends the batch right after a click when flushOnInteraction is on (agent runs)', () => {
    html('<a data-testid="post-link" href="#post">A post</a>');
    const recorder = createRecorder({ record, transport, flushOnInteraction: true });
    recorder.start();
    expect(transport.send).not.toHaveBeenCalled();
    document.querySelector('a').click();
    const sent = transport.send.mock.calls[0][1].events;
    expect(sent.some(event => event.type === 5 && event.data.payload.testId === 'post-link')).toBe(true);
    recorder.stop();
  });

  it('takes a new full snapshot when a single-page app changes route', () => {
    const recorder = createRecorder({ record, transport });
    recorder.start();
    window.history.pushState({}, '', '/products/p1');
    vi.advanceTimersByTime(60);
    expect(record.takeFullSnapshot).toHaveBeenCalledWith(true);
    recorder.stop();
    window.history.pushState({}, '', '/');
  });

  it('flushes and ends the session on stop', () => {
    const recorder = createRecorder({ record, transport });
    recorder.start();
    recorder.stop();
    expect(transport.send).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ seq: 0 }), { final: true });
    expect(transport.end).toHaveBeenCalledWith(recorder.getSessionId());
  });
});

describe('trackedEvent', () => {
  it('keeps snake_case properties from any site when values are codes, numbers, booleans or lists', () => {
    const properties = {
      product_ids: ['p9', 'p2'],
      item_count: 2,
      total: 110.5,
      currency: 'USD',
      room_type: 'deluxe',
      shipping_method: 'express',
      passed: true
    };
    expect(trackedEvent('order_placed', properties)).toEqual({
      event: { name: 'order_placed', properties }, dropped: []
    });
  });

  it('leaves out everything that could be personal or malformed', () => {
    const { event, dropped } = trackedEvent('order_placed', {
      email: 'p9',
      first_name: 'Jo',
      user_phone: '555',
      InvalidKey: 'p9',
      product_id: 'jo@example.com',
      category: 'Jo Smith',
      plan: '4000123456789010',
      total: 4000123456789010,
      product_ids: ['p9', 'not a code'],
      step: { name: 'p9' }
    });
    expect(event.properties).toEqual({});
    expect(dropped).toHaveLength(10);
  });

  it('refuses names that are not plain identifiers', () => {
    ['', 'Order placed', 'jo@example.com', null, 'x'.repeat(65)].forEach(name => {
      expect(trackedEvent(name).event).toBeNull();
    });
  });
});

describe('complete recordings and task attempts', () => {
  const ATTEMPT = { id: 'a'.repeat(36), taskId: 'b'.repeat(36) };
  let record;
  let transport;
  let recorder;

  const event = () => ({ type: 3, timestamp: Date.now(), data: {} });
  const batches = () => transport.send.mock.calls.map(([, batch]) => batch);
  const marks = tag => batches().flatMap(batch => batch.events)
    .filter(item => item.type === 5 && item.data.tag === tag).map(item => item.data.payload);
  const start = () => {
    record = vi.fn(options => {
      record.emit = options.emit;
      options.emit({ type: 4, timestamp: Date.now(), data: {} });
      return vi.fn();
    });
    record.addCustomEvent = (tag, payload) => record.emit({ type: 5, timestamp: Date.now(), data: { tag, payload } });
    record.takeFullSnapshot = vi.fn();
    recorder = createRecorder({ record, transport });
    recorder.start();
  };

  // What the browser's Navigation API says before a page goes away.
  const navigate = (url, changes = {}) => window.navigation.dispatchEvent(
    Object.assign(new Event('navigate'), { destination: { url, sameDocument: false }, ...changes })
  );
  const leave = (persisted = false) => window.dispatchEvent(Object.assign(new Event('pagehide'), { persisted }));
  const switchTab = () => {
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    visibility.mockRestore();
  };

  beforeEach(() => {
    vi.useFakeTimers();
    window.sessionStorage.clear();
    window.navigation = new EventTarget();
    transport = { send: vi.fn().mockResolvedValue(true), end: vi.fn() };
    start();
  });

  afterEach(() => {
    recorder.stop();
    delete window.navigation;
    vi.useRealTimers();
  });

  // What each batch says of the recording's end.
  const ends = () => batches().map(({ checkpoint, exitAt }) => (checkpoint && 'end') || (exitAt && 'maybe') || 'no');

  it('says when a page went away that was closed or reloaded, and claims no more', () => {
    leave();
    expect(batches()).toMatchObject([{ seq: 0, exitAt: Date.now() }]);
    expect(ends()).toEqual(['maybe']);
    expect(transport.send.mock.calls[0][2]).toEqual({ final: true });
  });

  it('says so even when everything was already sent', () => {
    vi.advanceTimersByTime(5000);
    leave();
    expect(batches().at(-1)).toEqual({ seq: 1, events: [], exitAt: Date.now() });
    expect(ends()).toEqual(['no', 'maybe']);
  });

  it('adds nothing once the recording has ended', async () => {
    recorder.startAttempt(ATTEMPT);
    await recorder.endAttempt('done');
    const sent = batches().length;
    leave();
    expect(batches()).toHaveLength(sent);
    expect(ends().at(-1)).toBe('end');
  });

  it('says nothing when the visitor only switches tabs, until the page goes away', () => {
    switchTab();
    expect(ends()).toEqual(['no']);
    expect(transport.send.mock.calls[0][2]).toEqual({ final: true });
    leave();
    expect(ends()).toEqual(['no', 'maybe']);
  });

  it.each([
    ['no', 'another page of the site', () => { navigate(`${window.location.origin}/cart`); leave(); }],
    ['no', 'Back, when the browser keeps this page', () => leave(true)],
    ['maybe', 'any page in a browser that does not say where it goes', () => {
      recorder.stop();
      delete window.navigation;
      window.sessionStorage.clear();
      transport.send.mockClear();
      start();
      leave();
    }],
    ['end', 'another site', () => { navigate('https://elsewhere.test/'); leave(true); }],
    ['maybe', 'nowhere, after a route change and a download', () => {
      navigate(`${window.location.origin}/cart`, { destination: { url: `${window.location.origin}/cart`, sameDocument: true } });
      navigate(`${window.location.origin}/guide.pdf`, { downloadRequest: '' });
      leave();
    }],
    ['maybe', 'nowhere, after a route change the site handled itself', () => {
      navigate(`${window.location.origin}/cart`);
      window.navigation.dispatchEvent(new Event('navigatesuccess'));
      leave();
    }]
  ])('says "%s" to the recording ending on the way to %s', (said, _, go) => {
    go();
    expect(ends()).toEqual([said]);
  });

  it('marks nothing when the site stops recording in the middle of a task', () => {
    recorder.startAttempt(ATTEMPT);
    recorder.stop();
    expect(batches().some(batch => batch.checkpoint)).toBe(false);
  });

  it('does not say so when the visitor merely goes quiet', () => {
    vi.advanceTimersByTime(SESSION_IDLE_MS);
    expect(batches().map(batch => Boolean(batch.checkpoint))).toEqual([false]);
  });

  it('takes it back as soon as the visitor turns out to be on another page', () => {
    leave();
    const first = recorder;
    start();
    expect(ends()).toEqual(['maybe', 'no']);
    first.stop();
  });

  it('sends what is left after a long pause under the old session', () => {
    const before = recorder.getSessionId();
    vi.setSystemTime(Date.now() + SESSION_IDLE_MS + 1);
    record.emit(event());
    const [id, batch] = transport.send.mock.calls[0];
    expect(id).toBe(before);
    expect(batch).toMatchObject({ seq: 0, checkpoint: true });
    expect(recorder.getSessionId()).not.toBe(before);
  });

  it('continues the numbering when Back revives an earlier page', () => {
    vi.advanceTimersByTime(5000);
    const stored = JSON.parse(window.sessionStorage.getItem('bl:session'));
    window.sessionStorage.setItem('bl:session', JSON.stringify({ ...stored, seq: 7 }));
    window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }));
    expect(record.takeFullSnapshot).toHaveBeenCalledWith(true);
    record.emit(event());
    vi.advanceTimersByTime(5000);
    expect(batches().at(-1).seq).toBe(7);
  });

  it('sends a tracked event at once', () => {
    recorder.track('order_placed', { product_ids: ['p9'] });
    expect(marks(TRACK_TAG)).toEqual([{ name: 'order_placed', properties: { product_ids: ['p9'] } }]);
  });

  it('warns about and drops properties that are not approved', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    recorder.track('order_placed', { email: 'jo@example.com' });
    expect(marks(TRACK_TAG)).toEqual([{ name: 'order_placed', properties: {} }]);
    expect(warn.mock.calls[0][0]).toContain('email');
    expect(warn.mock.calls[0][0]).not.toContain('jo@');
    warn.mockRestore();
  });

  it('keeps the attempt across a page load and ends it with a checkpoint that must arrive', async () => {
    recorder.startAttempt(ATTEMPT);
    expect(marks(ATTEMPT_START_TAG)).toEqual([{ attemptId: ATTEMPT.id, taskId: ATTEMPT.taskId }]);
    window.dispatchEvent(new Event('pagehide'));
    const first = recorder;
    start();
    expect(recorder.getAttempt()).toEqual(ATTEMPT);

    await expect(recorder.endAttempt('done')).resolves.toBe(true);
    expect(marks(ATTEMPT_END_TAG)).toEqual([{ attemptId: ATTEMPT.id, taskId: ATTEMPT.taskId, reason: 'done' }]);
    expect(batches().at(-1).checkpoint).toBe(true);
    expect(transport.send.mock.calls.at(-1)[2]).toEqual({ final: false, untilDelivered: true });
    expect(recorder.getAttempt()).toBeNull();
    await expect(recorder.endAttempt('done')).resolves.toBe(false);
    first.stop();
  });

  it('stops recording when a long pause ends the attempt', async () => {
    recorder.startAttempt(ATTEMPT);
    const before = recorder.getSessionId();
    vi.setSystemTime(Date.now() + SESSION_IDLE_MS + 1);
    expect(recorder.getAttempt()).toBeNull();
    expect(recorder.attemptExpired()).toBe(true);
    record.emit(event());
    record.emit(event());
    vi.advanceTimersByTime(10_000);
    // Only the old session, closed with a checkpoint, and nothing from after the pause.
    expect(transport.send.mock.calls.every(([id]) => id === before)).toBe(true);
    expect(batches().at(-1)).toEqual({ seq: 1, events: [], checkpoint: true });
    expect(transport.end).toHaveBeenCalledWith(before);
    await expect(recorder.endAttempt('done')).resolves.toBe(false);
  });

  it('names the version of the site an attempt ran on, whenever the site says it', () => {
    recorder.setVariant('silent-search');
    recorder.startAttempt(ATTEMPT);
    expect(marks(ATTEMPT_START_TAG)).toEqual([{ attemptId: ATTEMPT.id, taskId: ATTEMPT.taskId, variant: 'silent-search' }]);
    recorder.setVariant('silent-search');
    expect(marks(ATTEMPT_VARIANT_TAG)).toEqual([]);
    recorder.setVariant('hidden-checkout,silent-search');
    expect(marks(ATTEMPT_VARIANT_TAG)).toEqual([
      { attemptId: ATTEMPT.id, taskId: ATTEMPT.taskId, variant: 'hidden-checkout,silent-search' }
    ]);
  });

  it('takes only a short code for the version', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    recorder.setVariant('Jo Smith <jo@example.com>');
    recorder.startAttempt(ATTEMPT);
    expect(marks(ATTEMPT_START_TAG)).toEqual([{ attemptId: ATTEMPT.id, taskId: ATTEMPT.taskId }]);
    expect(warn.mock.calls[0][0]).not.toContain('Jo');
    warn.mockRestore();
  });
});

describe('describeElement without CSS.escape', () => {
  it('escapes ids itself', () => {
    const original = globalThis.CSS;
    globalThis.CSS = undefined;
    html('<div id="a.b">x</div>');
    expect(describeElement(document.getElementById('a.b')).selector).toBe(String.raw`#a\.b`);
    globalThis.CSS = original;
  });
});
