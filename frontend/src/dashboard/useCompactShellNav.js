import {
  useCallback, useEffect, useRef, useState
} from 'react';
import { useLocation } from 'react-router-dom';

// Shared by the shell stylesheet, the stacked navigation and the surfaces that
// compact with it, so every one of them switches at the same width. It lives
// here because this module imports no other BehaviorLens file.
export const SHELL_COMPACT_MAX_WIDTH = 860;
export const SHELL_COMPACT_MEDIA_QUERY = `(max-width: ${SHELL_COMPACT_MAX_WIDTH}px)`;
export const BEHAVIORLENS_SHELL_COLUMN_GAP = 37;

const getCompactMediaQueryList = () => {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return null;
  }

  return window.matchMedia(SHELL_COMPACT_MEDIA_QUERY);
};

// Open/closed is deliberately in-memory. `behaviorlens:saved-filters-expanded:v1`
// keeps the desktop Saved Filters list open, and that preference must not
// reopen the whole stacked navigation on a narrow window.
export const useCompactShellNav = () => {
  const [compact, setCompact] = useState(() => Boolean(getCompactMediaQueryList()?.matches));
  const [expanded, setExpanded] = useState(false);
  const sidebarRef = useRef(null);
  const location = useLocation();

  useEffect(() => {
    const mediaQueryList = getCompactMediaQueryList();
    if (!mediaQueryList) {
      return undefined;
    }

    const handleChange = event => {
      const isCompact = Boolean(event?.matches ?? mediaQueryList.matches);
      setCompact(isCompact);
      if (!isCompact) {
        setExpanded(false);
      }
    };

    handleChange();

    if (typeof mediaQueryList.addEventListener === 'function') {
      mediaQueryList.addEventListener('change', handleChange);
      return () => mediaQueryList.removeEventListener('change', handleChange);
    }

    // Safari below 14 only exposes the deprecated listener API.
    mediaQueryList.addListener(handleChange);
    return () => mediaQueryList.removeListener(handleChange);
  }, []);

  // Choosing a page or a saved filter closes the stacked navigation, the current page
  // included: that is a new location too.
  useEffect(() => {
    setExpanded(false);
  }, [location]);

  // The open navigation lies over the page, so it closes like a menu: on Escape, on a
  // press outside it, and when the page is scrolled. Scrolling the navigation itself,
  // on a short window, is deliberately excluded.
  useEffect(() => {
    if (!compact || !expanded) {
      return undefined;
    }

    const closeFromOutside = event => {
      const { target } = event;
      if (!(target instanceof Element && sidebarRef.current?.contains(target))) {
        setExpanded(false);
      }
    };
    const handleKeyDown = event => {
      if (event.key !== 'Escape') return;
      setExpanded(false);
      sidebarRef.current?.querySelector('[aria-controls]')?.focus();
    };

    document.addEventListener('scroll', closeFromOutside, { capture: true, passive: true });
    document.addEventListener('pointerdown', closeFromOutside, { capture: true });
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('scroll', closeFromOutside, { capture: true });
      document.removeEventListener('pointerdown', closeFromOutside, { capture: true });
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [compact, expanded]);

  const toggleExpanded = useCallback(() => setExpanded(previous => !previous), []);

  return {
    compact, expanded, sidebarRef, toggleExpanded
  };
};

export default useCompactShellNav;
