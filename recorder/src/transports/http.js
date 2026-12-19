// HTTP transport for human sessions: batches go to the ingest API, gzip
// compressed when the browser supports it, in order, with retries.

const RETRYABLE = status => status === 0 || status === 408 || status === 429 || status >= 500;
const KEEPALIVE_LIMIT = 60_000; // browsers cap keepalive bodies at 64 KB in total
const MAX_DELAY_MS = 30_000;

export const gzipBody = async text => {
  if (typeof CompressionStream === 'undefined') return null;
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Response(stream).blob();
};

export const createHttpTransport = ({
  api,
  key,
  fetch: send = (...args) => globalThis.fetch(...args),
  compress = gzipBody,
  maxAttempts = 5,
  baseDelayMs = 1000,
  wait = ms => new Promise(resolve => { setTimeout(resolve, ms); }),
  win = globalThis,
  onLimitReached = () => {}
}) => {
  const base = String(api).replace(/\/$/, '');
  let queue = Promise.resolve();
  let finals = Promise.resolve();
  const blocked = new Set();

  const post = async (sessionId, batch, final) => {
    const text = JSON.stringify(batch);
    const headers = { 'Content-Type': 'application/json', 'X-BL-Project-Key': key };
    // The final flush happens while the page unloads: no time to compress.
    let body = text;
    if (!final) {
      const compressed = await compress(text);
      if (compressed) {
        body = compressed;
        headers['Content-Encoding'] = 'gzip';
      }
    }
    const response = await send(`${base}/ingest/v1/sessions/${sessionId}/events`, {
      method: 'POST',
      headers,
      body,
      credentials: 'omit',
      keepalive: final && text.length < KEEPALIVE_LIMIT
    });
    let complete = true;
    if (batch.checkpoint && response.status < 300) {
      // Only the API knows about batches that earlier pages of the visit could not send.
      const answer = await response.json().catch(() => null);
      complete = answer?.complete !== false;
    }
    return { status: response.status, complete };
  };

  // Resolves to whether the batch arrived and, for a checkpoint, whether the API also has
  // every batch before it. It tries `maxAttempts` times, once when
  // `final` (the page is going away), or until it arrives with `untilDelivered`.
  const deliver = async (sessionId, batch, { final = false, untilDelivered = false } = {}) => {
    if (blocked.has(sessionId)) return false;
    for (let attempt = 1; ; attempt += 1) {
      let status;
      let complete;
      try {
        ({ status, complete } = await post(sessionId, batch, final));
      } catch (error) {
        status = 0; // network failure
      }
      if (status >= 200 && status < 300) return complete;
      if (status === 413) {
        // This session hit its storage limit; stop sending it.
        blocked.add(sessionId);
        onLimitReached(sessionId);
        return false;
      }
      if (!RETRYABLE(status) || final || (attempt >= maxAttempts && !untilDelivered)) return false;
      await wait(Math.min(baseDelayMs * 2 ** (attempt - 1), MAX_DELAY_MS));
    }
  };

  return {
    send(sessionId, batch, options = {}) {
      // A final batch goes at once: the page may be gone before the queue drains.
      if (options.final) {
        const delivered = deliver(sessionId, batch, options);
        finals = Promise.all([finals, delivered]);
        return delivered;
      }
      // The end of an attempt waits for final batches too, so the answer covers them.
      const before = options.untilDelivered ? Promise.all([queue, finals]) : queue;
      queue = before.then(() => deliver(sessionId, batch, options));
      return queue;
    },
    // Goes after the batches: one that arrives later opens the session again. A page
    // that is going away cannot wait for them.
    end(sessionId) {
      let ended = false;
      const sendEnd = () => {
        if (ended) return;
        ended = true;
        win.removeEventListener?.('pagehide', sendEnd);
        try {
          send(`${base}/ingest/v1/sessions/${sessionId}/end`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ key }),
            credentials: 'omit',
            keepalive: true
          }).catch(() => {});
        } catch (error) { /* page unloading */ }
      };
      win.addEventListener?.('pagehide', sendEnd);
      return Promise.all([queue, finals]).then(sendEnd);
    },
    // For tests: resolves once queued batches are delivered.
    idle: () => queue
  };
};
