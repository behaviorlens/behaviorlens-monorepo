import { useCallback, useEffect, useState } from 'react';
import { useVisibleInterval } from '../../lib/useVisibleInterval';
import { listSessionSignals } from '../../services/BehaviorLensService';

// Signals are found a little after the visit ends, so until then this looks again.
const REFRESH_MS = 15_000;
const NO_SIGNALS = [];

// The session's signals (rage clicks, dead clicks and so on), or none while they are not
// known. They only add to the Activity Log, so it does without them when they fail to load.
const useSessionSignals = sessionId => {
  const [answer, setAnswer] = useState({ items: NO_SIGNALS, ready: true, sessionId });

  const load = useCallback(() => (
    listSessionSignals(sessionId).then(({ items, ready }) => ({ items, ready, sessionId }))
  ), [sessionId]);

  useEffect(() => {
    if (!sessionId) return undefined;
    let active = true;
    load().then(next => {
      if (active) setAnswer(next);
    }).catch(() => {});
    return () => {
      active = false;
    };
  }, [load, sessionId]);

  const current = answer.sessionId === sessionId;
  const refresh = () => load()
    .then(next => setAnswer(now => (now.sessionId === next.sessionId ? next : now)))
    .catch(() => {});
  useVisibleInterval(refresh, REFRESH_MS, { enabled: current && !answer.ready });

  return current ? answer.items : NO_SIGNALS;
};

export default useSessionSignals;
