import {
  afterEach, beforeEach, describe, expect, it, vi
} from 'vitest';
import { MESSAGES, startVisit, STUDY_TAB_KEY } from '../src/core/participant';
import { createRecorder, INTERACTION_TAG } from '../src/core/recorder';
import { SESSION_IDLE_MS } from '../src/core/session';
import { redeemStudyCode, takeStudyCode } from '../src/core/studyCode';
import { createTaskPanel, PANEL_ATTRIBUTE } from '../src/core/taskPanel';

const visit = address => window.history.replaceState({ kept: 1 }, '', address);
const address = () => window.location.pathname + window.location.search + window.location.hash;

describe('takeStudyCode', () => {
  it.each([
    ['/?bl_code=abc', '/'],
    ['/shop?defect=x&q=a%20b&bl_code=abc#/cart', '/shop?defect=x&q=a%20b#/cart'],
    ['/shop?bl_code=abc&q=a+b', '/shop?q=a+b']
  ])('takes the code out of %s and changes nothing else', (before, after) => {
    visit(before);
    expect(takeStudyCode()).toBe('abc');
    expect(address()).toBe(after);
    expect(window.history.state).toEqual({ kept: 1 });
  });

  it('leaves other addresses alone', () => {
    visit('/shop?not_bl_code=abc');
    expect(takeStudyCode()).toBeNull();
    expect(address()).toBe('/shop?not_bl_code=abc');
  });
});

describe('redeemStudyCode', () => {
  const options = { api: 'http://api.test/', key: 'pk_1', code: 'abc', wait: () => Promise.resolve() };
  const answer = (status, body = {}) => ({ ok: status < 300, status, json: async () => body });

  it('answers the attempt', async () => {
    const fetch = vi.fn().mockResolvedValue(answer(200, {
      attempt_id: 'a1', task_id: 't1', title: 'Buy', instructions: 'Buy it.', time_limit_seconds: 60
    }));
    await expect(redeemStudyCode({ ...options, fetch })).resolves.toEqual({
      id: 'a1', taskId: 't1', title: 'Buy', instructions: 'Buy it.', timeLimitSeconds: 60
    });
    expect(fetch.mock.calls[0][0]).toBe('http://api.test/ingest/v1/attempts/redeem');
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ key: 'pk_1', code: 'abc' });
  });

  it('asks again when the API could not answer, but not when it refused', async () => {
    const failing = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(answer(503));
    await expect(redeemStudyCode({ ...options, fetch: failing })).resolves.toBeNull();
    expect(failing).toHaveBeenCalledTimes(3);
    const refusing = vi.fn().mockResolvedValue(answer(404));
    await expect(redeemStudyCode({ ...options, fetch: refusing })).resolves.toBeNull();
    expect(refusing).toHaveBeenCalledTimes(1);
  });
});

