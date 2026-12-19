import React from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { Tag } from '../../ui';
import { attemptState } from './evaluationText';

const COLORS = {
  success: ['#1f6b1f', '#e2f5df'],
  failure: ['#b42318', '#fde8e8'],
  inconclusive: ['#8a5300', '#fdf0d5'],
  technical_interruption: ['#4f568a', '#e3e5f5'],
  waiting: ['#4f568a', '#f3f3fe'],
  running: ['#0062c0', '#e6f4ff']
};

const Badge = styled(Tag)`
  flex: 0 0 auto;
  color: ${({ $state }) => COLORS[$state]?.[0] || COLORS.waiting[0]};
  background: ${({ $state }) => COLORS[$state]?.[1] || COLORS.waiting[1]};
  font-weight: 600;
`;

// An attempt's outcome in one word: Success, Failure, Inconclusive, or where it is until then.
const OutcomeBadge = ({ ended = true, outcome = null, size = 'small', title = undefined }) => {
  const { key, label } = attemptState({ ended, outcome });
  return (
    <Badge $state={key} size={size} title={title} data-testid="outcome-badge" data-outcome={key}>
      {label}
    </Badge>
  );
};

OutcomeBadge.propTypes = {
  ended: PropTypes.bool,
  outcome: PropTypes.string,
  size: PropTypes.string,
  title: PropTypes.string
};

export default OutcomeBadge;
