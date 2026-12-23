import React from 'react';
import PropTypes from 'prop-types';
import { IconCheck, IconXmark } from '../../ui/icons';
import EvidenceBox, { EvidenceRow } from './EvidenceBox';
import { ruleLabel } from './evaluationText';

const GROUPS = [
  { criteria: 'success', title: 'Success rules', word: 'met' },
  { criteria: 'failure', title: 'Failure rules', word: 'happened' }
];

// Green ✓ means the rule matched; red × means it did not (same for both sections).
const lookOf = ({ criteria, met }) => {
  if (criteria === 'failure') {
    return met
      ? { Icon: IconCheck, state: 'Happened', tone: 'good' }
      : { Icon: IconXmark, state: 'Did not happen', tone: 'bad' };
  }
  return met
    ? { Icon: IconCheck, state: 'Met', tone: 'good' }
    : { Icon: IconXmark, state: 'Not met', tone: 'bad' };
};

// Each rule an attempt was graded by: whether it was met, and when. Without onSeek the
// rows only show their times (Test rules).
const CheckGroups = ({ activeCheckPath = null, checks, onSeek = null }) => GROUPS.map(({
  criteria, title, word
}) => {
  const rows = checks.filter(check => check.criteria === criteria);
  if (rows.length === 0) return null;
  const met = rows.filter(check => check.met).length;
  return (
    <EvidenceBox key={criteria} title={title} count={`${met} of ${rows.length} ${word}`}>
      {rows.map(check => {
        const { Icon, state, tone } = lookOf(check);
        return (
          <EvidenceRow
            key={check.path}
            active={check.path === activeCheckPath}
            data-testid="evaluation-check"
            data-met={check.met}
            icon={<Icon strokeWidth={2.5} aria-hidden="true" />}
            offsetMs={check.evidence?.replay_time_ms ?? null}
            onSeek={onSeek ? offsetMs => onSeek(offsetMs, check.path) : undefined}
            state={state}
            text={ruleLabel(check.description)}
            tone={tone}
          />
        );
      })}
    </EvidenceBox>
  );
});

CheckGroups.propTypes = {
  activeCheckPath: PropTypes.string,
  checks: PropTypes.arrayOf(PropTypes.shape({
    criteria: PropTypes.string.isRequired,
    path: PropTypes.string.isRequired,
    description: PropTypes.string.isRequired,
    met: PropTypes.bool.isRequired,
    evidence: PropTypes.shape({ replay_time_ms: PropTypes.number.isRequired })
  })).isRequired,
  onSeek: PropTypes.func
};

export default CheckGroups;
