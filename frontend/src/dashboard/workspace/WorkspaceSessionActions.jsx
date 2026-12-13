import React, {
  useContext, useEffect, useRef, useState
} from 'react';
import PropTypes from 'prop-types';
import { AvatarImage, Button } from '../../ui';
import { UserContext } from '../../contexts/UserContext';
import { NOOP } from '../../lib/propDefaults';
import {
  IconAngleDown,
  IconAngleLeft,
  IconAngleRight,
  IconCheck,
  IconUserPlusFilled,
  IconXmark
} from '../../ui/icons';
import {
  WorkspaceActionButtonSkeleton,
  WorkspaceActionCluster,
  WorkspaceActionPopover,
  WorkspaceActionPopoverBody,
  WorkspaceActionPopoverClose,
  WorkspaceActionPopoverHeader,
  WorkspaceActionPopoverTitle,
  WorkspaceIconButton,
  WorkspacePosition,
  WorkspaceReviewAnchor,
  WorkspaceReviewPill,
  WorkspaceReviewPillAssignee,
  WorkspaceReviewPillAvatar,
  WorkspaceReviewPillChevron,
  WorkspaceReviewPillDot,
  WorkspaceReviewPillName,
  WorkspaceReviewPillSep,
  WorkspaceReviewPillStatus
} from './ScBehaviorLensWorkspace';
import {
  SessionBookmarkControl
} from '../review/SessionReviewMetadataPanel';
import SessionReviewQueuePanel from '../review/SessionReviewQueuePanel';
import { canSetReviewStatus } from '../review/MarkReviewedControl';
import {
  getReviewerAvatar,
  getReviewerFilterLabel,
  getReviewerInitials,
  loadReviewerFilterOptions
} from '../review/behaviorLensSessionReviewers';
import useSessionReviewQueue from '../review/useSessionReviewQueue';

const POPOVER_REVIEW = 'review';

const sameUsername = (left, right) => (
  typeof left === 'string' && typeof right === 'string'
  && left.trim().toLowerCase() === right.trim().toLowerCase()
);

