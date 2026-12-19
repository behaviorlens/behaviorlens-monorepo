import { describe, expect, it, vi } from 'vitest';
import { findSessionInList } from './useRecentSessionNavigation';

vi.mock('../../services/BehaviorLensService', () => ({ listSessions: vi.fn() }));

const LIST = Array.from({ length: 450 }, (_, index) => ({ id: `s${index + 1}` }));

const fetchPage = vi.fn(async (limit, offset) => ({
  sessions: LIST.slice(offset, offset + limit),
  total: LIST.length
}));

const ids = found => [found?.previous?.sessionId ?? null, found?.position, found?.next?.sessionId ?? null];

describe('findSessionInList', () => {
  it('finds a session on the first page', async () => {
    expect(ids(await findSessionInList('s5', {}, fetchPage))).toEqual(['s4', 5, 's6']);
  });

  it('finds a session past the first page', async () => {
    const found = await findSessionInList('s320', {}, fetchPage);
    expect(ids(found)).toEqual(['s319', 320, 's321']);
    expect(found.total).toBe(450);
  });

  it('reaches across page edges for both neighbours', async () => {
    expect(ids(await findSessionInList('s200', {}, fetchPage))).toEqual(['s199', 200, 's201']);
    expect(ids(await findSessionInList('s201', {}, fetchPage))).toEqual(['s200', 201, 's202']);
  });

  it('gives the first and last sessions one neighbour', async () => {
    expect(ids(await findSessionInList('s1', {}, fetchPage))).toEqual([null, 1, 's2']);
    expect(ids(await findSessionInList('s450', {}, fetchPage))).toEqual(['s449', 450, null]);
  });

  it('answers null for a session the list does not contain', async () => {
    expect(await findSessionInList('missing', {}, fetchPage)).toBeNull();
  });
});
