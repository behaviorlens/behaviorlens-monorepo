import { createAxiosInstance, setUnauthorizedHandler } from './httpClient';

// One client for the BehaviorLens API.
const api = createAxiosInstance('/api/v1');

// The project in the dashboard URL (/app/p/<slug>/...). The route sets it before
// any page renders, and every project-scoped call below uses it.
let activeProjectRef = '';

export const setActiveProject = projectRef => {
  activeProjectRef = projectRef || '';
};

export const getActiveProject = () => activeProjectRef;

const projectPath = (path = '') => `projects/${encodeURIComponent(activeProjectRef)}${path}`;

// Sign-in. Each answers { user, projects: [{ id, slug, name, role }], csrf_token }.
// A 401 from these is an answer ("not signed in", "wrong password"), not a lost session.
const expectsUnauthorized = { interceptorConfig: { expectsUnauthorized: true } };

export const getMe = () => api.get('me', expectsUnauthorized);

export const signIn = ({ username, password }) => api.post(
  'auth/login',
  { username, password },
  expectsUnauthorized
);

export const register = ({
  username, email, displayName, password
}) => api.post(
  'auth/register',
  {
    username, email, display_name: displayName, password
  },
  expectsUnauthorized
);

export const signOut = () => api.post('auth/logout', null, expectsUnauthorized);

// Invitations. The token comes from an invitation link (/app/invite/<token>).

// { project_name, role } for a link that can still be used; 404 otherwise.
export const getInvitation = token => api.get(`auth/invitations/${encodeURIComponent(token)}`);

// { project: { id, slug, name, role } } once the signed-in user has joined.
export const acceptInvitation = token => api.post(
  `auth/invitations/${encodeURIComponent(token)}/accept`
);

// Taking part in a study. The token comes from the study's link (/study/<token>), and no
// sign-in is needed. Joining answers the participant's own token, sent as a header after.
const asParticipant = participantToken => ({
  headers: participantToken ? { 'X-BL-Participant': participantToken } : {}
});

// { name, consent_text, consent_version, joined, tasks: [{ id, title, instructions,
// time_limit_seconds, state: 'todo' | 'running' | 'finished' }] }
export const getStudyInvitation = (token, participantToken = '') => api.get(
  `study-links/${encodeURIComponent(token)}`,
  asParticipant(participantToken)
);

// { participant_token }. consentVersion is of the text the person read.
export const joinStudy = (token, consentVersion) => api.post(
  `study-links/${encodeURIComponent(token)}/participants`,
  { consent_version: consentVersion }
);

// { start_url, attempt_id }: the task's address with a code that works once.
export const startStudyTask = (token, participantToken, taskId) => api.post(
  `study-links/${encodeURIComponent(token)}/attempts`,
  { task_id: taskId },
  asParticipant(participantToken)
);

// The task's tab was closed at this time (milliseconds), which its recording cannot tell.
export const reportTaskTabClosed = (token, participantToken, attemptId, closedAt) => api.post(
  `study-links/${encodeURIComponent(token)}/attempts/${encodeURIComponent(attemptId)}/tab-closed`,
  { closed_at_ms: closedAt },
  asParticipant(participantToken)
);

// { token, role, project, expires_at }; owners only. The token is shown once.
export const createInvitation = (role = 'member') => api.post(projectPath('/invitations'), { role });

// Projects. Each answers the project's settings:
// { id, name, slug, site_url, ingest_key, allowed_origins, retention_days, snippet, ... }.

// The API makes the URL name from the name, numbered when taken (shop-2).
export const createProject = ({ name, siteUrl }) => api.post('projects', { name, site_url: siteUrl });

export const getProject = () => api.get(projectPath());

// The owner only. Replaces all four settings.
export const updateProject = ({
  name, siteUrl, allowedOrigins, retentionDays
}) => api.put(projectPath(), {
  name,
  site_url: siteUrl,
  allowed_origins: allowedOrigins,
  retention_days: retentionDays
});

// The owner only. Deletes the project and everything in it; `name` must be the
// project's name, typed to confirm.
export const deleteProject = name => api.delete(projectPath(), { data: { name } });

// The owner only. Snippets carrying the old key stop recording.
export const rotateIngestKey = () => api.post(projectPath('/ingest-key'));

// [{ username, displayName, email, avatarUrl, role }] for the active project.
export const listProjectMembers = () => api.get(projectPath('/users')).then(content => (
  (Array.isArray(content?.items) ? content.items : []).map(user => ({
    username: user.username,
    displayName: user.display_name || user.username,
    email: user.email || '',
    avatarUrl: user.avatar_url || '',
    role: user.role
  }))
));