const WorkspaceSessionActions = ({
  onNavigateSession, onPopoverOpenChange = NOOP, recentSessions, sessionId
}) => {
  const { state: userState } = useContext(UserContext);
  const currentUsername = userState?.user?.username || '';
  const currentUserName = userState?.user?.name || currentUsername;
  const [openPopover, setOpenPopover] = useState(null);
  const [reviewerDirectoryReady, setReviewerDirectoryReady] = useState(false);
  // The session's review, shared between the unified toolbar pill and the
  // Review popover so status and reviewer changes stay in sync immediately.
  const review = useSessionReviewQueue({ sessionId });
  const reviewPending = review.loading && !review.record;
  const hasReview = Boolean(review.record);
  const isResolved = review.record?.review_status === 'resolved';
  const assignedToMe = sameUsername(review.record?.reviewer, currentUsername);
  const reviewerUsername = review.record?.reviewer || '';
  const reviewerDisplayName = assignedToMe
    ? currentUserName
    : (reviewerDirectoryReady ? getReviewerFilterLabel(reviewerUsername) : reviewerUsername);
  const reviewerPillLabel = assignedToMe ? 'You' : reviewerDisplayName;
  const reviewerInitials = getReviewerInitials(reviewerDisplayName || reviewerUsername);
  const reviewerAvatar = assignedToMe
    ? (userState?.user?.avatarUrl || '')
    : (reviewerDirectoryReady ? getReviewerAvatar(reviewerUsername) : '');
  const popoverTitle = hasReview ? 'Review' : 'Add Reviewer';
  const showStatusInPopover = canSetReviewStatus(review.record);
  const clusterRef = useRef(null);
  const onPopoverOpenChangeRef = useRef(onPopoverOpenChange);
  onPopoverOpenChangeRef.current = onPopoverOpenChange;

  // Resolve reviewer usernames to display names for the toolbar pill.
  useEffect(() => {
    let active = true;
    loadReviewerFilterOptions().then(() => {
      if (active) {
        setReviewerDirectoryReady(true);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // The page holds the Up next countdown while a popover here is open.
  useEffect(() => {
    onPopoverOpenChangeRef.current(Boolean(openPopover));
  }, [openPopover]);
  useEffect(() => () => onPopoverOpenChangeRef.current(false), []);
  const positionLabel = recentSessions.getPositionLabel();

  useEffect(() => {
    setOpenPopover(null);
  }, [sessionId]);

  useEffect(() => {
    if (!openPopover) {
      return undefined;
    }
    // A dropdown opened from inside the popover (the reviewer picker) floats
    // in its own layer at the end of the page, so a click in it is not outside.
    const closeOnOutside = event => {
      if (clusterRef.current?.contains(event.target)) {
        return;
      }
      if (event.target instanceof Element && event.target.closest('.bl-dropdown-list')) {
        return;
      }
      setOpenPopover(null);
    };
    const closeOnEscape = event => {
      if (event.key === 'Escape') {
        setOpenPopover(null);
      }
    };
    document.addEventListener('mousedown', closeOnOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('mousedown', closeOnOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [openPopover]);

  const togglePopover = name => setOpenPopover(current => (current === name ? null : name));
  const statusLabel = isResolved ? 'Reviewed' : 'In review';
  const pillAriaLabel = reviewerUsername
    ? `${statusLabel}, assigned to ${reviewerPillLabel}. Change review details`
    : `${statusLabel}. Change review details`;

  return (
    <WorkspaceActionCluster ref={clusterRef} data-testid="behaviorlens-workspace-actions">
      <WorkspaceReviewAnchor>
        {reviewPending ? (
          <WorkspaceActionButtonSkeleton aria-hidden="true" />
        ) : hasReview ? (
          <WorkspaceReviewPill
            type="button"
            aria-label={pillAriaLabel}
            aria-expanded={openPopover === POPOVER_REVIEW}
            aria-haspopup="dialog"
            aria-controls="behaviorlens-review-popover"
            onClick={() => togglePopover(POPOVER_REVIEW)}
            data-testid="behaviorlens-review-pill"
          >
            <WorkspaceReviewPillStatus $resolved={isResolved}>
              {isResolved
                ? <IconCheck aria-hidden="true" />
                : <WorkspaceReviewPillDot aria-hidden="true" />}
              {statusLabel}
            </WorkspaceReviewPillStatus>
            {reviewerUsername && (
              <>
                <WorkspaceReviewPillSep aria-hidden="true">·</WorkspaceReviewPillSep>
                <WorkspaceReviewPillAssignee>
                  {(reviewerAvatar || reviewerInitials) && (
                    <WorkspaceReviewPillAvatar aria-hidden="true">
                      <AvatarImage src={reviewerAvatar} fallback={reviewerInitials} />
                    </WorkspaceReviewPillAvatar>
                  )}
                  <WorkspaceReviewPillName>{reviewerPillLabel}</WorkspaceReviewPillName>
                </WorkspaceReviewPillAssignee>
              </>
            )}
            <WorkspaceReviewPillChevron aria-hidden="true">
              <IconAngleDown />
            </WorkspaceReviewPillChevron>
          </WorkspaceReviewPill>
        ) : (
          <Button
            type="button"
            colorStyle="primary"
            variant="filled"
            size="small"
            startIcon={IconUserPlusFilled}
            aria-expanded={openPopover === POPOVER_REVIEW}
            aria-haspopup="dialog"
            aria-controls="behaviorlens-review-popover"
            onClick={() => togglePopover(POPOVER_REVIEW)}
          >
            Add Reviewer
          </Button>
        )}
        {openPopover === POPOVER_REVIEW && (
          <WorkspaceActionPopover
            id="behaviorlens-review-popover"
            role="dialog"
            aria-label={popoverTitle}
            $hasStatus={showStatusInPopover}
            data-testid="behaviorlens-review-popover"
          >
            <WorkspaceActionPopoverHeader>
              <WorkspaceActionPopoverTitle>{popoverTitle}</WorkspaceActionPopoverTitle>
              <WorkspaceActionPopoverClose
                type="button"
                aria-label={`Close ${popoverTitle}`}
                onClick={() => setOpenPopover(null)}
              >
                <IconXmark aria-hidden="true" />
              </WorkspaceActionPopoverClose>
            </WorkspaceActionPopoverHeader>
            <WorkspaceActionPopoverBody>
              <SessionReviewQueuePanel
                key={`review-queue-${sessionId}`}
                addReviewerMode
                bodyId="behaviorlens-review-body"
                reviewController={review}
                sessionId={sessionId}
                expanded
                frameless
                onSave={() => {
                  setOpenPopover(null);
                }}
                showHeader={false}
              />
            </WorkspaceActionPopoverBody>
          </WorkspaceActionPopover>
        )}
      </WorkspaceReviewAnchor>
      <SessionBookmarkControl variant="toolbar" />
      <WorkspaceIconButton
        type="button"
        $muted
        $chevron
        aria-label="Previous session"
        disabled={recentSessions.loading || !recentSessions.previous}
        onClick={() => onNavigateSession(recentSessions.previous)}
        data-testid="behaviorlens-rail-prev"
      >
        <IconAngleLeft aria-hidden="true" />
      </WorkspaceIconButton>
      <WorkspaceIconButton
        type="button"
        $muted
        $chevron
        aria-label="Next session"
        disabled={recentSessions.loading || !recentSessions.next}
        onClick={() => onNavigateSession(recentSessions.next)}
        data-testid="behaviorlens-rail-next"
      >
        <IconAngleRight aria-hidden="true" />
      </WorkspaceIconButton>
      {positionLabel ? (
        <WorkspacePosition data-testid="behaviorlens-rail-position">{positionLabel}</WorkspacePosition>
      ) : (
        <WorkspacePosition data-testid="behaviorlens-rail-position-unavailable">
          {recentSessions.loading ? 'Loading…' : 'Not in list'}
        </WorkspacePosition>
      )}
    </WorkspaceActionCluster>
  );
};

WorkspaceSessionActions.propTypes = {
  onNavigateSession: PropTypes.func.isRequired,
  onPopoverOpenChange: PropTypes.func,
  recentSessions: PropTypes.object.isRequired,
  sessionId: PropTypes.string.isRequired
};

export default WorkspaceSessionActions;
