import {
  cleanup, fireEvent, render, screen
} from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import {
  afterEach, beforeAll, describe, expect, it, vi
} from 'vitest';
import { theme } from '../../ui/theme';
import MarkReviewedControl, { canSetReviewStatus, showsReviewStatus } from './MarkReviewedControl';
import { getSessionListReviewLabel } from './behaviorLensReviewQueue';

const review = fields => ({
  session_id: 'session-1', review_status: 'in_review', priority: 'medium', reviewer: 'ada', ...fields
});

beforeAll(() => {
  // Mantine's SegmentedControl measures its options.
  window.ResizeObserver ||= class {
    observe() {}

    unobserve() {}

    disconnect() {}
  };
  window.matchMedia ||= () => ({
    matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}
  });
});

afterEach(() => {
  cleanup();
});

describe('MarkReviewedControl', () => {
  it('shows the draft status and reports the other choice', () => {
    const onChange = vi.fn();
    render(
      <MantineProvider theme={theme} env="test">
        <MarkReviewedControl value="in_review" onChange={onChange} />
      </MantineProvider>
    );
    expect(screen.getByRole('radio', { name: 'In review' }).checked).toBe(true);
    fireEvent.click(screen.getByRole('radio', { name: 'Reviewed' }));
    expect(onChange).toHaveBeenCalledWith('resolved');
  });
});

describe('showsReviewStatus', () => {
  it('appears for a session in Review, whoever its reviewer is', () => {
    expect(showsReviewStatus({ record: review({ reviewer: 'grace' }), draftReviewer: 'grace' })).toBe(true);
    expect(showsReviewStatus({ record: review({ review_status: 'resolved' }), draftReviewer: '' })).toBe(true);
    expect(canSetReviewStatus(review({ review_status: 'archived' }))).toBe(false);
  });

  it('appears for a new review as soon as a reviewer is picked', () => {
    expect(showsReviewStatus({ record: null, draftReviewer: '' })).toBe(false);
    expect(showsReviewStatus({ record: null, draftReviewer: 'ada' })).toBe(true);
  });
});

describe('getSessionListReviewLabel', () => {
  it('names the reviewer while in review and once reviewed', () => {
    expect(getSessionListReviewLabel(review({ reviewer_name: 'Alex Kim' }))).toBe('in review by Alex Kim');
    expect(getSessionListReviewLabel(review({ review_status: 'resolved', reviewer_name: 'Alex Kim' })))
      .toBe('reviewed by Alex Kim');
    expect(getSessionListReviewLabel(review({ reviewer_name: null }))).toBe('in review');
    expect(getSessionListReviewLabel(null)).toBe('unreviewed');
  });
});
