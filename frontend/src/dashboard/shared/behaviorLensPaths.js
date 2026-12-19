import { getActiveProject } from '../../services/BehaviorLensService';

// Dashboard URLs. Everything about one project lives under /app/p/<slug>; the
// slug in the URL is the active project (see ProjectScope in App.jsx).

export const PROJECT_ROUTE = '/app/p/:projectRef';
export const SESSION_LIST_ROUTE = PROJECT_ROUTE;
export const MENTIONS_AND_NOTES_ROUTE = `${PROJECT_ROUTE}/mentions-and-notes`;
export const PROJECT_SETTINGS_ROUTE = `${PROJECT_ROUTE}/settings`;
export const PROJECT_MEMBERS_ROUTE = `${PROJECT_ROUTE}/members`;
export const TASKS_ROUTE = `${PROJECT_ROUTE}/tasks`;
export const NEW_TASK_ROUTE = `${TASKS_ROUTE}/new`;
export const TASK_ROUTE = `${TASKS_ROUTE}/:taskId`;
export const STUDIES_ROUTE = `${PROJECT_ROUTE}/studies`;
export const NEW_STUDY_ROUTE = `${STUDIES_ROUTE}/new`;
export const STUDY_DETAIL_ROUTE = `${STUDIES_ROUTE}/:studyId`;
export const SESSION_DETAIL_ROUTE = `${PROJECT_ROUTE}/:sessionId`;
export const NEW_PROJECT_PATH = '/app/new-project';
// Opens the project used last in this browser, else the user's first, else New project.
export const DASHBOARD_HOME_PATH = '/app';
export const INVITATION_ROUTE = '/app/invite/:token';
// The page study participants get: outside /app, since it needs no account.
export const STUDY_ROUTE = '/study/:token';

export const projectPath = (projectRef = getActiveProject()) => (
  `/app/p/${encodeURIComponent(projectRef)}`
);

export const sessionListPath = projectRef => projectPath(projectRef);
export const mentionsAndNotesPath = projectRef => `${projectPath(projectRef)}/mentions-and-notes`;
export const projectSettingsPath = projectRef => `${projectPath(projectRef)}/settings`;
export const projectMembersPath = projectRef => `${projectPath(projectRef)}/members`;
export const tasksPath = projectRef => `${projectPath(projectRef)}/tasks`;
export const newTaskPath = projectRef => `${tasksPath(projectRef)}/new`;
export const taskPath = (taskId, projectRef) => (
  `${tasksPath(projectRef)}/${encodeURIComponent(taskId)}`
);
export const studiesPath = projectRef => `${projectPath(projectRef)}/studies`;
export const newStudyPath = projectRef => `${studiesPath(projectRef)}/new`;
export const studyPath = (studyId, projectRef) => (
  `${studiesPath(projectRef)}/${encodeURIComponent(studyId)}`
);
// What participants open.
export const studyLinkPath = token => `/study/${encodeURIComponent(token)}`;
export const sessionPath = (sessionId, projectRef) => (
  `${projectPath(projectRef)}/${encodeURIComponent(sessionId)}`
);
export const invitationPath = token => `/app/invite/${encodeURIComponent(token)}`;

// The session workspace's query key for the rail view to open, and its value for the
// Task evaluation tab.
export const RAIL_VIEW_QUERY_KEY = 'rail';
export const TASK_EVALUATION_RAIL_VIEW = 'taskEvaluation';

// A session opened at its Task evaluation tab; offsetMs also opens it at that moment.
export const sessionEvaluationLocation = (sessionId, { offsetMs = null, returnTo = '' } = {}) => {
  const params = new URLSearchParams({ [RAIL_VIEW_QUERY_KEY]: TASK_EVALUATION_RAIL_VIEW });
  if (Number.isFinite(offsetMs)) params.set('t', String(Math.max(0, offsetMs) / 1000));
  if (returnTo) params.set('returnTo', returnTo);
  return { pathname: sessionPath(sessionId), search: `?${params.toString()}` };
};

// A session opened from a list returns to that list. Only the active project's
// session list, Mentions & Notes and study pages are accepted; anything else falls
// back to the session list.
export const getListReturnPath = value => {
  const lists = [sessionListPath(), mentionsAndNotesPath()];
  const isList = typeof value === 'string' && (
    lists.some(list => value === list || value.startsWith(`${list}?`))
    || (value.startsWith(`${studiesPath()}/`) && /^[0-9a-f]{36}$/.test(value.slice(studiesPath().length + 1)))
  );
  return isList ? value : sessionListPath();
};
