import React, { useEffect } from 'react';
import PropTypes from 'prop-types';
import { IconPlayFilled } from '../../ui/icons';
import {
  ReplayUpNextActions,
  ReplayUpNextButton,
  ReplayUpNextCard,
  ReplayUpNextIdentity,
  ReplayUpNextKicker,
  ReplayUpNextMeta,
  ReplayUpNextOverlay,
  ReplayUpNextStats,
  ReplayUpNextTitle
} from '../workspace/ScBehaviorLensWorkspace';
import {
  formatSessionDuration,
  formatSessionEventCount,
  getSessionIdentity
} from '../sessions/behaviorLensSessionRows';

const ReplayUpNext = ({
  countdown, onCancel, onDismiss = null, onPlayNow, session = null, sessionId
}) => {
  useEffect(() => {
    const handleEscape = event => {
      if (event.key === 'Escape') {
        onCancel();
      }
    };
    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [onCancel]);

  const title = String(session?.page_title || '').trim() || 'Next session';
  const identity = getSessionIdentity(session, sessionId);
  const duration = formatSessionDuration(session?.duration_s);
  const eventCount = formatSessionEventCount(session?.event_count);

  return (
    <ReplayUpNextOverlay
      role="dialog"
      aria-label="Up next"
      data-testid="behaviorlens-replay-up-next"
      onClick={event => {
        // Only the dimmed area around the card, not the card itself.
        if (event.target === event.currentTarget) (onDismiss || onCancel)();
      }}
    >
      <ReplayUpNextCard>
        <ReplayUpNextKicker aria-live="polite">
          {`Up next in ${countdown} ${countdown === 1 ? 'second' : 'seconds'}`}
        </ReplayUpNextKicker>
        <ReplayUpNextTitle>{title}</ReplayUpNextTitle>
        <ReplayUpNextMeta>
          <ReplayUpNextIdentity title={identity}>{identity}</ReplayUpNextIdentity>
          <ReplayUpNextStats>{`\u00a0· ${duration} · ${eventCount}`}</ReplayUpNextStats>
        </ReplayUpNextMeta>
        <ReplayUpNextActions>
          <ReplayUpNextButton
            type="button"
            colorStyle="secondary"
            variant="outline"
            size="small"
            onClick={onCancel}
          >
            Cancel
          </ReplayUpNextButton>
          <ReplayUpNextButton
            type="button"
            colorStyle="primary"
            variant="filled"
            size="small"
            startIcon={IconPlayFilled}
            onClick={onPlayNow}
          >
            Play next
          </ReplayUpNextButton>
        </ReplayUpNextActions>
      </ReplayUpNextCard>
    </ReplayUpNextOverlay>
  );
};

ReplayUpNext.propTypes = {
  countdown: PropTypes.number.isRequired,
  onCancel: PropTypes.func.isRequired,
  onDismiss: PropTypes.func,
  onPlayNow: PropTypes.func.isRequired,
  session: PropTypes.object,
  sessionId: PropTypes.oneOfType([PropTypes.number, PropTypes.string]).isRequired
};

export default ReplayUpNext;
