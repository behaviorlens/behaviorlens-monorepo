// Collects events and hands them on in batches: every `intervalMs`, whenever
// `maxEvents` pile up, and once more (final) when the page is being hidden.

export const createBatcher = ({
  onBatch,
  maxEvents = 500,
  intervalMs = 5000,
  setInterval: startTimer = (fn, ms) => globalThis.setInterval(fn, ms),
  clearInterval: stopTimer = id => globalThis.clearInterval(id)
}) => {
  let buffer = [];
  let timer = null;

  // Returns what onBatch returns. `evenIfEmpty` sends a batch without events, for
  // what else the batch has to say.
  const flush = ({ final = false, evenIfEmpty = false, ...info } = {}) => {
    if (!buffer.length && !evenIfEmpty) return undefined;
    const events = buffer;
    buffer = [];
    return onBatch(events, { final, ...info });
  };

  return {
    add(event) {
      buffer.push(event);
      if (buffer.length >= maxEvents) flush();
    },
    flush,
    start() {
      if (timer === null) timer = startTimer(() => flush(), intervalMs);
    },
    stop() {
      if (timer !== null) stopTimer(timer);
      timer = null;
    },
    size: () => buffer.length
  };
};
