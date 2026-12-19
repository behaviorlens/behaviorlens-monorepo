import { describe, expect, it, vi } from 'vitest';
import { createBridgeTransport } from '../src/transports/bridge';
import { createHttpTransport } from '../src/transports/http';

const response = status => ({ status });
const noWait = () => Promise.resolve();
const plain = () => Promise.resolve(null); // no compression in tests

describe('createHttpTransport', () => {
  it('posts batches in order with the project key', async () => {
    const fetch = vi.fn().mockResolvedValue(response(202));
    const transport = createHttpTransport({ api: 'http://api.test/', key: 'pk_1', fetch, compress: plain, wait: noWait });
    transport.send('s1', { seq: 0, events: [1] });
    transport.send('s1', { seq: 1, events: [2] });
    await transport.idle();
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      'http://api.test/ingest/v1/sessions/s1/events',
      'http://api.test/ingest/v1/sessions/s1/events'
    ]);
    expect(fetch.mock.calls.map(([, init]) => JSON.parse(init.body).seq)).toEqual([0, 1]);
    expect(fetch.mock.calls[0][1].headers['X-BL-Project-Key']).toBe('pk_1');
  });

  it('retries network failures and 5xx with backoff, then succeeds', async () => {
    const fetch = vi.fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(response(503))
      .mockResolvedValueOnce(response(202));
    const wait = vi.fn(noWait);
    const transport = createHttpTransport({ api: 'http://api.test', key: 'k', fetch, compress: plain, wait });
    await transport.send('s1', { seq: 0, events: [] });
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(wait.mock.calls.map(([ms]) => ms)).toEqual([1000, 2000]);
  });

  it('gives up after five tries, or keeps on until delivered when asked', async () => {
    const down = vi.fn().mockResolvedValue(response(503));
    const giveUp = createHttpTransport({ api: 'http://api.test', key: 'k', fetch: down, compress: plain, wait: noWait });
    await expect(giveUp.send('s1', { seq: 0, events: [] })).resolves.toBe(false);
    expect(down).toHaveBeenCalledTimes(5);

    let calls = 0;
    const fetch = vi.fn(async () => {
      calls += 1;
      return response(calls < 12 ? 503 : 202);
    });
    const wait = vi.fn(noWait);
    const persist = createHttpTransport({ api: 'http://api.test', key: 'k', fetch, compress: plain, wait });
    await expect(persist.send('s1', { seq: 0, events: [] }, { untilDelivered: true })).resolves.toBe(true);
    expect(calls).toBe(12);
    expect(Math.max(...wait.mock.calls.map(([ms]) => ms))).toBe(30_000);
  });

  it('says whether the API has everything, not only the last batch', async () => {
    const answer = complete => ({ status: 202, json: async () => ({ complete }) });
    const fetch = vi.fn(async (url, init) => answer(JSON.parse(init.body).seq === 2));
    const transport = createHttpTransport({ api: 'http://api.test', key: 'k', fetch, compress: plain, wait: noWait });
    const last = seq => transport.send('s1', { seq, events: [], checkpoint: true }, { untilDelivered: true });
    await expect(last(1)).resolves.toBe(false);
    await expect(last(2)).resolves.toBe(true);
  });

  it('waits for a final batch before the one that ends an attempt', async () => {
    let arrive;
    const fetch = vi.fn((url, init) => (JSON.parse(init.body).seq === 0
      ? new Promise(resolve => { arrive = () => resolve(response(202)); })
      : Promise.resolve(response(202))));
    const transport = createHttpTransport({ api: 'http://api.test', key: 'k', fetch, compress: plain, wait: noWait });
    transport.send('s1', { seq: 0, events: [] }, { final: true });
    const ended = transport.send('s1', { seq: 1, events: [] }, { untilDelivered: true });
    await new Promise(resolve => { setTimeout(resolve, 0); });
    expect(fetch).toHaveBeenCalledTimes(1);
    arrive();
    await ended;
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('drops batches the server rejects as invalid', async () => {
    const fetch = vi.fn().mockResolvedValue(response(401));
    const transport = createHttpTransport({ api: 'http://api.test', key: 'k', fetch, compress: plain, wait: noWait });
    await transport.send('s1', { seq: 0, events: [] });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('stops sending a session that reached its storage limit', async () => {
    const fetch = vi.fn().mockResolvedValue(response(413));
    const onLimitReached = vi.fn();
    const transport = createHttpTransport({ api: 'http://api.test', key: 'k', fetch, compress: plain, wait: noWait, onLimitReached });
    await transport.send('s1', { seq: 0, events: [] });
    await transport.send('s1', { seq: 1, events: [] });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(onLimitReached).toHaveBeenCalledWith('s1');
  });

  it('gzips normal batches and sends the final one plain with keepalive', async () => {
    const fetch = vi.fn().mockResolvedValue(response(202));
    const compress = vi.fn(async text => new Blob([`gz:${text}`]));
    const transport = createHttpTransport({ api: 'http://api.test', key: 'k', fetch, compress, wait: noWait });
    await transport.send('s1', { seq: 0, events: [] });
    transport.send('s1', { seq: 1, events: [] }, { final: true });
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    expect(fetch.mock.calls[0][1].headers['Content-Encoding']).toBe('gzip');
    expect(fetch.mock.calls[1][1]).toMatchObject({ keepalive: true, body: '{"seq":1,"events":[]}' });
  });

  it('ends a session after its last batches arrived, or at once when the page goes away', async () => {
    const setUp = () => {
      const arrivals = [];
      const fetch = vi.fn(url => (url.endsWith('/end')
        ? Promise.resolve(response(200))
        : new Promise(resolve => { arrivals.push(() => resolve(response(202))); })));
      const win = new EventTarget();
      const transport = createHttpTransport({
        api: 'http://api.test', key: 'k', fetch, compress: plain, wait: noWait, win
      });
      const ends = () => fetch.mock.calls.filter(([url]) => url.endsWith('/s1/end')).length;
      transport.send('s1', { seq: 0, events: [] });
      transport.send('s1', { seq: 1, events: [] }, { final: true });
      return { arrivals, ended: transport.end('s1'), ends, win };
    };

    const waiting = setUp();
    await vi.waitFor(() => expect(waiting.arrivals).toHaveLength(2));
    waiting.arrivals[0]();
    await noWait();
    expect(waiting.ends()).toBe(0);
    waiting.arrivals[1]();
    await waiting.ended;
    expect(waiting.ends()).toBe(1);

    const leaving = setUp();
    leaving.win.dispatchEvent(new Event('pagehide'));
    expect(leaving.ends()).toBe(1);
    await vi.waitFor(() => expect(leaving.arrivals).toHaveLength(2));
    leaving.arrivals.forEach(arrive => arrive());
    await leaving.ended;
    expect(leaving.ends()).toBe(1);
  });
});

describe('createBridgeTransport', () => {
  it('hands batches and the end call to the exposed bridge function', async () => {
    const bridge = vi.fn().mockResolvedValue(undefined);
    const transport = createBridgeTransport({ win: { __blBridge: bridge } });
    await transport.send('s1', { seq: 0, events: [] });
    await transport.end('s1');
    expect(bridge.mock.calls).toEqual([['events', 's1', { seq: 0, events: [] }], ['end', 's1', null]]);
  });
});
