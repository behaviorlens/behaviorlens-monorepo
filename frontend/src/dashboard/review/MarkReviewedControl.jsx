import React from 'react';
import PropTypes from 'prop-types';
import { SegmentedControl } from '../../ui';

const STATUS_OPTIONS = [
  { value: 'in_review', text: 'In review' },
  { value: 'resolved', text: 'Reviewed' }
];

// Any project member may set the status of a session that is in Review,
// whoever its reviewer is.
export const canSetReviewStatus = record => (
  Boolean(record) && ['in_review', 'resolved'].includes(record.review_status)
);

// The Review popover shows Status once the session is in Review, or as soon as a
// reviewer is picked for one that is not yet.
export const showsReviewStatus = ({ draftReviewer, record }) => (
  record ? canSetReviewStatus(record) : Boolean(draftReviewer)
);

// How a review is finished: leaving the session never changes its status. An
// In review / Reviewed switch, the same control as the Members page's invite
// role. It holds a draft; the popover's Save sends it with Reviewer and Priority.
const MarkReviewedControl = ({ disabled = false, onChange, value }) => (
  <SegmentedControl
    name="review-status"
    aria-label="Review status"
    options={STATUS_OPTIONS}
    selected={value}
    disabled={disabled}
    onChange={onChange}
    data-testid="behaviorlens-mark-reviewed"
  />
);

MarkReviewedControl.propTypes = {
  disabled: PropTypes.bool,
  onChange: PropTypes.func.isRequired,
  value: PropTypes.oneOf(['in_review', 'resolved']).isRequired
};

export default MarkReviewedControl;
