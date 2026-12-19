import React from 'react';
import {
  act, cleanup, render, screen
} from '@testing-library/react';
import {
  afterEach, beforeEach, describe, expect, it, vi
} from 'vitest';
import useSessionListReviewMetadata, {
  clearSessionListReviewMetadataCache
} from './useSessionListReviewMetadata';
import { getSessionMetadata, getSessionReview } from '../../services/BehaviorLensService';

vi.mock('../../services/BehaviorLensService', () => ({
  getSessionMetadata: vi.fn(),
  getSessionReview: vi.fn(),
  listReviewUsers: vi.fn(() => Promise.resolve([])),
  setSessionBookmark: vi.fn()
}));

// One shared IntersectionObserver, as in the browser; tests decide what is visible.
let observerCallback = null;
const observed = new Set();
class FakeIntersectionObserver {
  constructor(callback) {
    observerCallback = callback;
  }

  observe(node) {
    observed.add(node);
  }

  unobserve(node) {
    observed.delete(node);
  }

  disconnect() {
    observed.clear();
  }
}

const setVisible = isIntersecting => act(() => {
  observerCallback([...observed].map(target => ({ isIntersecting, target })));
});

const deferred = () => {
  let resolve;
  const promise = new Promise(done => {
    resolve = done;
  });
  return { promise, resolve };
};

const Row = ({ sessionId }) => {
  const { metadata, observeRef, reviewStatus } = useSessionListReviewMetadata(sessionId);
  return (
    <div ref={observeRef}>
      <span data-testid="review">{reviewStatus}</span>
      <span data-testid="bookmark">{metadata ? String(metadata.bookmarked) : 'none'}</span>
    </div>
  );
};

describe('useSessionListReviewMetadata', () => {
  beforeEach(() => {
    vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver);
    clearSessionListReviewMetadataCache();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('keeps answers that arrive after a fast scroll took the row out of view', async () => {
    const review = deferred();
    const metadata = deferred();
    getSessionReview.mockReturnValue(review.promise);
    getSessionMetadata.mockReturnValue(metadata.promise);

    render(<Row sessionId="s1" />);
    setVisible(true);
    expect(screen.getByTestId('review').textContent).toBe('loading');
    setVisible(false);

    await act(async () => {
      review.resolve({ review_status: 'in_review', reviewer: null });
      metadata.resolve({ bookmarked: true });
    });

    expect(screen.getByTestId('review').textContent).toBe('ready');
    expect(screen.getByTestId('bookmark').textContent).toBe('true');
  });

  it('drops an answer meant for the session the row showed before', async () => {
    const review = deferred();
    getSessionReview.mockImplementation(sessionId => (
      sessionId === 's1' ? review.promise : new Promise(() => {})
    ));
    getSessionMetadata.mockReturnValue(new Promise(() => {}));

    const { rerender } = render(<Row sessionId="s1" />);
    setVisible(true);
    rerender(<Row sessionId="s2" />);

    await act(async () => {
      review.resolve({ review_status: 'resolved', reviewer: null });
    });

    expect(screen.getByTestId('review').textContent).toBe('loading');
  });
});
