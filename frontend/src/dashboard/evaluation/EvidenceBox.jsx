import React from 'react';
import PropTypes from 'prop-types';
import { formatReplayTimestamp } from '../shared/behaviorLensNoteTimestamps';
import {
  EvidenceCount,
  EvidenceFrame,
  EvidenceHeader,
  EvidenceIcon,
  EvidenceLine,
  EvidenceList,
  EvidenceSeek,
  EvidenceText
} from './ScBehaviorLensEvaluation';

// One row: a tinted status icon, what it says and, if it has a moment in the replay, an
// Activity Log-style timestamp. With onSeek the row jumps the replay to that moment;
// without it the time is only shown.
export const EvidenceRow = ({
  active = false, icon, offsetMs = null, onSeek, state, text, tone, ...rest
}) => {
  const said = `${state}: ${text}`;
  const clock = offsetMs === null ? null : formatReplayTimestamp(offsetMs);
  const seekable = clock !== null && typeof onSeek === 'function';

  return (
    <li {...rest}>
      <EvidenceLine
        $active={active}
        $clickable={seekable}
        $tone={tone}
        aria-current={active ? 'true' : undefined}
        role={seekable ? undefined : 'group'}
        aria-label={seekable ? undefined : said}
      >
        <EvidenceIcon $tone={tone}>{icon}</EvidenceIcon>
        <EvidenceText>{text}</EvidenceText>
        {clock !== null && !seekable && (
          <EvidenceSeek as="span" $static>
            <time>{clock}</time>
          </EvidenceSeek>
        )}
        {seekable && (
          <EvidenceSeek
            type="button"
            aria-label={`Jump replay to ${clock}. ${said}`}
            onClick={() => onSeek(offsetMs)}
          >
            <time>{clock}</time>
          </EvidenceSeek>
        )}
      </EvidenceLine>
    </li>
  );
};

EvidenceRow.propTypes = {
  active: PropTypes.bool,
  icon: PropTypes.node.isRequired,
  offsetMs: PropTypes.number,
  onSeek: PropTypes.func,
  state: PropTypes.string.isRequired,
  text: PropTypes.string.isRequired,
  tone: PropTypes.oneOf(['good', 'bad', 'neutral']).isRequired
};

const EvidenceBox = ({ children, count, title }) => (
  <EvidenceFrame>
    <EvidenceHeader>
      <h4>{title}</h4>
      <EvidenceCount>{count}</EvidenceCount>
    </EvidenceHeader>
    <EvidenceList>{children}</EvidenceList>
  </EvidenceFrame>
);

EvidenceBox.propTypes = {
  children: PropTypes.node.isRequired,
  count: PropTypes.string.isRequired,
  title: PropTypes.string.isRequired
};

export default EvidenceBox;
