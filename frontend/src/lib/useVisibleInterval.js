import { useEffect, useRef } from 'react';

/**
 * Calls `callback` every `intervalMs` while the tab is visible, and once when the
 * tab becomes visible again, so a background tab makes no requests. The latest
 * `callback` is always the one called; `enabled: false` pauses it.
 *
 *   useVisibleInterval(refresh, 30000)
 */
export const useVisibleInterval = (callback, intervalMs, { enabled = true } = {}) => {
  const callbackRef = useRef(callback);
  callbackRef.current = callback;

  useEffect(() => {
    if (!enabled) {
      return undefined;
    }
    const run = () => {
      if (document.visibilityState === 'visible') {
        callbackRef.current();
      }
    };
    const timer = setInterval(run, intervalMs);
    document.addEventListener('visibilitychange', run);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', run);
    };
  }, [enabled, intervalMs]);
};
