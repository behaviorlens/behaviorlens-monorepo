import React, {
  createContext, useContext, useState
} from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { UnstyledButton } from '../../ui';
import { IconBookmark, IconBookmarkFilled } from '../../ui/icons';
import { UserContext } from '../../contexts/UserContext';
import {
  Card,
  CardTitle,
  TimelineChevron,
  TimelineToggle
} from '../workspace/ScBehaviorLensDashboard';
import CollapsibleInsightCard from '../workspace/CollapsibleInsightCard';
import useSessionReviewMetadata from './useSessionReviewMetadata';
import {
  getActiveNoteMention as getActiveNoteMentionShared,
  SessionNoteComposer,
  SessionNoteDeleteDialog,
  SessionNotesList,
  SessionNotesStateGate,
  useReviewMentionUsers
} from '../notes/SessionNotesUI';
import { NOOP, RETURN_FALSE, RETURN_NULL } from '../../lib/propDefaults';

// Re-exported for existing importers/tests.
export const getActiveNoteMention = getActiveNoteMentionShared;

const PanelContent = styled.div``;

const SessionNotesCard = styled(Card)`
  box-sizing: border-box;
  width: 100%;
`;

const BOOKMARKED_COLOR = '#4276ff';
const BOOKMARKED_HOVER_COLOR = '#2e60e8';
const UNBOOKMARKED_COLOR = '#343c6a';
const UNBOOKMARKED_HOVER_COLOR = '#4276ff';

// Playlist ribbon colors/shape, sized up for the session card (20px vs 16px
// on the list). Do not `disabled` while a save is in flight (`aria-busy`).
const BookmarkButton = styled(UnstyledButton)`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  width: ${({ $toolbar }) => ($toolbar ? '32px' : '20px')};
  height: ${({ $toolbar }) => ($toolbar ? '32px' : '20px')};
  padding: 0;
  border: ${({ $toolbar }) => ($toolbar ? '1px solid #d9e8ff' : '0')};
  border-radius: ${({ $toolbar }) => ($toolbar ? '4px' : '0')};
  background: ${({ $toolbar }) => ($toolbar ? '#ffffff' : 'transparent')};
  color: ${({ $bookmarked }) => ($bookmarked ? BOOKMARKED_COLOR : UNBOOKMARKED_COLOR)};
  cursor: pointer;
  user-select: none;
  transition: color 120ms ease, background-color 120ms ease;

  &:hover:not(:disabled),
  &:active:not(:disabled) {
    background: ${({ $toolbar }) => ($toolbar ? '#e7edff' : 'transparent')};
    color: ${({ $bookmarked }) => ($bookmarked ? BOOKMARKED_HOVER_COLOR : UNBOOKMARKED_HOVER_COLOR)};
  }

  &:focus-visible {
    outline: 2px solid #0075e3;
    outline-offset: 2px;
  }

  &:disabled {
    cursor: default;
    opacity: 0.55;
  }

  svg {
    width: ${({ $toolbar }) => ($toolbar ? '16px' : '20px')};
    height: ${({ $toolbar }) => ($toolbar ? '16px' : '20px')};
    stroke-width: ${({ $toolbar }) => ($toolbar ? 2.6 : 2)};
    pointer-events: none;
  }
`;

const ReviewSectionDescription = styled.p`
  margin: 3px 0 10px;
  color: #7b8493;
  font-size: 12px;
  line-height: 1.45;
`;

const SessionReviewMetadataContext = createContext(null);

export const useSessionReviewMetadataContext = () => useContext(SessionReviewMetadataContext);

export const SessionReviewMetadataFeature = ({ children, sessionId }) => {
  const { state: userState } = useContext(UserContext);
  const currentUsername = typeof userState?.user?.username === 'string'
    ? userState.user.username
    : '';
  const controller = useSessionReviewMetadata({ currentUsername, sessionId });

  return (
    <SessionReviewMetadataContext.Provider value={{ controller, currentUsername }}>
      {children}
      {/* One dialog for every notes surface, mounted outside the Note & Share
          popover so its portal cannot be unmounted mid-confirmation. */}
      <SessionNoteDeleteDialog controller={controller} />
    </SessionReviewMetadataContext.Provider>
  );
};

SessionReviewMetadataFeature.propTypes = {
  children: PropTypes.node.isRequired,
  sessionId: PropTypes.string.isRequired
};

