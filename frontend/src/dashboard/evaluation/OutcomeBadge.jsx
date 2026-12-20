import React from 'react';
import PropTypes from 'prop-types';
import styled, { css } from 'styled-components';
import { Tag } from '../../ui';
import {
  IconCheck, IconClock, IconInfoCircle, IconXmark
} from '../../ui/icons';
import { attemptState } from './evaluationText';

// [text, background]
const COLORS = {
  success: ['#1f6b1f', '#e2f5df'],
  failure: ['#b42318', '#fde8e8'],
  inconclusive: ['#8a5300', '#fdf0d5'],
  technical_interruption: ['#4f568a', '#e3e5f5'],
  waiting: ['#4f568a', '#f3f3fe'],
  running: ['#0062c0', '#e6f4ff']
};

const ICONS = {
  success: IconCheck,
  failure: IconXmark,
  inconclusive: IconInfoCircle,
  technical_interruption: IconInfoCircle,
  waiting: IconClock,
  running: IconClock
};

const Badge = styled(Tag)`
  flex: 0 0 auto;
  color: ${({ $state }) => COLORS[$state]?.[0] || COLORS.waiting[0]};
  background: ${({ $state }) => COLORS[$state]?.[1] || COLORS.waiting[1]};
  font-weight: 600;

  ${({ $prominent }) => $prominent && css`
    && {
      height: auto;
      padding: 4px 10px;
      border: 0;
      border-radius: 999px;
      font-size: 13px;
      font-weight: 600;
      line-height: 16px;
    }

    > span {
      display: inline-flex;
      align-items: center;
      gap: 5px;
    }

    svg {
      display: block;
      width: 13px;
      height: 13px;
      flex: 0 0 auto;
    }
  `}
`;

// An attempt's outcome in one word: Success, Failure, Inconclusive, or where it is until then.
const OutcomeBadge = ({
  ended = true, outcome = null, prominent = false, size = 'small', title = undefined
}) => {
  const { key, label } = attemptState({ ended, outcome });
  const Icon = prominent ? (ICONS[key] || IconInfoCircle) : null;
  const thickStroke = key === 'success' || key === 'failure';
  return (
    <Badge
      $prominent={prominent}
      $state={key}
      size={size}
      title={title}
      data-testid="outcome-badge"
      data-outcome={key}
    >
      {Icon && <Icon strokeWidth={thickStroke ? 2.2 : undefined} aria-hidden="true" />}
      {label}
    </Badge>
  );
};

OutcomeBadge.propTypes = {
  ended: PropTypes.bool,
  outcome: PropTypes.string,
  prominent: PropTypes.bool,
  size: PropTypes.string,
  title: PropTypes.string
};

export default OutcomeBadge;