describe('a participant\'s visit', () => {
  const ATTEMPT = {
    id: 'a'.repeat(36), taskId: 'b'.repeat(36), title: 'Buy the lamp', instructions: 'Order the desk lamp.', timeLimitSeconds: null
  };
  let record;
  let transport;
  let recorder;
  let root;

  const panelHosts = () => document.querySelectorAll(`[${PANEL_ATTRIBUTE}]`);
  const button = label => [...root.querySelectorAll('button')]
    .find(node => (node.getAttribute('aria-label') || node.textContent) === label);
  const visible = selector => !root.querySelector(selector).closest('[hidden]');
  const events = () => transport.send.mock.calls.flatMap(([, batch]) => batch.events);
  const open = options => startVisit({
    recorder,
    api: 'http://api.test',
    key: 'pk_1',
    redeem: vi.fn().mockResolvedValue({ ...ATTEMPT, ...options }),
    createPanel: panel => createTaskPanel({
      ...panel,
      attachShadow: host => {
        root = host.attachShadow({ mode: 'open' });
        return root;
      }
    })
  });
  // Another page load in the same tab.
  const reload = () => {
    window.dispatchEvent(new Event('pagehide'));
    panelHosts().forEach(host => host.remove());
    root = null;
    newRecorder();
    return open();
  };
  const click = () => document.querySelector('[data-testid="buy"]').click();
  const newRecorder = () => {
    record = vi.fn(options => {
      record.emit = options.emit;
      record.address = address();
      options.emit({ type: 4, timestamp: Date.now(), data: { href: window.location.href } });
      return vi.fn();
    });
    record.addCustomEvent = (tag, payload) => record.emit({ type: 5, timestamp: Date.now(), data: { tag, payload } });
    record.takeFullSnapshot = vi.fn();
    recorder = createRecorder({ record, transport });
  };

  beforeEach(() => {
    vi.useFakeTimers();
    window.sessionStorage.clear();
    document.body.innerHTML = '<button data-testid="buy">Buy</button>';
    transport = { send: vi.fn().mockResolvedValue(true), end: vi.fn() };
    newRecorder();
    visit('/?bl_code=abc');
  });

  afterEach(() => {
    recorder.stop();
    panelHosts().forEach(host => host.remove());
    vi.useRealTimers();
  });

  it('records an ordinary visit at once, with no panel', () => {
    visit('/');
    open();
    expect(record).toHaveBeenCalledTimes(1);
    expect(panelHosts()).toHaveLength(0);
  });

  it('starts recording once the code is gone, then marks the attempt and shows the task', async () => {
    await open();
    expect(record.address).toBe('/');
    expect(events().map(event => event.data.tag)).toEqual([undefined, 'bl.task.start']);
    expect(events()[1].data.payload).toEqual({ attemptId: ATTEMPT.id, taskId: ATTEMPT.taskId });
    expect(JSON.stringify(transport.send.mock.calls)).not.toMatch(/abc|Order the desk lamp/);
    expect(root.textContent).toContain('Order the desk lamp.');
    expect(visible('.time')).toBe(false);
  });

  it('keeps the panel and the site out of each other\'s way', async () => {
    await open();
    const siteHandler = vi.fn();
    document.body.addEventListener('click', siteHandler);
    document.addEventListener('click', siteHandler);
    button('Hide the task').click();
    expect(visible('.actions')).toBe(false);
    button('Show the task').click();
    expect(visible('.actions')).toBe(true);
    expect(siteHandler).not.toHaveBeenCalled();
    document.querySelector('[data-testid="buy"]').click();
    await recorder.flush();
    const clicks = events().filter(event => event.data.tag === INTERACTION_TAG);
    expect(clicks.map(event => event.data.payload.testId)).toEqual(['buy']);
    expect(panelHosts()[0].className).toBe('bl-block');
    document.removeEventListener('click', siteHandler);
  });

  it.each([['I’m done', 'done'], ['Give up', 'gave_up']])('%s ends the attempt, once', async (label, reason) => {
    await open();
    let arrived;
    transport.send.mockReturnValue(new Promise(resolve => { arrived = resolve; }));
    button(label).click();
    expect(root.textContent).toContain('Saving…');
    expect(button('Give up').disabled).toBe(true);
    // The task is what they agreed to have recorded, so nothing is while it saves.
    const sent = events().length;
    click();
    expect(transport.end).toHaveBeenCalledTimes(1);
    expect(events()).toHaveLength(sent);
    arrived(true);
    await vi.advanceTimersByTimeAsync(0);
    const ends = events().filter(event => event.data.tag === 'bl.task.end');
    expect(ends.map(event => event.data.payload.reason)).toEqual([reason]);
    expect(root.textContent).toContain(MESSAGES.finished[1]);
    expect(visible('.actions')).toBe(false);
  });

  it('records nothing more in this tab once the task is over, until another opens', async () => {
    await open();
    button('I’m done').click();
    await vi.advanceTimersByTimeAsync(0);
    const sent = transport.send.mock.calls.length;
    await reload();
    expect(record).not.toHaveBeenCalled();
    expect(root).toBeNull();
    click();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(transport.send).toHaveBeenCalledTimes(sent);

    visit('/?bl_code=def');
    await reload();
    expect(record).toHaveBeenCalledTimes(1);
    expect(recorder.getAttempt()).toMatchObject({ id: ATTEMPT.id });
  });

  it('stops a page that Back revives after the task ended on a later one', async () => {
    await open();
    const revived = recorder;
    window.dispatchEvent(new Event('pagehide'));
    panelHosts().forEach(host => host.remove());
    // The later page has listeners of its own; only what it stores matters here.
    window.sessionStorage.setItem(STUDY_TAB_KEY, 'over');
    const sent = transport.send.mock.calls.length;
    window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }));
    click();
    await revived.flush();
    expect(transport.send).toHaveBeenCalledTimes(sent);
    expect(panelHosts()).toHaveLength(0);
  });

  it('says when part of the recording could not be saved', async () => {
    await open();
    transport.send.mockResolvedValue(false);
    button('I’m done').click();
    await vi.advanceTimersByTimeAsync(0);
    expect(root.textContent).toContain(MESSAGES.unsaved[1]);
  });

  it('counts down on every page and ends the attempt when the time is up', async () => {
    await open({ timeLimitSeconds: 90 });
    expect(root.querySelector('.time').textContent).toBe('1:30 left');
    await vi.advanceTimersByTimeAsync(30_000);
    window.dispatchEvent(new Event('pagehide'));
    panelHosts().forEach(host => host.remove());
    newRecorder();
    open();
    expect(root.querySelector('.time').textContent).toBe('1:00 left');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(events().at(-1).data.payload.reason).toBe('time_limit');
    expect(root.textContent).toContain(MESSAGES.time_limit[1]);
  });

  it('says the task has ended after a long pause', async () => {
    await open();
    vi.setSystemTime(Date.now() + SESSION_IDLE_MS + 1);
    button('I’m done').click();
    await vi.advanceTimersByTimeAsync(0);
    expect(root.textContent).toContain(MESSAGES.idle[1]);
    expect(events().some(event => event.data.tag === 'bl.task.end')).toBe(false);
  });

  it('records nothing after a long pause, on this page or the next', async () => {
    await open();
    const session = recorder.getSessionId();
    vi.setSystemTime(Date.now() + SESSION_IDLE_MS + 1);
    click();
    await vi.advanceTimersByTimeAsync(1000);
    expect(root.textContent).toContain(MESSAGES.idle[1]);
    click();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(events().some(event => event.data.tag === INTERACTION_TAG)).toBe(false);
    expect(transport.send.mock.calls.every(([id]) => id === session)).toBe(true);
    expect(transport.send.mock.calls.at(-1)[1].checkpoint).toBe(true);
    await reload();
    expect(record).not.toHaveBeenCalled();
  });

  it('says the task has ended when the first thing after a long pause is a page load', async () => {
    await open();
    await recorder.flush();
    vi.setSystemTime(Date.now() + SESSION_IDLE_MS + 1);
    await reload();
    expect(root.textContent).toContain(MESSAGES.idle[1]);
    expect(record).not.toHaveBeenCalled();
  });

  it('records nothing and says so when the code does not work', async () => {
    await startVisit({
      recorder,
      redeem: vi.fn().mockResolvedValue(null),
      createPanel: panel => createTaskPanel({
        ...panel, attachShadow: host => { root = host.attachShadow({ mode: 'open' }); return root; }
      })
    });
    expect(record).not.toHaveBeenCalled();
    expect(root.textContent).toContain(MESSAGES.invalid[0]);
    expect(visible('.actions')).toBe(false);
    expect(recorder.getAttempt()).toBeNull();
  });

  it('records nothing when the page is left while the code is exchanged', async () => {
    startVisit({
      recorder, redeem: () => new Promise(() => {}), createPanel: vi.fn()
    });
    expect(address()).toBe('/');
    await reload();
    expect(record).not.toHaveBeenCalled();
    expect(root.textContent).toContain(MESSAGES.invalid[0]);
    // Said once.
    await reload();
    expect(record).not.toHaveBeenCalled();
    expect(root).toBeNull();
  });

  describe('where the browser blocks storage', () => {
    let warn;
    beforeEach(() => {
      warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(() => {
        throw new DOMException('blocked', 'SecurityError');
      });
      newRecorder();
    });
    afterEach(() => vi.restoreAllMocks());

    it('does not start a task, since nothing could end its recording', async () => {
      const redeem = vi.fn();
      await startVisit({
        recorder,
        redeem,
        createPanel: panel => createTaskPanel({
          ...panel, attachShadow: host => { root = host.attachShadow({ mode: 'open' }); return root; }
        })
      });
      expect(redeem).not.toHaveBeenCalled();
      expect(record).not.toHaveBeenCalled();
      expect(root.textContent).toContain(MESSAGES.blocked[1]);
      expect(address()).toBe('/');
    });

    it('records no visit, which could be what follows a task', async () => {
      visit('/');
      await open();
      expect(record).not.toHaveBeenCalled();
      expect(warn).toHaveBeenCalledTimes(1);
    });
  });

  it('records no visit where storage can be read but is full', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    newRecorder();
    const redeem = vi.fn();
    await startVisit({ recorder, redeem, createPanel: vi.fn() });
    expect(redeem).not.toHaveBeenCalled();
    // The reload: no code any more, and no mark either.
    await open();
    expect(address()).toBe('/');
    expect(record).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(1);
    full.mockRestore();
    warn.mockRestore();
  });

  it('leaves nothing but its session behind in an ordinary visit', async () => {
    visit('/');
    await open();
    expect(record).toHaveBeenCalled();
    expect(Object.keys(window.sessionStorage).filter(key => key.startsWith('bl:study-tab'))).toEqual([]);
  });

  it('waits for the page when the script arrives before rrweb can record', async () => {
    const state = vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
    await open();
    expect(panelHosts()).toHaveLength(0);
    expect(recorder.getAttempt()).toBeNull();
    state.mockRestore();
    window.dispatchEvent(new Event('load'));
    expect(recorder.getAttempt()).toMatchObject({ id: ATTEMPT.id });
    expect(panelHosts()).toHaveLength(1);
  });
});