// The owner only. role: 'admin' or 'member'. Answers the person as the API lists them.
export const setProjectMemberRole = (username, role) => api.put(
  projectPath(`/users/${encodeURIComponent(username)}`),
  { role }
);

// The owner removes admins and members, admins remove members, and with your own
// username it leaves the project (not for the owner).
export const removeProjectMember = username => api.delete(
  projectPath(`/users/${encodeURIComponent(username)}`)
);

// Runs the handler when any other call finds the sign-in gone (HTTP 401).
export const onSignedOut = handler => setUnauthorizedHandler(handler);

export const isUnauthorizedError = error => error?.response?.status === 401;

export const REPLAY_TOO_LARGE_CODE = 'BEHAVIORLENS_REPLAY_TOO_LARGE';

// The replay-size guard can surface either as an HTTP 413, a responseCode
// of 413, or an explicit error code in the body. Detect all agreed shapes so the
// UI can show a clear "too large" state.
export const isReplayTooLargeError = error => {
  const response = error?.response || error || {};
  if (response.status === 413 || error?.status === 413) {
    return true;
  }

  const body = response.data ?? error?.data ?? {};
  if (Number(body.responseCode) === 413) {
    return true;
  }

  const code = body.errorCode || body.error_code || body.code || body.error;
  return typeof code === 'string' && code.toUpperCase() === REPLAY_TOO_LARGE_CODE;
};

// Sorts the API applies; other sort options are applied client-side.
const SERVER_SORTS = new Set(['newest', 'oldest', 'events_desc', 'events_asc']);

const sessionFilterParams = ({
  q, status, sitePath, username, minEvents, dateFrom, dateTo, source, sort
} = {}) => {
  const params = {};
  if (q && String(q).trim()) params.q = String(q).trim();
  if (status && status !== 'all') params.status = status;
  if (sitePath) params.site_path = sitePath;
  if (username) params.username = username;
  if (Number(minEvents) > 0) params.min_events = Number(minEvents);
  if (dateFrom) params.date_from = dateFrom;
  if (dateTo) params.date_to = dateTo;
  if (source) params.source = source;
  if (SERVER_SORTS.has(sort)) params.sort = sort;
  return params;
};

// { total, sessions: [row] } for one page of the filtered session list.
export const listSessions = (limit = 50, offset = 0, filters = {}) => api.get(projectPath('/sessions'), {
  params: { limit, offset, ...sessionFilterParams(filters) }
});

// { session_id, event_count, meta, events } for one session.
export const getReplay = sessionId => api.get(
  projectPath(`/sessions/${encodeURIComponent(sessionId)}/replay`)
);

// Tasks: what someone is asked to do on the site, and how an attempt at it is graded.
// The criteria format is in backend/app/criteria.py.

const taskPath = taskId => projectPath(`/tasks/${encodeURIComponent(taskId)}`);
const studyPath = studyId => projectPath(`/studies/${encodeURIComponent(studyId)}`);
const sessionSubpath = (sessionId, suffix) => projectPath(
  `/sessions/${encodeURIComponent(sessionId)}${suffix}`
);

const taskBody = ({
  title, instructions, startUrl, successCriteria, failureCriteria, timeLimitSeconds
}) => ({
  title,
  instructions,
  start_url: startUrl,
  success_criteria: successCriteria,
  failure_criteria: failureCriteria || null,
  time_limit_seconds: timeLimitSeconds || null
});

export const listTasks = ({ limit = 200, offset = 0 } = {}) => api.get(projectPath('/tasks'), {
  params: { limit, offset }
});

export const getTask = taskId => api.get(taskPath(taskId));

export const createTask = task => api.post(projectPath('/tasks'), taskBody(task));

// A change to anything but the title is a new version, which earlier attempts are graded
// against again.
export const updateTask = (taskId, task) => api.put(taskPath(taskId), taskBody(task));

// Only a task that no study or attempt uses.
export const deleteTask = taskId => api.delete(taskPath(taskId));

export const listTaskVersions = taskId => api.get(`${taskPath(taskId)}/versions`);

// The pages, interactions and site events of a recording, as rules to choose from.
export const listRecordedRules = sessionId => api.get(sessionSubpath(sessionId, '/recorded-rules'));

