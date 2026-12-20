// Contract tests: the dashboard's real service layer, in a real browser, against the
// live API. Every function BehaviorLensService.js exports is either called here or
// listed in NOT_CALLED_HERE with the reason, so a new service function fails this
// file until it has a contract test. docs/api-contract.md describes the shapes.
import { expect, test } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { DEFAULTS } from '../../scripts/run-journey.mjs';
import { recordStubSession, signInToDashboard, withService } from './helpers.mjs';
import { callProjects } from './studyHelpers.mjs';

const ID = /^[0-9a-f]{36}$/;
const TIME = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;
// The seed stores each demo account's picture, served by the API with no sign-in.
const AVATAR = /^\/api\/v1\/avatars\/[0-9a-f-]{36}$/;

// Service functions this file does not call, and where they are exercised instead.
const NOT_CALLED_HERE = {
  signIn: 'the sign-in form, in signInToDashboard',
  register: 'the register form, in accounts.spec.mjs',
  rotateIngestKey: 'backend tests; calling it here would stop the demo shop recording',
  onSignedOut: 'not an API call: registers the 401 handler'
};

const START_URL = 'https://contract.example.test/start';
const OPENED_CART = {
  type: 'url_matches', part: 'path', match: 'equals', value: '/cart'
};

let studyProject;

test.afterEach(async () => {
  if (studyProject) await callProjects('DELETE', `/${studyProject.slug}`, { name: studyProject.name });
  studyProject = null;
});

