import { act, renderHook } from '@testing-library/react';
import {
  beforeEach, describe, expect, it, vi
} from 'vitest';

const service = vi.hoisted(() => ({
  BEHAVIORLENS_REVIEW_STATUSES: ['in_review', 'resolved'],
  createSessionReview: vi.fn(),
  getSessionReview: vi.fn(),
  updateSessionReview: vi.fn()
}));

vi.mock('../../services/BehaviorLensService', () => service);

const { default: useSessionReviewQueue } = await import('./useSessionReviewQueue');

const httpError = status => Object.assign(new Error(`HTTP ${status}`), { response: { status } });
const review = fields => ({
  session_id: 'session-1', review_status: 'in_review', priority: 'medium', reviewer: null, ...fields
});

const renderQueue = async () => {
  const hook = renderHook(() => useSessionReviewQueue({ sessionId: 'session-1' }));
  await act(async () => {});
  return hook;
};

describe('useSessionReviewQueue', () => {
  beforeEach(() => {
    Object.values(service).forEach(value => value.mockReset?.());
  });

  it('only reads when it opens: a session with no review stays out of Review', async () => {
    service.getSessionReview.mockRejectedValue(httpError(404));
    const { result } = await renderQueue();

    expect(result.current.record).toBeNull();
    expect(result.current.error).toBe('');
    expect(service.createSessionReview).not.toHaveBeenCalled();
    expect(service.updateSessionReview).not.toHaveBeenCalled();
  });

  it('creates the review with the chosen reviewer and priority on create', async () => {
    service.getSessionReview.mockRejectedValue(httpError(404));
    const created = review({ priority: 'high', reviewer: 'ada' });
    service.createSessionReview.mockResolvedValue(created);
    const { result } = await renderQueue();

    await act(async () => {
      await result.current.create({ priority: 'high', reviewer: 'ada' });
    });

    expect(service.createSessionReview).toHaveBeenCalledWith('session-1', {
      review_status: 'in_review', priority: 'high', reviewer: 'ada'
    });
    expect(result.current.record).toEqual(created);
  });

  it('applies the choices to a review someone else created first', async () => {
    service.getSessionReview.mockRejectedValue(httpError(404));
    service.createSessionReview.mockRejectedValue(httpError(409));
    const updated = review({ priority: 'low', reviewer: 'grace' });
    service.updateSessionReview.mockResolvedValue(updated);
    const { result } = await renderQueue();

    await act(async () => {
      await result.current.create({ priority: 'low', reviewer: 'grace' });
    });

    expect(service.updateSessionReview).toHaveBeenCalledWith('session-1', {
      priority: 'low', reviewer: 'grace'
    });
    expect(result.current.record).toEqual(updated);
    expect(result.current.mutationError).toBe('');
  });
});
