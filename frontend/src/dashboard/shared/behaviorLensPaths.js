import { getActiveProject } from '../../services/BehaviorLensService';

// Dashboard URLs. Everything about one project lives under /app/p/<slug>; the
// slug in the URL is the active project (see ProjectScope in App.jsx).

export const PROJECT_ROUTE = '/app/p/:projectRef';
export const SESSION_LIST_ROUTE = PROJECT_ROUTE;
export const MENTIONS_AND_NOTES_ROUTE = `${PROJECT_ROUTE}/mentions-and-notes`;
export const PROJECT_SETTINGS_ROUTE = `${PROJECT_ROUTE}/settings`;
export const PROJECT_MEMBERS_ROUTE = `${PROJECT_ROUTE}/members`;
export const SESSION_DETAIL_ROUTE = `${PROJECT_ROUTE}/:sessionId`;
export const NEW_PROJECT_PATH = '/app/new-project';
// Opens the project used last in this browser, else the user's first, else New project.
export const DASHBOARD_HOME_PATH = '/app';
export const INVITATION_ROUTE = '/app/invite/:token';

export const projectPath = (projectRef = getActiveProject()) => (
  `/app/p/${encodeURIComponent(projectRef)}`
);

export const sessionListPath = projectRef => projectPath(projectRef);
export const mentionsAndNotesPath = projectRef => `${projectPath(projectRef)}/mentions-and-notes`;
export const projectSettingsPath = projectRef => `${projectPath(projectRef)}/settings`;
export const projectMembersPath = projectRef => `${projectPath(projectRef)}/members`;
export const sessionPath = (sessionId, projectRef) => (
  `${projectPath(projectRef)}/${encodeURIComponent(sessionId)}`
);
export const invitationPath = token => `/app/invite/${encodeURIComponent(token)}`;

// A session opened from a list returns to that list. Only the active project's
// session list and Mentions & Notes are accepted; anything else falls back to
// the session list.
export const getListReturnPath = value => {
  const lists = [sessionListPath(), mentionsAndNotesPath()];
  const isList = typeof value === 'string'
    && lists.some(list => value === list || value.startsWith(`${list}?`));
  return isList ? value : sessionListPath();
};