// Opens a study in a project of its own, for the participant's calls, and records a short
// agent's attempt at its task, graded before this returns.
const openStudy = async () => {
  const project = await callProjects('POST', '', {
    name: `Contract study ${Date.now()}`, site_url: 'https://contract.example.test'
  });
  studyProject = project;
  const base = `/${project.slug}`;
  const task = await callProjects('POST', `${base}/tasks`, {
    title: 'Contract task',
    instructions: 'Do it.',
    start_url: START_URL,
    success_criteria: { rule: OPENED_CART },
    time_limit_seconds: 60
  });
  const study = { name: 'Contract study', consent_text: 'You are recorded.', task_ids: [task.id] };
  const { id, link_token: token } = await callProjects('POST', `${base}/studies`, study);
  await callProjects('PUT', `${base}/studies/${id}`, { ...study, status: 'open' });

  const sessionId = randomBytes(18).toString('hex');
  const attemptId = randomBytes(18).toString('hex');
  const start = Date.now() - 5000;
  const opened = (offset, href) => ({
    type: 4, timestamp: start + offset, data: { href, width: 1280, height: 800 }
  });
  const mark = (offset, tag, payload) => ({
    type: 5, timestamp: start + offset, data: { tag, payload: { attemptId, taskId: task.id, ...payload } }
  });
  const ingest = async (path, body) => {
    const response = await fetch(`${DEFAULTS.api}/ingest/v1/sessions/${sessionId}/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-BL-Project-Key': project.ingest_key },
      body: JSON.stringify(body)
    });
    expect(response.ok, `${path}: ${response.status}`).toBe(true);
  };
  await ingest('events', {
    seq: 0,
    checkpoint: true,
    meta: {
      url: START_URL, title: 'Contract attempt', username: 'contract-attempt', source: 'persona'
    },
    events: [
      opened(0, START_URL),
      mark(500, 'bl.task.start', {}),
      mark(1000, 'bl.interaction', { type: 'change', selector: '#quantity', name: 'Quantity' }),
      opened(1500, 'https://contract.example.test/cart'),
      mark(2000, 'bl.task.end', { reason: 'done' })
    ]
  });
  await ingest('end', {});
  await expect.poll(async () => {
    const { items: [attempt] } = await callProjects('GET', `${base}/attempts`);
    const signals = await callProjects('GET', `${base}/sessions/${sessionId}/signals`);
    return Boolean(attempt?.evaluation) && signals.ready;
  }, { timeout: 60_000 }).toBe(true);

  return {
    token,
    slug: project.slug,
    taskId: task.id,
    studyId: id,
    sessionId,
    attemptId
  };
};

test('every service function the dashboard calls matches the API', async ({ page }) => {
  test.setTimeout(120_000);
  const sessionId = await recordStubSession();
  const study = await openStudy();
  await signInToDashboard(page);

  const result = await withService(page, async (real, attempt, session, made) => {
    const called = new Set();
    const service = {};
    Object.entries(real).forEach(([name, value]) => {
      service[name] = typeof value !== 'function' ? value : (...args) => {
        called.add(name);
        return value(...args);
      };
    });
    const out = {};

    // Who is signed in, the project, and its members.
    out.me = await service.getMe();
    out.project = await service.getProject();
    out.updated = await service.updateProject({
      name: out.project.name,
      siteUrl: out.project.site_url,
      allowedOrigins: out.project.allowed_origins,
      retentionDays: out.project.retention_days
    });
    out.members = await service.listProjectMembers();
    out.users = await service.listReviewUsers();
    out.invitation = await service.createInvitation('member');
    out.invitationPreview = await service.getInvitation(out.invitation.token);
    // Already a member: this answers the project and leaves the invitation unused.
    out.accepted = await service.acceptInvitation(out.invitation.token);
    out.removeMissing = await attempt(service.removeProjectMember('no-such-user'));
    out.roleMissing = await attempt(service.setProjectMemberRole('no-such-user', 'admin'));
    out.roleOwner = await attempt(service.setProjectMemberRole(out.me.user.username, 'member'));
    out.deleteMismatch = await attempt(service.deleteProject('Not the project name'));
    // A throwaway project, made and deleted again. Deleting acts on the active project.
    const demoShop = service.getActiveProject();
    out.created = await service.createProject({
      name: 'Contract project', siteUrl: 'https://contract.example.test'
    });
    service.setActiveProject(out.created.slug);
    try {
      out.deletedProject = await attempt(service.deleteProject(out.created.name));
      out.deletedGone = await attempt(service.getProject());
    } finally {
      service.setActiveProject(demoShop);
    }

    // Taking part in a study.
    const { token: studyLink, taskId: studyTask } = made;
    out.study = await service.getStudyInvitation(studyLink);
    out.staleConsent = await attempt(service.joinStudy(studyLink, 'old'));
    out.joined = await service.joinStudy(studyLink, out.study.consent_version);
    out.notJoined = await attempt(service.startStudyTask(studyLink, '', studyTask));
    out.started = await service.startStudyTask(studyLink, out.joined.participant_token, studyTask);
    await service.reportTaskTabClosed(studyLink, out.joined.participant_token, out.started.attempt_id, Date.now());
    out.notMyTab = await attempt(service.reportTaskTabClosed(studyLink, '', out.started.attempt_id, Date.now()));
    out.studyAfter = await service.getStudyInvitation(studyLink, out.joined.participant_token);

    // Tasks, studies and attempts, in the study's project.
    service.setActiveProject(made.slug);
    try {
      const rule = { type: 'custom_event', name: 'order_placed', properties: [] };
      const task = {
        title: 'Second task',
        instructions: 'Order something.',
        startUrl: 'https://contract.example.test/shop',
        successCriteria: { schema_version: 1, rule },
        failureCriteria: null,
        timeLimitSeconds: null
      };
      out.taskCreated = await service.createTask(task);
      const secondId = out.taskCreated.id;
      out.taskRenamed = await service.updateTask(secondId, { ...task, title: 'Renamed task' });
      out.taskChanged = await service.updateTask(secondId, { ...task, timeLimitSeconds: 90 });
      out.taskFetched = await service.getTask(secondId);
      out.taskVersions = await service.listTaskVersions(secondId);
      out.tasks = await service.listTasks();
      out.taskInUse = await attempt(service.deleteTask(studyTask));

      const study = { name: 'Second study', consentText: '', taskIds: [secondId] };
      out.studyCreated = await service.createStudy(study);
      const secondStudy = out.studyCreated.id;
      out.studyNotReady = await attempt(service.updateStudy(secondStudy, { ...study, status: 'open' }));
      out.studyUpdated = await service.updateStudy(secondStudy, {
        ...study, consentText: 'You are recorded.', status: 'open'
      });
      out.studyFetched = await service.getStudy(secondStudy);
      out.studies = await service.listStudies();
      out.studyInUse = await attempt(service.deleteStudy(made.studyId));
      out.studyDeleted = await attempt(service.deleteStudy(secondStudy));
      out.taskDeleted = await attempt(service.deleteTask(secondId));
      out.taskGone = await attempt(service.getTask(secondId));

      out.attempts = await service.listAttempts({ sessionId: made.sessionId });
      out.otherAttempts = await service.listAttempts({ taskId: studyTask, outcome: 'failure' });
      out.evaluations = await service.listAttemptEvaluations(made.attemptId);
      out.attemptGone = await attempt(service.listAttemptEvaluations('no-such-attempt'));
      out.signals = await service.listSessionSignals(made.sessionId);
      out.recordedRules = await service.listRecordedRules(made.sessionId);
      out.trial = await service.tryCriteria(made.sessionId, { successCriteria: { schema_version: 1, rule } });
      out.attemptSessions = await service.listSessions(50, 0, {});
    } finally {
      service.setActiveProject(demoShop);
    }

    // Sessions.
    out.sessions = await service.listSessions(50, 0, { q: session });
    out.replay = await service.getReplay(session);
    out.entered = await service.setSessionEntered(session);
    out.enteredList = await service.listEnteredSessions();

    // Notes and replies.
    out.note = await service.createSessionNote(session, {
      offsetMs: 42_500, text: '  First contract note  '
    });
    out.notes = await service.listSessionNotes(session);
    out.editedNote = await service.replaceSessionNote(session, out.note.id, 'Edited contract note');
    out.reply = await service.createNoteReply(out.note.id, 'A reply');
    out.inbox = await service.listMentionsAndNotes({
      view: 'all', q: '', flagged: false, limit: 100, offset: 0
    });
    const noteItem = out.inbox.items.find(item => item.note_id === out.note.id && !item.reply_id);
    out.noteItem = noteItem;
    out.child = await service.createNoteReply(out.note.id, 'A reply to the reply', out.reply.id, noteItem.id);
    out.editedReply = await service.replaceNoteReply(out.note.id, out.reply.id, 'An edited reply');
    out.replies = await service.listNoteReplies(out.note.id);
    out.deletedChild = await service.deleteNoteReply(out.note.id, out.child.id);

    // Mentions & Notes.
    out.unread = await service.setMentionsAndNotesRead(noteItem.id, false);
    out.flagged = await service.setMentionsAndNotesFlagged(noteItem.id, true);
    out.flaggedInbox = await service.listMentionsAndNotes({ view: 'notes', flagged: true });

    // Metadata and bookmarks.
    out.metadata = await service.getSessionMetadata(session);
    out.bookmarked = await service.setSessionBookmark(session, true);
    out.unbookmarked = await service.setSessionBookmark(session, false);

    // Reviews.
    out.noReview = await attempt(service.getSessionReview(session));
    out.review = await service.createSessionReview(session, { review_status: 'in_review', priority: 'medium' });
    out.duplicateReview = await attempt(service.createSessionReview(session, {}));
    out.assigned = await service.updateSessionReview(session, { reviewer: out.me.user.username });
    out.fetchedReview = await service.getSessionReview(session);
    out.myReviews = await service.listSessionReviews({ assigned_to_me: true, review_status: ['in_review'], limit: 100, offset: 0 });
    out.badReview = await attempt(service.updateSessionReview(session, { priority: 'urgent' }));

    // Saved Filters.
    out.savedFilter = await service.createSavedFilter({ name: 'Contract filter', filters: { q: 'cart', status: 'completed' } });
    out.savedFilters = await service.listSavedFilters();
    out.deletedFilter = await service.deleteSavedFilter(out.savedFilter.id);
    out.missingFilter = await attempt(service.deleteSavedFilter(out.savedFilter.id));

    // AI Summary: present as routes, not available as a feature yet.
    out.aiSummary = await service.getSessionAiSummary(session);
    out.aiCreate = await attempt(service.createSessionAiSummary(session, { timeline: [] }));
    out.aiRegenerate = await attempt(service.regenerateSessionAiSummary(session, { timeline: [] }));

    // Helpers that interpret API answers.
    out.tooLarge = [
      service.isReplayTooLargeError({ response: { status: 413 } }),
      service.isReplayTooLargeError({ response: { status: 404 } })
    ];

    // Leave nothing behind but the stub session and its review record.
    out.deletedNote = await service.deleteSessionNote(session, out.note.id);
    out.notesAfter = await service.listSessionNotes(session);
    out.inboxAfter = await service.listMentionsAndNotes({ view: 'all' });

    out.signedOut = await attempt(service.signOut());
    out.meAfter = await attempt(service.getMe());
    out.unauthorized = service.isUnauthorizedError({ response: { status: out.meAfter.error.status } });

    out.exported = Object.keys(real).filter(name => typeof real[name] === 'function');
    out.called = [...called];
    return out;
  }, sessionId, study);

  // Coverage: nothing exported goes untested without a stated reason.
  const uncalled = result.exported.filter(name => !result.called.includes(name)).sort();
  expect(uncalled).toEqual(Object.keys(NOT_CALLED_HERE).sort());

  expect(result.me.user).toMatchObject({ username: 'demo-reviewer', display_name: 'Demo Reviewer' });
  expect(result.me.projects.map(project => project.slug)).toContain('demo-shop');
  expect(result.project).toMatchObject({ slug: 'demo-shop', ingest_key: 'pk_demo_shop_local' });
  expect(result.project.snippet).toContain('data-project-key="pk_demo_shop_local"');
  expect(result.updated).toEqual(result.project);
  expect(result.members).toContainEqual({
    username: 'demo-reviewer',
    displayName: 'Demo Reviewer',
    email: expect.stringContaining('@'),
    avatarUrl: expect.stringMatching(AVATAR),
    role: 'owner'
  });
  expect(result.users).toContainEqual({
    name: 'Demo Reviewer', username: 'demo-reviewer', email: expect.stringContaining('@'),
    avatar: expect.stringMatching(AVATAR)
  });
  expect(result.invitation).toMatchObject({ role: 'member', project: 'demo-shop' });
  expect(result.invitationPreview).toEqual({
    project_name: result.project.name,
    role: 'member',
    invited_by: 'Demo Reviewer',
    invited_by_avatar_url: expect.stringMatching(AVATAR),
    member_of: {
      id: result.project.id, name: result.project.name, role: 'owner', slug: 'demo-shop'
    }
  });
  expect(result.accepted.project).toMatchObject({ slug: 'demo-shop', role: 'owner' });
  expect(result.removeMissing.error).toMatchObject({ status: 404, data: { errorCode: 'MEMBER_NOT_FOUND' } });
  expect(result.roleMissing.error).toMatchObject({ status: 404, data: { errorCode: 'MEMBER_NOT_FOUND' } });
  expect(result.roleOwner.error).toMatchObject({ status: 409, data: { errorCode: 'OWNER_ROLE_FIXED' } });
  expect(result.deleteMismatch.error)
    .toMatchObject({ status: 422, data: { errorCode: 'PROJECT_NAME_MISMATCH' } });
  expect(result.created).toMatchObject({ name: 'Contract project', site_url: 'https://contract.example.test' });
  expect(result.deletedProject.error).toBeUndefined();
  expect(result.deletedGone.error).toMatchObject({ status: 404 });

  const step = {
    id: study.taskId, title: 'Contract task', instructions: 'Do it.', time_limit_seconds: 60
  };
  expect(result.study).toEqual({
    name: 'Contract study',
    consent_text: 'You are recorded.',
    consent_version: expect.any(String),
    joined: false,
    tasks: [{ ...step, state: 'todo' }]
  });
  expect(result.staleConsent.error).toMatchObject({ status: 409, data: { errorCode: 'CONSENT_CHANGED' } });
  expect(result.joined).toEqual({ participant_token: expect.any(String) });
  expect(result.notJoined.error).toMatchObject({ status: 403, data: { errorCode: 'NOT_A_PARTICIPANT' } });
  expect(result.notMyTab.error).toMatchObject({ status: 403, data: { errorCode: 'NOT_A_PARTICIPANT' } });
  expect(result.started.attempt_id).toMatch(/^[0-9a-f]{36}$/);
  expect(result.started.start_url).toMatch(/^https:\/\/contract\.example\.test\/start\?bl_code=[\w-]+$/);
  expect(result.studyAfter).toMatchObject({ joined: true, tasks: [{ ...step, state: 'running' }] });

  expect(result.taskCreated).toEqual({
    id: expect.stringMatching(ID),
    title: 'Second task',
    version: 1,
    instructions: 'Order something.',
    start_url: 'https://contract.example.test/shop',
    success_criteria: {
      schema_version: 1, rule: { type: 'custom_event', name: 'order_placed', properties: [] }
    },
    failure_criteria: null,
    time_limit_seconds: null,
    created_by: 'demo-reviewer',
    created_at: expect.stringMatching(TIME),
    updated_at: expect.stringMatching(TIME)
  });
  // Only a change of title makes no new version.
  expect(result.taskRenamed).toMatchObject({ title: 'Renamed task', version: 1 });
  expect(result.taskChanged).toMatchObject({ title: 'Second task', version: 2, time_limit_seconds: 90 });
  expect(result.taskFetched).toEqual(result.taskChanged);
  expect(result.taskVersions).toMatchObject({
    total: 2, items: [{ version: 2, time_limit_seconds: 90 }, { version: 1, time_limit_seconds: null }]
  });
  expect(result.taskVersions.items[0].created_by).toBe('demo-reviewer');
  expect(result.tasks.total).toBe(2);
  expect(result.tasks.items).toContainEqual(result.taskChanged);
  expect(result.taskInUse.error).toMatchObject({ status: 409, data: { errorCode: 'TASK_IN_USE' } });
  expect(result.taskDeleted).toEqual({ value: '' });
  expect(result.taskGone.error).toMatchObject({ status: 404, data: { errorCode: 'TASK_NOT_FOUND' } });

  expect(result.studyCreated).toEqual({
    id: expect.stringMatching(ID),
    name: 'Second study',
    consent_text: '',
    status: 'draft',
    link_token: expect.any(String),
    task_ids: [result.taskCreated.id],
    task_versions: [null],
    participant_count: 0,
    created_by: 'demo-reviewer',
    created_at: expect.stringMatching(TIME),
    updated_at: expect.stringMatching(TIME)
  });
  expect(result.studyNotReady.error).toMatchObject({ status: 422, data: { errorCode: 'STUDY_NOT_READY' } });
  expect(result.studyUpdated).toMatchObject({ status: 'open', consent_text: 'You are recorded.' });
  expect(result.studyFetched).toEqual(result.studyUpdated);
  expect(result.studies).toMatchObject({ total: 2 });
  expect(result.studies.items.find(item => item.id === study.studyId)).toMatchObject({
    participant_count: 1, task_versions: [1]
  });
  expect(result.studyInUse.error).toMatchObject({ status: 409, data: { errorCode: 'STUDY_HAS_PARTICIPANTS' } });
  expect(result.studyDeleted).toEqual({ value: '' });

  const evidence = {
    chunk_seq: 0, event_index: 3, timestamp_ms: expect.any(Number), replay_time_ms: 1500
  };
  const evaluation = {
    outcome: 'success',
    reason: 'criteria_met',
    recording_complete: true,
    checks: [{
      criteria: 'success', path: '', description: expect.any(String), met: true, evidence
    }],
    task_version: 1,
    evaluator_version: expect.any(Number),
    evaluated_at: expect.stringMatching(TIME)
  };
  expect(result.attempts).toEqual({
    total: 1,
    items: [{
      id: study.attemptId,
      task_id: study.taskId,
      task_title: 'Contract task',
      task_version: 1,
      study_id: null,
      participant_id: null,
      session_id: study.sessionId,
      started_at: expect.stringMatching(TIME),
      ended_at: expect.stringMatching(TIME),
      end_reason: 'done',
      variant: null,
      evaluation,
      signals: expect.any(Object)
    }]
  });
  expect(result.otherAttempts).toEqual({ total: 0, items: [] });
  expect(result.evaluations).toEqual({ total: 1, items: [evaluation] });
  expect(result.attemptGone.error).toMatchObject({ status: 404, data: { errorCode: 'ATTEMPT_NOT_FOUND' } });
  expect(result.signals).toEqual({ ready: true, items: [] });
  expect(result.recordedRules).toEqual({
    total: 1,
    items: [{
      rule: { type: 'interaction_occurred', interaction: 'change', selector: '#quantity' },
      description: 'Changed #quantity',
      element: 'Quantity',
      replay_time_ms: 1000
    }]
  });
  // Tried on the attempt, which was done without an order.
  expect(result.trial).toMatchObject({
    scope: 'attempts',
    items: [{
      attempt_id: study.attemptId,
      task_title: 'Contract task',
      outcome: 'failure',
      checks: [{ criteria: 'success', met: false, evidence: null }]
    }]
  });
  expect(result.attemptSessions.sessions[0].attempts).toEqual([{
    id: study.attemptId,
    task_id: study.taskId,
    task_title: 'Contract task',
    // An agent's attempt, outside the study.
    study_id: null,
    study_name: null,
    ended: true,
    outcome: 'success'
  }]);

  expect(result.sessions.total).toBe(1);
  expect(result.sessions.sessions[0]).toMatchObject({ id: sessionId, username: 'contract-test', source: 'human' });
  expect(result.replay.session_id).toBe(sessionId);
  expect(result.replay.events).toHaveLength(2);
  expect(result.entered).toEqual({ session_id: sessionId, entered: true });
  expect(result.enteredList.items).toContainEqual({ session_id: sessionId });

  expect(result.note).toEqual({
    id: expect.stringMatching(ID),
    session_id: sessionId,
    text: 'First contract note',
    replay_time_ms: 42_500,
    created_by: 'demo-reviewer',
    created_at: expect.stringMatching(TIME),
    updated_at: expect.stringMatching(TIME),
    reply_count: 0
  });
  expect(result.notes).toEqual([result.note]);
  expect(result.editedNote).toMatchObject({ id: result.note.id, text: 'Edited contract note', created_at: result.note.created_at });
  expect(result.reply).toEqual({
    id: expect.stringMatching(ID),
    note_id: result.note.id,
    text: 'A reply',
    created_by: 'demo-reviewer',
    created_at: expect.stringMatching(TIME),
    updated_at: expect.stringMatching(TIME),
    reply_to_id: null,
    reply_to: null,
    origin_inbox_item_id: null
  });
  expect(result.child).toMatchObject({
    reply_to_id: result.reply.id,
    reply_to: { id: result.reply.id, created_by: 'demo-reviewer', text: 'A reply', deleted: false },
    origin_inbox_item_id: result.noteItem.id
  });
  expect(result.editedReply).toMatchObject({ id: result.reply.id, text: 'An edited reply' });
  expect(result.replies.total).toBe(2);
  expect(result.replies.items.map(item => item.id)).toEqual([result.reply.id, result.child.id]);
  expect(result.deletedChild).toBe('');

  expect(result.noteItem).toEqual({
    id: expect.stringMatching(ID),
    category: 'my_note',
    session_id: sessionId,
    note_id: result.note.id,
    reply_id: null,
    author: { username: 'demo-reviewer', display_name: 'Demo Reviewer' },
    mentioned_usernames: [],
    text: 'Edited contract note',
    replay_time_ms: 42_500,
    created_at: result.note.created_at,
    updated_at: expect.stringMatching(TIME),
    occurred_at: result.note.created_at,
    read: true,
    flagged: false
  });
  expect(result.inbox).toMatchObject({ total: expect.any(Number), unread_count: expect.any(Number) });
  expect(result.unread).toEqual({ id: result.noteItem.id, read: false, flagged: false });
  expect(result.flagged).toEqual({ id: result.noteItem.id, read: false, flagged: true });
  expect(result.flaggedInbox.items.map(item => item.id)).toContain(result.noteItem.id);

  expect(result.metadata).toEqual({ session_id: sessionId, bookmarked: false });
  expect(result.bookmarked.bookmarked).toBe(true);
  expect(result.unbookmarked.bookmarked).toBe(false);

  expect(result.noReview.error).toMatchObject({ status: 404 });
  expect(result.review).toEqual({
    session_id: sessionId,
    review_status: 'in_review',
    priority: 'medium',
    reviewer: null,
    created_by: 'demo-reviewer',
    created_at: expect.stringMatching(TIME),
    updated_by: 'demo-reviewer',
    updated_at: expect.stringMatching(TIME)
  });
  expect(result.duplicateReview.error.status).toBe(409);
  expect(result.assigned).toMatchObject({ reviewer: 'demo-reviewer', priority: 'medium' });
  expect(result.fetchedReview).toEqual(result.assigned);
  expect(result.myReviews.items.map(item => item.session_id)).toContain(sessionId);
  expect(result.myReviews.total).toBeGreaterThanOrEqual(1);
  expect(result.badReview.error).toMatchObject({ status: 400, data: { errorCode: 'INVALID_VALUE' } });

  expect(result.savedFilter).toEqual({
    id: expect.stringMatching(ID),
    name: 'Contract filter',
    filters: { q: 'cart', status: 'completed' },
    created_at: expect.stringMatching(TIME),
    updated_at: expect.stringMatching(TIME)
  });
  expect(result.savedFilters).toMatchObject({ limit: 50, total: expect.any(Number) });
  expect(result.savedFilters.items[0]).toEqual(result.savedFilter);
  expect(result.deletedFilter).toBe('');
  expect(result.missingFilter.error).toMatchObject({ status: 404, data: { message: 'This Saved Filter no longer exists.' } });

  expect(result.aiSummary).toEqual({ available: false, message: expect.any(String) });
  expect(result.aiCreate.error).toMatchObject({ status: 503, data: { errorCode: 'AI_SUMMARY_UNAVAILABLE' } });
  expect(result.aiRegenerate.error).toMatchObject({ status: 503, data: { errorCode: 'AI_SUMMARY_UNAVAILABLE' } });

  expect(result.tooLarge).toEqual([true, false]);

  expect(result.deletedNote).toBe('');
  expect(result.notesAfter).toEqual([]);
  expect(result.inboxAfter.items.filter(item => item.note_id === result.note.id)).toEqual([]);

  expect(result.signedOut.value).toBe('');
  expect(result.meAfter.error).toMatchObject({ status: 401, data: { errorCode: 'NOT_SIGNED_IN' } });
  expect(result.unauthorized).toBe(true);
});
