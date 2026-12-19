import { useCallback, useEffect, useState } from 'react';
import { listSessions } from '../../services/BehaviorLensService';
import { buildSavedFilterFilters } from '../saved-filters/behaviorLensSavedFilters';

// The reference rail shows "‹ 4 of 14.1K ›" over a Recent Sessions list. We
// derive the same position from the real session list the reviewer arrived
// from (the `returnTo` query carries their filters), using the existing
// listSessions request — no new endpoint, no fabricated totals.
//
// When the list cannot be loaded, or the current session is not part of it
// (for example a direct link), the header renders an honest unavailable
// state instead of a made-up count.
//
// The list is read in pages until the session is found, so a session far down
// a long list still gets its neighbours. Reading only the first page left
// every later session with "Not in list" and both arrows disabled.
const NAVIGATION_PAGE_SIZE = 200;

const getListItemId = item => item?.id;

export const getReturnToSearch = returnTo => {
  if (typeof returnTo !== 'string') {
    return '';
  }
  const queryIndex = returnTo.indexOf('?');
  return queryIndex === -1 ? '' : returnTo.slice(queryIndex + 1);
};

// "4 of 14.1K" — the reference abbreviates large totals.
export const formatSessionTotal = total => {
  const value = Number(total);
  if (!Number.isFinite(value) || value < 0) {
    return null;
  }
  if (value < 1000) {
    return String(value);
  }
  if (value < 1000000) {
    const thousands = value / 1000;
    return `${thousands < 10 ? thousands.toFixed(1).replace(/\.0$/, '') : Math.round(thousands)}K`;
  }
  const millions = value / 1000000;
  return `${millions < 10 ? millions.toFixed(1).replace(/\.0$/, '') : Math.round(millions)}M`;
};

const buildNeighbour = item => {
  const id = getListItemId(item);
  if (!id) {
    return null;
  }
  return {
    session: item,
    sessionId: id
  };
};

// Finds the session in the filtered list: its position, the total and the
// sessions either side of it, or null when the list does not contain it.
export const findSessionInList = async (sessionId, filters, fetchPage = listSessions) => {
  let offset = 0;
  let previousPageLast = null;
  for (;;) {
    const response = await fetchPage(NAVIGATION_PAGE_SIZE, offset, filters);
    const sessions = Array.isArray(response?.sessions) ? response.sessions : [];
    const reported = Number(response?.total);
    const index = sessions.findIndex(item => getListItemId(item) === sessionId);
    if (index !== -1) {
      let nextItem = sessions[index + 1] || null;
      const more = Number.isFinite(reported) && offset + sessions.length < reported;
      if (!nextItem && more) {
        const following = await fetchPage(1, offset + sessions.length, filters);
        nextItem = Array.isArray(following?.sessions) ? following.sessions[0] || null : null;
      }
      return {
        next: nextItem ? buildNeighbour(nextItem) : null,
        position: offset + index + 1,
        previous: index > 0
          ? buildNeighbour(sessions[index - 1])
          : (previousPageLast ? buildNeighbour(previousPageLast) : null),
        total: Number.isFinite(reported) && reported > 0 ? reported : offset + sessions.length
      };
    }
    offset += sessions.length;
    if (sessions.length < NAVIGATION_PAGE_SIZE
      || (Number.isFinite(reported) && offset >= reported)) {
      return null;
    }
    previousPageLast = sessions[sessions.length - 1];
  }
};

const useRecentSessionNavigation = ({ enabled, returnTo, sessionId }) => {
  const [state, setState] = useState({
    error: false,
    loading: Boolean(enabled),
    next: null,
    position: null,
    previous: null,
    total: null
  });

  useEffect(() => {
    if (!enabled || !sessionId) {
      setState({
        error: false, loading: false, next: null, position: null, previous: null, total: null
      });
      return undefined;
    }

    let active = true;
    // Never leave neighbours from the previous route clickable while the next
    // session list is resolving. Doing so can send a rapid pager sequence back
    // to a stale session and mount two player lifecycles against one route.
    setState({
      error: false, loading: true, next: null, position: null, previous: null, total: null
    });

    const filters = buildSavedFilterFilters(getReturnToSearch(returnTo));
    findSessionInList(sessionId, filters)
      .then(found => {
        if (!active) {
          return;
        }
        // Not in the reviewer's current list: no honest position to show.
        setState(found
          ? { error: false, loading: false, ...found }
          : { error: false, loading: false, next: null, position: null, previous: null, total: null });
      })
      .catch(() => {
        if (active) {
          setState({
            error: true, loading: false, next: null, position: null, previous: null, total: null
          });
        }
      });

    return () => {
      active = false;
    };
  }, [enabled, returnTo, sessionId]);

  const getPositionLabel = useCallback(() => {
    if (state.position === null || state.total === null) {
      return null;
    }
    const total = formatSessionTotal(state.total);
    return total ? `${state.position} of ${total}` : null;
  }, [state.position, state.total]);

  return { ...state, getPositionLabel };
};

export default useRecentSessionNavigation;
