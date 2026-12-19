import React from 'react';
import PropTypes from 'prop-types';
import { Tooltip } from '../../ui';
import { RAIL_VIEW_QUERY_KEY, TASK_EVALUATION_RAIL_VIEW } from '../shared/behaviorLensPaths';
import { IconPlayFilled } from '../../ui/icons';
import {
  BookmarkBlock,
  ContextBlock,
  IdentityBlock,
  IdentityName,
  PathUrlContainer,
  PathUrlTooltipTrigger,
  PlayPill,
  RowSubText,
  SessionRow,
  SkeletonBlock
} from './ScBehaviorLensSessionListPage';
import {
  VisitorContextLabel,
  VisitorContextLabels
} from './ScBehaviorLensSessionListVisitorContext';
import OutcomeBadge from '../evaluation/OutcomeBadge';
import { SessionOutcomeLink, SessionRowLink } from './ScBehaviorLensSessionNavigation';
import {
  SessionListBookmarkIndicator,
  SessionListReviewStatus,
  useSessionListReviewMetadataContext
} from '../review/SessionListReviewMetadataSummary';
import {
  buildSessionMetaLine,
  formatSessionDuration,
  formatSessionDurationCompact,
  getSessionIdentity
} from './behaviorLensSessionRows';

// A study visit usually holds one attempt; a row has room for a few.
const MAX_OUTCOMES = 3;

// The same session, opened at its Task evaluation tab.
const withRailView = location => {
  const params = new URLSearchParams(location.search);
  params.set(RAIL_VIEW_QUERY_KEY, TASK_EVALUATION_RAIL_VIEW);
  return { ...location, search: `?${params.toString()}` };
};

const PathUrlTooltip = ({ url }) => {
  const visibleUrl = url.replace(/^https?:\/\/[^/]+(?=\/|$)/iu, '');

  return (
    <PathUrlContainer>
      <Tooltip
        as={PathUrlTooltipTrigger}
        tabIndex={0}
        title={url}
        tooltipStyle={{
          maxWidth: '320px',
          overflowWrap: 'anywhere',
          whiteSpace: 'normal'
        }}
        usePortal
      >
        {visibleUrl}
      </Tooltip>
    </PathUrlContainer>
  );
};

PathUrlTooltip.propTypes = {
  url: PropTypes.string.isRequired
};

const SessionListRow = ({
  contextLabel = '',
  contextVariant = 'source',
  country = '',
  detailLocation,
  entered = false,
  session,
  sessionId,
  showBookmark = true
}) => {
  const duration = formatSessionDuration(session.duration_s);
  const contextLabels = contextLabel.split(' · ').filter(Boolean);
  // The row itself is the visibility anchor so review metadata still loads
  // lazily when the bookmark indicator is hidden.
  const { observeRef } = useSessionListReviewMetadataContext();

  return (
    <SessionRow $entered={entered} ref={observeRef}>
      <SessionRowLink
        to={detailLocation}
        aria-label={`Open session ${sessionId}, duration ${duration}`}
      />
      <PlayPill aria-hidden="true">
        <IconPlayFilled />
        {formatSessionDurationCompact(session.duration_s)}
      </PlayPill>

      <IdentityBlock>
        <IdentityName>
          <span>{getSessionIdentity(session, sessionId)}</span>
          <SessionListReviewStatus />
          {(session.attempts || []).slice(0, MAX_OUTCOMES).map(attempt => (
            <SessionOutcomeLink
              key={attempt.id}
              to={withRailView(detailLocation)}
              title={`${attempt.task_title}: open its evaluation`}
            >
              <OutcomeBadge ended={attempt.ended} outcome={attempt.outcome} />
            </SessionOutcomeLink>
          ))}
          {session.attempts?.length > MAX_OUTCOMES && (
            <RowSubText>{`+${session.attempts.length - MAX_OUTCOMES}`}</RowSubText>
          )}
        </IdentityName>
        <RowSubText>{buildSessionMetaLine({ country, session })}</RowSubText>
      </IdentityBlock>

      <ContextBlock $variant={contextVariant}>
        {contextLabels.length > 0 && (
          <VisitorContextLabels>
            {contextLabels.map(label => (
              <VisitorContextLabel key={label}>{label}</VisitorContextLabel>
            ))}
          </VisitorContextLabels>
        )}
        <PathUrlTooltip url={session.url || '-'} />
      </ContextBlock>

      <BookmarkBlock>
        {showBookmark && <SessionListBookmarkIndicator />}
      </BookmarkBlock>
    </SessionRow>
  );
};

SessionListRow.propTypes = {
  contextLabel: PropTypes.string,
  contextVariant: PropTypes.string,
  country: PropTypes.string,
  detailLocation: PropTypes.object.isRequired,
  entered: PropTypes.bool,
  session: PropTypes.object.isRequired,
  sessionId: PropTypes.oneOfType([PropTypes.number, PropTypes.string]).isRequired,
  showBookmark: PropTypes.bool
};

export const SessionListRowSkeleton = () => (
  <SessionRow $skeleton>
    <PlayPill aria-hidden="true">
      <SkeletonBlock $width={40} $height={12} />
    </PlayPill>
    <IdentityBlock>
      <SkeletonBlock $width="45%" $height={15} />
      <SkeletonBlock $width="75%" $height={13} />
    </IdentityBlock>
    <ContextBlock>
      <SkeletonBlock $width="60%" $height={14} />
      <SkeletonBlock $width="90%" $height={13} />
    </ContextBlock>
    <BookmarkBlock>
      <SkeletonBlock $width={16} $height={16} />
    </BookmarkBlock>
  </SessionRow>
);

export default SessionListRow;
