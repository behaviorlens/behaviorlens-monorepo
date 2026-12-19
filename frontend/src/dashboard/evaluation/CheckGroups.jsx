import React from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { IconCheck, IconXmark } from '../../ui/icons';
import SeekClocks from '../ai-summary/SeekClocks';

const Groups = styled.div`
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
`;

const GroupTitle = styled.h4`
  margin: 0 0 6px;
  color: #5b6296;
  font-size: 13px;
  font-weight: 600;
  line-height: 1.4;
`;

const List = styled.ul`
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
`;

const TONE_COLORS = { good: '#2e7d32', bad: '#b42318', neutral: '#6f76a7' };

const Row = styled.li`
  display: flex;
  align-items: flex-start;
  gap: 8px;
  min-width: 0;
  color: #0a1551;
  font-size: 14px;
  line-height: 20px;

  > svg {
    flex: 0 0 auto;
    width: 16px;
    height: 16px;
    margin-top: 2px;
    stroke-width: 2.5;
    color: ${({ $tone }) => TONE_COLORS[$tone]};
  }

  > span:first-of-type {
    flex: 1 1 auto;
    min-width: 0;
    overflow-wrap: anywhere;
  }
`;

// The AI Summary's times, in the colour of the rest of the workspace.
export const EvidenceClocks = styled.span`
  flex: 0 0 auto;

  button {
    height: 24px;
    padding: 0 9px;
    color: #0062c0;
    background: #e6f4ff;

    &:hover {
      background: #cfe8ff;
    }

    &:focus-visible {
      outline-color: #0075e3;
    }
  }
`;

// For a failure rule, being met is the bad news, and not being met is no news.
const toneOf = ({ criteria, met }) => {
  if (criteria === 'failure') return met ? 'bad' : 'neutral';
  return met ? 'good' : 'bad';
};

const CheckRow = ({ check, onSeek }) => {
  const Icon = check.met ? IconCheck : IconXmark;
  return (
    <Row $tone={toneOf(check)} data-testid="evaluation-check" data-met={check.met}>
      <Icon role="img" aria-label={check.met ? 'Met' : 'Not met'} />
      <span>{check.description}</span>
      {check.evidence && (
        <EvidenceClocks>
          <SeekClocks offsets={[check.evidence.replay_time_ms]} onSeek={onSeek} />
        </EvidenceClocks>
      )}
    </Row>
  );
};

const checkShape = PropTypes.shape({
  criteria: PropTypes.string.isRequired,
  path: PropTypes.string.isRequired,
  description: PropTypes.string.isRequired,
  met: PropTypes.bool.isRequired,
  evidence: PropTypes.shape({ replay_time_ms: PropTypes.number.isRequired })
});

CheckRow.propTypes = {
  check: checkShape.isRequired,
  onSeek: PropTypes.func.isRequired
};

// Each rule an attempt was graded by: whether it was met, and when.
const CheckGroups = ({ checks, onSeek }) => (
  <Groups>
    {[['success', 'Success rules'], ['failure', 'Failure rules']].map(([criteria, title]) => {
      const rows = checks.filter(check => check.criteria === criteria);
      return rows.length > 0 && (
        <div key={criteria}>
          <GroupTitle>{title}</GroupTitle>
          <List>
            {rows.map(check => <CheckRow key={check.path} check={check} onSeek={onSeek} />)}
          </List>
        </div>
      );
    })}
  </Groups>
);

CheckGroups.propTypes = {
  checks: PropTypes.arrayOf(checkShape).isRequired,
  onSeek: PropTypes.func.isRequired
};

export default CheckGroups;