export const SessionBookmarkControl = ({ variant = 'ribbon' }) => {
  const { controller } = useSessionReviewMetadataContext();
  const {
    bookmarkPending,
    metadata,
    metadataError,
    metadataLoading,
    toggleBookmark
  } = controller;
  const { bookmarked } = metadata;
  const label = bookmarked ? 'Remove session bookmark' : 'Bookmark session';
  const toolbar = variant === 'toolbar';

  return (
    <BookmarkButton
      type="button"
      className="flex"
      $bookmarked={bookmarked}
      $toolbar={toolbar}
      disabled={metadataLoading || Boolean(metadataError)}
      aria-busy={bookmarkPending}
      aria-label={label}
      aria-pressed={bookmarked}
      onClick={toggleBookmark}
    >
      {bookmarked
        ? <IconBookmarkFilled aria-hidden="true" />
        : <IconBookmark aria-hidden="true" />}
    </BookmarkButton>
  );
};

SessionBookmarkControl.propTypes = { variant: PropTypes.string };
export const SessionNotesPanel = ({
  bodyId = 'behaviorlens-session-notes-body',
  composerRows = 3,
  embedded = false,
  expanded,
  getReplayCurrentTime = RETURN_NULL,
  labelledBy,
  onNoteComposerFocus = NOOP,
  onSeekReplay = RETURN_FALSE,
  onScrollToReplay = NOOP,
  replayDurationMs = 0,
  replayReady = false,
  showDescription = true,
  showHeader = true,
  showNotesList = true
}) => {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(!embedded);
  const panelOpen = expanded === undefined ? uncontrolledOpen : expanded;
  const { mentionUsers, mentionUsersLoading } = useReviewMentionUsers();
  const { controller, currentUsername } = useSessionReviewMetadataContext();

  const NotesShell = showHeader ? SessionNotesCard : CollapsibleInsightCard;
  const notesShellProps = showHeader
    ? { 'data-testid': 'session-notes-panel' }
    : {
      bodyId,
      expanded: panelOpen,
      labelledBy,
      showHeader: false,
      title: 'Notes'
    };

  return (
    <NotesShell {...notesShellProps}>
      {showHeader && (embedded ? (
        <TimelineToggle
          type="button"
          aria-expanded={panelOpen}
          onClick={() => setUncontrolledOpen(open => !open)}
        >
          <span>Notes</span>
          <TimelineChevron $open={panelOpen}>▾</TimelineChevron>
        </TimelineToggle>
      ) : <CardTitle>Notes</CardTitle>)}

      {(!showHeader || panelOpen) && (
        <PanelContent $embedded={embedded}>
          {showDescription && (
            <ReviewSectionDescription>
              To reference a point in the replay, add a timestamp using the 00:00 format—for example, 01:25.
            </ReviewSectionDescription>
          )}

          <SessionNotesStateGate controller={controller}>
            <SessionNoteComposer
              controller={controller}
              rows={composerRows}
              getReplayCurrentTime={getReplayCurrentTime}
              mentionUsers={mentionUsers}
              mentionUsersLoading={mentionUsersLoading}
              onNoteComposerFocus={onNoteComposerFocus}
              replayReady={replayReady}
              variant="panel"
            />
            {showNotesList && (
              <SessionNotesList
                controller={controller}
                currentUsername={currentUsername}
                mentionUsers={mentionUsers}
                mentionUsersLoading={mentionUsersLoading}
                onReplyComposerOpen={onNoteComposerFocus}
                onScrollToReplay={onScrollToReplay}
                onSeekReplay={onSeekReplay}
                replayDurationMs={replayDurationMs}
                replayReady={replayReady}
              />
            )}
          </SessionNotesStateGate>
        </PanelContent>
      )}
    </NotesShell>
  );
};

SessionNotesPanel.propTypes = {
  bodyId: PropTypes.string,
  composerRows: PropTypes.number,
  embedded: PropTypes.bool,
  expanded: PropTypes.bool,
  getReplayCurrentTime: PropTypes.func,
  labelledBy: PropTypes.string,
  onNoteComposerFocus: PropTypes.func,
  onSeekReplay: PropTypes.func,
  onScrollToReplay: PropTypes.func,
  replayDurationMs: PropTypes.number,
  replayReady: PropTypes.bool,
  showDescription: PropTypes.bool,
  showHeader: PropTypes.bool,
  showNotesList: PropTypes.bool
};

const SessionReviewMetadataPanel = ({ embedded = false, sessionId, ...notesProps }) => (
  <SessionReviewMetadataFeature sessionId={sessionId}>
    <SessionBookmarkControl />
    <SessionNotesPanel embedded={embedded} {...notesProps} />
  </SessionReviewMetadataFeature>
);

SessionReviewMetadataPanel.propTypes = {
  embedded: PropTypes.bool,
  getReplayCurrentTime: PropTypes.func,
  onNoteComposerFocus: PropTypes.func,
  onSeekReplay: PropTypes.func,
  onScrollToReplay: PropTypes.func,
  replayDurationMs: PropTypes.number,
  replayReady: PropTypes.bool,
  sessionId: PropTypes.string.isRequired
};

export default SessionReviewMetadataPanel;
