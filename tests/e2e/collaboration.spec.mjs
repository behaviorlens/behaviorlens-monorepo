import { chromium, expect, test } from '@playwright/test';
import { JOURNEYS } from '../../scripts/journeys.mjs';
import { recordHumanVisit, waitForSession } from '../../scripts/run-journey.mjs';
import {
  joinDemoProject, signInToDashboard, throwawayAccount, withService
} from './helpers.mjs';

const NOTE_MOMENT_MS = 5000;

test('a mention reaches a teammate, who opens the replay at that moment and answers', async ({ page }) => {
  test.setTimeout(240_000);
  const recorder = await chromium.launch();
  let sessionId;
  try {
    ({ sessionId } = await recordHumanVisit(recorder, JOURNEYS[0]));
  } finally {
    await recorder.close();
  }
  await waitForSession(sessionId);

  // The owner (A) and a second member (B) in their own browser contexts.
  await signInToDashboard(page);
  const account = throwawayAccount();
  const member = await joinDemoProject(page.context().browser(), page, account);
  let noteId;
  let laterNoteId;
  let memberNoteId;
  try {
    // A leaves a note at 0:05 that names B.
    const text = `@${account.username} the cart button looks dead here`;
    const note = await withService(page, (service, attempt, session, moment, body) => (
      service.createSessionNote(session, { offsetMs: moment, tags: ['bug'], text: body })
    ), sessionId, NOTE_MOMENT_MS, text);
    noteId = note.id;

    // B finds it unread in Mentions & Notes.
    await member.page.goto(`${member.origin}/app/p/demo-shop/mentions-and-notes`);
    await expect(member.page.getByText('the cart button looks dead here').first()).toBeVisible();
    await expect(member.page.getByRole('tab', { name: 'Unread, 1 waiting' })).toBeVisible();
    const before = await (await member.api('GET', '/mentions-and-notes')).json();
    expect(before.unread_count).toBe(1);
    expect(before.items[0]).toMatchObject({
      category: 'mention', note_id: noteId, read: false, mentioned_usernames: [account.username]
    });

    // Opening it lands in the session, at the note's moment, with the note in view.
    // On a wide screen a row opens a preview with a Go to Session link; otherwise
    // the row itself is the link.
    await member.page.getByTestId('behaviorlens-shared-item-link').first().click();
    const openSession = member.page.getByTestId('behaviorlens-shared-preview-open');
    const stage = member.page.locator('.behaviorlens-workspace-stage');
    await openSession.or(stage).first().waitFor();
    if (await openSession.isVisible()) {
      await expect(openSession).toHaveAccessibleName('Go to session at 00:05');
      await openSession.click();
    }
    await expect(member.page).toHaveURL(new RegExp(`/app/p/demo-shop/${sessionId}\\?`));
    const params = new URL(member.page.url()).searchParams;
    expect(Number(params.get('t'))).toBe(NOTE_MOMENT_MS / 1000);
    expect(params.get('note')).toBe(noteId);
    await expect(member.page.getByText('the cart button looks dead here').first()).toBeVisible({ timeout: 15000 });
    const frame = member.page.frameLocator('.behaviorlens-workspace-stage iframe').first();
    await expect(frame.locator('body')).toContainText('Harbor & Pine', { timeout: 15000 });

    // Reading it clears B's unread count.
    await expect.poll(async () => (
      (await (await member.api('GET', '/mentions-and-notes')).json()).unread_count
    )).toBe(0);

    // B answers in the thread; A sees the answer as an unread mention.
    const replied = await member.api('POST', `/notes/${noteId}/replies`, {
      text: '@demo-reviewer confirmed, it never fires'
    });
    expect(replied.status()).toBe(201);
    const inbox = await withService(page, service => service.listMentionsAndNotes({ view: 'unread' }));
    expect(inbox.items).toContainEqual(expect.objectContaining({
      category: 'mention',
      note_id: noteId,
      text: '@demo-reviewer confirmed, it never fires',
      author: { username: account.username, display_name: account.name },
      read: false
    }));

    // A's own dashboard shows the thread on the session.
    await page.goto(`/app/p/demo-shop/${sessionId}?workspace=sessionNotes&note=${noteId}`);
    await expect(page.getByText('the cart button looks dead here').first()).toBeVisible({ timeout: 15000 });

    // What a teammate writes arrives without a reload: open notes and the Mentions &
    // Notes list ask again every 30 seconds. B waits on the list, A on the session.
    await member.page.goto(`${member.origin}/app/p/demo-shop/mentions-and-notes`);
    await expect(member.page.getByText('the cart button looks dead here').first()).toBeVisible();
    const later = await withService(page, (service, attempt, session, body) => (
      service.createSessionNote(session, { offsetMs: 9000, tags: [], text: body })
    ), sessionId, `@${account.username} one more thing, the total looks wrong`);
    laterNoteId = later.id;
    const memberNote = await member.api('POST', `/sessions/${sessionId}/notes`, {
      text: 'second look: the badge never updates', tags: [], replay_time_ms: 12000
    });
    expect(memberNote.status()).toBe(201);
    memberNoteId = (await memberNote.json()).id;
    await expect(member.page.getByText('one more thing, the total looks wrong').first())
      .toBeVisible({ timeout: 45_000 });
    await expect(page.getByText('second look: the badge never updates').first())
      .toBeVisible({ timeout: 45_000 });
  } finally {
    if (memberNoteId) {
      await member.api('DELETE', `/sessions/${sessionId}/notes/${memberNoteId}`).catch(() => null);
    }
    await page.goto('/app/p/demo-shop').catch(() => null);
    await withService(page, async (service, attempt, session, notes, username) => {
      for (const note of notes) {
        if (note) await attempt(service.deleteSessionNote(session, note));
      }
      await attempt(service.removeProjectMember(username));
    }, sessionId, [noteId, laterNoteId], account.username).catch(() => null);
    await member.context.close();
  }
});
