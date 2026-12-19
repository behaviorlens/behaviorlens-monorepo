import { useEffect, useState } from 'react';
import { listAttempts } from '../../services/BehaviorLensService';

// Whether a session has any task attempt: true, false, or null while unknown.
// A failed request answers true, so the Task evaluation tab stays and shows
// its own error rather than vanishing.
const useSessionHasAttempts = sessionId => {
  const [answer, setAnswer] = useState({ hasAttempts: null, sessionId });

  useEffect(() => {
    let active = true;
    setAnswer({ hasAttempts: null, sessionId });
    listAttempts({ sessionId, limit: 1 })
      .then(response => Array.isArray(response?.items) && response.items.length > 0)
      .catch(() => true)
      .then(hasAttempts => {
        if (active) setAnswer({ hasAttempts, sessionId });
      });
    return () => {
      active = false;
    };
  }, [sessionId]);

  // An answer about the previous session is no answer about this one.
  return answer.sessionId === sessionId ? answer.hasAttempts : null;
};

export default useSessionHasAttempts;
