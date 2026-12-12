import { act, renderHook } from '@testing-library/react';
import {
  afterEach, beforeEach, describe, expect, it, vi
} from 'vitest';
import { NOTES_REFRESH_MS, sameNoteData } from './sessionNoteThreadHelpers';
import { mergeUnreadRefresh } from './sharedWithMeHelpers';

const service = vi.hoisted(() => ({
  createSessionNote: vi.fn(),
  deleteSessionNote: vi.fn(),
  getSessionMetadata: vi.fn(),
  listSessionNotes: vi.fn(),
  normalizeSessionTags: tags => [...new Set(Array.isArray(tags) ? tags : [])].sort(),
  replaceSessionNote: vi.fn(),
  setSessionBookmark: vi.fn()
}));

vi.mock('../../services/BehaviorLensService', () => service);

const { default: useSessionReviewMetadata } = await import('../review/useSessionReviewMetadata');

const note = (id, createdAt, extra = {}) => ({
  id, text: `note ${id}`, tags: [], created_by: 'ada', created_at: createdAt, ...extra
});
const FIRST = note('n1', '2026-11-13T10:00:00.000Z');
const SECOND = note('n2', '2026-11-13T10:05:00.000Z', { created_by: 'grace', tags: ['bug'] });

const settle = () => act(async () => {
  await vi.advanceTimersByTimeAsync(0);
});
const waitOneRefresh = () => act(async () => {
  await vi.advanceTimersByTimeAsync(NOTES_REFRESH_MS);
});

describe('mergeUnreadRefresh', () => {
  it('puts new rows on top and leaves the rows on screen where they are', () => {
    const shown = [{ id: 'a', read: true }, { id: 'b', read: false }];
    const fromServer = [{ id: 'c', read: false }, { id: 'b', read: false, flagged: true }];
    expect(mergeUnreadRefresh(shown, fromServer)).toEqual([
      { id: 'c', read: false },
      { id: 'a', read: true },
      { id: 'b', read: false, flagged: true }
    ]);
  });

  it('changes nothing when the server has nothing new', () => {
    const shown = [{ id: 'a', read: true }];
    expect(sameNoteData(shown, mergeUnreadRefresh(shown, []))).toBe(true);
  });
});

describe('session notes refresh', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    Object.values(service).forEach(value => value.mockReset?.());
    service.getSessionMetadata.mockResolvedValue({ tags: [], bookmarked: false });
    service.listSessionNotes.mockResolvedValue([FIRST]);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const renderNotes = () => renderHook(() => (
    useSessionReviewMetadata({ currentUsername: 'ada', sessionId: 'session-1' })
  ));

  it('shows a teammate\'s new note and its tag after the refresh interval, with no loading state', async () => {
    const { result } = renderNotes();
    await settle();
    expect(result.current.notes).toEqual([FIRST]);

    service.listSessionNotes.mockResolvedValue([FIRST, SECOND]);
    await waitOneRefresh();

    expect(result.current.notes.map(item => item.id)).toEqual(['n2', 'n1']);
    expect(result.current.metadata.tags).toEqual(['bug']);
    expect(result.current.notesLoading).toBe(false);
    expect(service.listSessionNotes).toHaveBeenCalledTimes(2);
  });

  it('keeps the same notes array when nothing changed', async () => {
    const { result } = renderNotes();
    await settle();
    const before = result.current.notes;
    await waitOneRefresh();
    expect(result.current.notes).toBe(before);
  });

  it('keeps the notes and shows no error when a refresh fails', async () => {
    const { result } = renderNotes();
    await settle();
    service.listSessionNotes.mockRejectedValue(new Error('offline'));
    await waitOneRefresh();
    expect(result.current.notes).toEqual([FIRST]);
    expect(result.current.notesError).toBe('');
  });

  it('does not refresh while the tab is hidden', async () => {
    renderNotes();
    await settle();
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    await waitOneRefresh();
    expect(service.listSessionNotes).toHaveBeenCalledTimes(1);
  });

  it('drops a refresh that a save overtook', async () => {
    const { result } = renderNotes();
    await settle();

    // The refresh starts, and before it answers the reviewer adds a note.
    let answerRefresh;
    service.listSessionNotes.mockReturnValue(new Promise(resolve => {
      answerRefresh = resolve;
    }));
    await waitOneRefresh();
    const mine = note('n3', '2026-11-13T10:10:00.000Z');
    service.createSessionNote.mockResolvedValue(mine);
    act(() => result.current.setNewNoteText('note n3'));
    await act(async () => {
      await result.current.createNote(null, { offsetMs: 1000, tags: [] });
    });
    expect(result.current.notes.map(item => item.id)).toEqual(['n3', 'n1']);

    // The stale answer (without the new note) arrives and is ignored.
    await act(async () => {
      answerRefresh([FIRST]);
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(result.current.notes.map(item => item.id)).toEqual(['n3', 'n1']);
  });
});
