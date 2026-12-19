import React, { useState } from 'react';
import PropTypes from 'prop-types';
import { IconPlayFilled } from '../../ui/icons';
import { AiSummarySeekChip, AiSummarySeekMore, AiSummarySeekRow } from './ScBehaviorLensAiSummary';
import { formatReplayTimestamp } from '../shared/behaviorLensNoteTimestamps';

const VISIBLE_SEEK_CHIPS = 3;

// The moments something rests on, as times that play the replay from there. The Task
// evaluation tab uses it too.
const SeekClocks = ({ offsets, onSeek }) => {
  const [expanded, setExpanded] = useState(false);
  const hiddenCount = offsets.length - VISIBLE_SEEK_CHIPS;
  const visibleOffsets = expanded || hiddenCount <= 0
    ? offsets
    : offsets.slice(0, VISIBLE_SEEK_CHIPS);

  return (
    <AiSummarySeekRow>
      {visibleOffsets.map(offset => {
        const clock = formatReplayTimestamp(offset);
        return (
          <AiSummarySeekChip
            key={offset}
            type="button"
            aria-label={`Jump replay to ${clock}`}
            onClick={() => onSeek(offset)}
          >
            <IconPlayFilled aria-hidden="true" />
            {clock}
          </AiSummarySeekChip>
        );
      })}
      {!expanded && hiddenCount > 0 && (
        <AiSummarySeekMore type="button" onClick={() => setExpanded(true)}>
          {`+${hiddenCount} more`}
        </AiSummarySeekMore>
      )}
    </AiSummarySeekRow>
  );
};

SeekClocks.propTypes = {
  offsets: PropTypes.arrayOf(PropTypes.number).isRequired,
  onSeek: PropTypes.func.isRequired
};

export default SeekClocks;
