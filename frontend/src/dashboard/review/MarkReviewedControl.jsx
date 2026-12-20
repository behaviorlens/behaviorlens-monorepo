import React from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { SegmentedControl } from '../../ui';
import { IconCheck } from '../../ui/icons';

const StatusOptionLabel = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;

  svg {
    width: 13px;
    height: 13px;
    flex: 0 0 auto;
    stroke-width: 2.6;
  }
`;

const StatusOptionDot = styled.span`
  width: 7px;
  height: 7px;
  border-radius: 999px;
  background: currentColor;
  flex: 0 0 auto;
`;

const StatusSegmentedControl = styled(SegmentedControl)`
  background: #f3f4fa;
  border: 1px solid #e6e8f4;

  .mantine-SegmentedControl-indicator {
    background: #ffffff;
    box-shadow: 0 1px 2px rgba(10, 21, 81, 0.08);
  }

  .mantine-SegmentedControl-label {
    color: #6f76a7;
    font-weight: 500;
  }

  .mantine-SegmentedControl-label:hover:not([data-active]):not([data-disabled]) {
    color: #343c6a;
  }

  .mantine-SegmentedControl-label[data-active] {
    color: ${({ $resolved }) => ($resolved ? '#64b200' : '#f59e0b')};
    font-weight: 600;
  }
`;

const STATUS_OPTIONS = [
  {
    value: 'in_review',
    text: (
      <StatusOptionLabel>
        <StatusOptionDot aria-hidden="true" />
        In review
      </StatusOptionLabel>
    )
  },
  {
    value: 'resolved',
    text: (
      <StatusOptionLabel>
        <IconCheck aria-hidden="true" />
        Reviewed
      </StatusOptionLabel>
    )
  }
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
  <StatusSegmentedControl
    $resolved={value === 'resolved'}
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