// What criteria would say about a recording. Stores nothing.
export const tryCriteria = (sessionId, {
  successCriteria, failureCriteria, timeLimitSeconds
}) => api.post(sessionSubpath(sessionId, '/try-criteria'), {
  success_criteria: successCriteria,
  failure_criteria: failureCriteria || null,
  time_limit_seconds: timeLimitSeconds || null
});

// Studies: tasks given to people through a link, in order.

const studyBody = ({ name, consentText, taskIds }) => ({
  name, consent_text: consentText, task_ids: taskIds
});

export const listStudies = ({ limit = 200, offset = 0 } = {}) => api.get(projectPath('/studies'), {
  params: { limit, offset }
});

export const getStudy = studyId => api.get(studyPath(studyId));

export const createStudy = study => api.post(projectPath('/studies'), studyBody(study));

// status: 'draft', 'open' or 'closed'.
export const updateStudy = (studyId, study) => api.put(
  studyPath(studyId),
  { ...studyBody(study), status: study.status }
);

// Only a study nobody has taken part in.
export const deleteStudy = studyId => api.delete(studyPath(studyId));

// Attempts at tasks, with their results. Filters: taskId, studyId, sessionId, outcome.
export const listAttempts = ({
  taskId, studyId, sessionId, outcome, limit = 200, offset = 0
} = {}) => api.get(projectPath('/attempts'), {
  params: {
    ...(taskId ? { task_id: taskId } : {}),
    ...(studyId ? { study_id: studyId } : {}),
    ...(sessionId ? { session_id: sessionId } : {}),
    ...(outcome ? { outcome } : {}),
    limit,
    offset
  }
});

// Every result an attempt has had, newest first.
export const listAttemptEvaluations = attemptId => api.get(
  projectPath(`/attempts/${encodeURIComponent(attemptId)}/evaluations`)
);

// { ready, items }: what suggests trouble in a session. Never part of an outcome.
export const listSessionSignals = sessionId => api.get(sessionSubpath(sessionId, '/signals'));

// Collaboration: Saved Filters, session metadata, notes and replies, Mentions &
// Notes, reviews and the project's users. Every function here has a caller in the
// dashboard and a contract test (tests/e2e/contract.spec.mjs); docs/api-contract.md
// describes the requests and responses.

export const BEHAVIORLENS_REVIEW_STATUSES = [
  'in_review',
  'resolved'
];

export const BEHAVIORLENS_REVIEW_PRIORITIES = ['low', 'medium', 'high', 'critical'];

const savedFilterBody = ({ name, filters }) => ({ name, filters });
const noteBody = text => ({ text });
// The ids ingest accepts: 8 to 64 letters, digits, - or _.
const SESSION_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;
const metadataPath = sessionId => projectPath(`/sessions/${sessionId}/metadata`);
const notesPath = sessionId => projectPath(`/sessions/${sessionId}/notes`);
const inboxPath = (suffix = '') => projectPath(`/mentions-and-notes${suffix}`);
const repliesPath = noteId => projectPath(`/notes/${noteId}/replies`);
const reviewPath = sessionId => projectPath(`/reviews/${sessionId}`);
const aiSummaryPath = sessionId => projectPath(`/sessions/${sessionId}/ai-summary`);
const enteredPath = sessionId => projectPath(`/sessions/${sessionId}/entered`);

const requireSessionId = sessionId => {
  if (!SESSION_ID_PATTERN.test(sessionId)) {
    return Promise.reject(new Error('A valid session ID is required.'));
  }
  return null;
};

const mutableReviewBody = definition => {
  const body = {};
  ['review_status', 'priority', 'reviewer'].forEach(field => {
    if (Object.prototype.hasOwnProperty.call(definition || {}, field)) {
      body[field] = definition[field];
    }
  });
  return body;
};

const normalizeReviewStatuses = statuses => {
  const values = Array.isArray(statuses)
    ? statuses
    : String(statuses || '').split(',');
  const selected = new Set(values);
  return BEHAVIORLENS_REVIEW_STATUSES.filter(status => selected.has(status));
};

const reviewListParams = filters => {
  const params = {};
  const statuses = normalizeReviewStatuses(filters?.review_status);
  if (statuses.length > 0) {
    params.review_status = statuses.join(',');
  }
  if (typeof filters?.assigned_to_me === 'boolean') {
    params.assigned_to_me = String(filters.assigned_to_me);
  } else if (filters?.assigned_to_me === 'true' || filters?.assigned_to_me === 'false') {
    params.assigned_to_me = filters.assigned_to_me;
  }
  if (filters?.limit !== undefined) {
    params.limit = filters.limit;
  }
  if (filters?.offset !== undefined) {
    params.offset = filters.offset;
  }
  return params;
};

