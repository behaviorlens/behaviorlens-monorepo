import {
  useCallback, useEffect, useRef, useState
} from 'react';
import {
  getMe,
  isUnauthorizedError,
  onSignedOut,
  register as registerRequest,
  signIn as signInRequest,
  signOut as signOutRequest
} from '../services/BehaviorLensService';
import { getLocalStorage } from '../lib/storage';

export const AUTH_LOADING = 'loading';
export const AUTH_SIGNED_OUT = 'signedOut';
export const AUTH_SIGNED_IN = 'signedIn';
export const AUTH_UNAVAILABLE = 'unavailable';

export const LAST_PROJECT_STORAGE_KEY = 'behaviorlens:last-project:v1';

export const readLastProject = () => {
  try {
    return getLocalStorage()?.getItem(LAST_PROJECT_STORAGE_KEY) || '';
  } catch (error) {
    return '';
  }
};

export const rememberLastProject = slug => {
  try {
    getLocalStorage()?.setItem(LAST_PROJECT_STORAGE_KEY, slug);
  } catch (error) {
    // Storage is full or blocked: /app opens the first project next time.
  }
};

// One of the user's projects by slug or id, or null.
export const findProject = (projects, projectRef) => (
  (Array.isArray(projects) ? projects : [])
    .find(project => project.slug === projectRef || project.id === projectRef)
  || null
);

// The project /app opens: the last one used when the user still belongs to it,
// otherwise the first they belong to. Null when they belong to none.
export const pickProject = (projects, lastProjectRef = readLastProject()) => (
  findProject(projects, lastProjectRef) || (Array.isArray(projects) ? projects[0] : null) || null
);

// The user shape the dashboard reads from UserContext.
const toUser = user => ({
  username: user?.username || '',
  displayName: user?.display_name || user?.username || '',
  email: user?.email || '',
  avatarUrl: user?.avatar_url || ''
});

const EMPTY = { user: null, projects: [] };
const signedOut = { status: AUTH_SIGNED_OUT, ...EMPTY };

const signedIn = me => ({
  status: AUTH_SIGNED_IN,
  user: toUser(me?.user),
  projects: Array.isArray(me?.projects) ? me.projects : []
});

// Who is signed in and which projects they belong to, read from GET /me, with
// signIn, register and signOut actions. Any API call that later answers 401 (the
// sign-in expired) returns the app to signed out.
export const useAuthSession = () => {
  const [session, setSession] = useState({ status: AUTH_LOADING, ...EMPTY });
  const requestRef = useRef(0);

  // Reads /me again: after joining or creating a project, the list has changed.
  // Resolves with the user's projects, or null when the user is not signed in.
  const load = useCallback(() => {
    requestRef.current += 1;
    const request = requestRef.current;
    setSession(current => (
      current.status === AUTH_SIGNED_IN ? current : { ...current, status: AUTH_LOADING }
    ));
    return getMe()
      .then(me => {
        const next = signedIn(me);
        if (request === requestRef.current) setSession(next);
        return next.projects;
      })
      .catch(error => {
        if (request === requestRef.current) {
          setSession(isUnauthorizedError(error)
            ? signedOut
            : { status: AUTH_UNAVAILABLE, ...EMPTY });
        }
        return null;
      });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    onSignedOut(() => {
      requestRef.current += 1;
      setSession(signedOut);
    });
    return () => onSignedOut(null);
  }, []);

  // Both reject with the API's error (wrong password, taken username, ...).
  const signIn = useCallback(credentials => {
    requestRef.current += 1;
    return signInRequest(credentials).then(me => {
      setSession(signedIn(me));
    });
  }, []);

  const register = useCallback(account => {
    requestRef.current += 1;
    return registerRequest(account).then(me => {
      setSession(signedIn(me));
    });
  }, []);

  const signOut = useCallback(() => {
    requestRef.current += 1;
    // Signed out here whatever the API says: a failed call means the sign-in is gone or
    // unreachable, and the next visit asks the API again.
    return signOutRequest().catch(() => null).then(() => {
      setSession(signedOut);
    });
  }, []);

  return {
    ...session, register, reload: load, signIn, signOut
  };
};