const momentBody = ({ offsetMs, text }) => ({
  text: typeof text === 'string' ? text : '',
  replay_time_ms: Math.max(0, Math.floor(Number(offsetMs)))
});

const mentionsAndNotesParams = filters => {
  const params = {};
  ['view', 'q', 'limit', 'offset'].forEach(field => {
    if (filters?.[field] !== undefined && filters[field] !== '') {
      params[field] = filters[field];
    }
  });
  if (filters?.flagged === true) {
    params.flagged = 'true';
  }
  return params;
};

const normalizeReviewUser = user => ({
  name: String(
    user?.name || user?.displayName || user?.display_name || user?.username || ''
  ).trim(),
  username: String(user?.username || '').trim(),
  email: String(user?.email || '').trim(),
  avatar: user?.avatar ?? user?.avatar_url ?? null
});

export const listReviewUsers = () => api.get(projectPath('/users')).then(content => {
  const items = Array.isArray(content?.items)
    ? content.items
    : (Array.isArray(content) ? content : []);
  return items.map(normalizeReviewUser).filter(user => user.username);
});

export const listSavedFilters = () => api.get(projectPath('/saved-filters'));

export const createSavedFilter = definition => (
  api.post(projectPath('/saved-filters'), savedFilterBody(definition))
);

export const deleteSavedFilter = id => api.delete(projectPath(`/saved-filters/${id}`));

export const getSessionMetadata = sessionId => api.get(metadataPath(sessionId));

export const listEnteredSessions = () => api.get(projectPath('/entered-sessions'));

export const setSessionEntered = sessionId => api.put(
  enteredPath(sessionId),
  { entered: true }
);

export const getSessionAiSummary = sessionId => (
  requireSessionId(sessionId) || api.get(aiSummaryPath(sessionId))
);

export const createSessionAiSummary = (sessionId, context) => (
  requireSessionId(sessionId) || api.post(
    aiSummaryPath(sessionId),
    { context }
  )
);

export const regenerateSessionAiSummary = (sessionId, context) => (
  requireSessionId(sessionId) || api.put(
    aiSummaryPath(sessionId),
    { context }
  )
);

export const setSessionBookmark = (sessionId, bookmarked) => api.put(
  metadataPath(sessionId),
  { bookmarked }
);

export const listSessionNotes = sessionId => api.get(notesPath(sessionId));

export const createSessionNote = (sessionId, moment) => api.post(
  notesPath(sessionId),
  momentBody(moment)
);

export const replaceSessionNote = (sessionId, noteId, text) => api.put(
  `${notesPath(sessionId)}/${noteId}`,
  noteBody(text)
);

export const deleteSessionNote = (sessionId, noteId) => api.delete(
  `${notesPath(sessionId)}/${noteId}`
);

export const listMentionsAndNotes = (filters = {}) => api.get(inboxPath(), {
  params: mentionsAndNotesParams(filters)
});

export const setMentionsAndNotesRead = (itemId, read) => api.put(
  inboxPath(`/${itemId}/read`),
  { read: Boolean(read) }
);

export const setMentionsAndNotesFlagged = (itemId, flagged) => api.put(
  inboxPath(`/${itemId}/flag`),
  { flagged: Boolean(flagged) }
);

export const listNoteReplies = noteId => api.get(repliesPath(noteId));

export const createNoteReply = (
  noteId,
  text,
  replyToId = null,
  originInboxItemId = null
) => api.post(repliesPath(noteId), {
  text,
  ...(replyToId ? { reply_to_id: replyToId } : {}),
  ...(originInboxItemId ? { origin_inbox_item_id: originInboxItemId } : {})
});

export const replaceNoteReply = (noteId, replyId, text) => api.put(
  `${repliesPath(noteId)}/${replyId}`,
  noteBody(text)
);

export const deleteNoteReply = (noteId, replyId) => api.delete(
  `${repliesPath(noteId)}/${replyId}`
);

export const listSessionReviews = (filters = {}) => api.get(projectPath('/reviews'), {
  params: reviewListParams(filters)
});

export const getSessionReview = sessionId => api.get(reviewPath(sessionId));

export const createSessionReview = (sessionId, definition = {}) => api.post(
  projectPath('/reviews'),
  { session_id: sessionId, ...mutableReviewBody(definition) }
);

export const updateSessionReview = (sessionId, changes) => api.put(
  reviewPath(sessionId),
  mutableReviewBody(changes)
);

