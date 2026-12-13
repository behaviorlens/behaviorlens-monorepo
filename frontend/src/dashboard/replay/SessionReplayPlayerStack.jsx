import React from 'react';
import PropTypes from 'prop-types';
import { ReplayTransportDock, StageArea } from '../workspace/ScBehaviorLensWorkspace';
import NoteSharePopover from '../notes/NoteSharePopover';
import ReplayControlBar from './ReplayControlBar';
import ReplayStageView from './ReplayStageView';
import ReplayUpNext from './ReplayUpNext';
import SessionTimeline from './SessionTimeline';
import { PLAYBACK_SPEED_OPTIONS } from '../workspace/sessionDetailConstants';
import { NOOP } from '../../lib/propDefaults';

export const SessionReplayStageStack = ({
  isEmbedded,
  replayReady,
  replayStageProps,
  seekReplay,
  showAgentUserActivityBar,
  togglePlay,
  upNext = null
}) => (
  <>
    <StageArea className="behaviorlens-workspace-stage">
      <ReplayStageView
        {...replayStageProps}
        hideHeatmapToolbar
        onTogglePlayback={togglePlay}
        showBookmarkOverlay={false}
      />
      {upNext && (
        <ReplayUpNext
          countdown={upNext.countdown}
          onCancel={upNext.onCancel}
          onDismiss={upNext.onDismiss}
          onPlayNow={upNext.onPlayNow}
          session={upNext.session}
          sessionId={upNext.sessionId}
        />
      )}
    </StageArea>
  </>
);

export const SessionReplayTimeline = ({
  activitySparklineOptions = null, isPlayingRef = null, onSeekActivity, onSelectNote, payload,
  playerInstanceRef, playerMountRevision, replayDurationMs, replayReady, seekReplay
}) => (
  <SessionTimeline
    activitySparklineOptions={activitySparklineOptions}
    events={payload.events}
    isPlayingRef={isPlayingRef}
    onSeekActivity={onSeekActivity}
    onSelectNote={onSelectNote}
    playerInstanceRef={playerInstanceRef}
    replayDurationMs={replayDurationMs}
    replayReady={replayReady}
    replayRevision={playerMountRevision}
    seekReplay={seekReplay}
  />
);

export const SessionReplayControls = ({
  canFullscreen = true, getReplayCurrentTime, onFullscreenChange, onNoteSaved = NOOP,
  onNotePopoverChange = NOOP, onOpenNote, isPlayingRef = null, noteShareOpenRequest = 0, payload,
  playerInstanceRef, playerMountRevision,
  replayDurationMs, replayReady, seekReplay, skipInactivePreferenceRef, stageRef, togglePlay, warming
}) => (
  <ReplayControlBar
    canFullscreen={canFullscreen}
    events={payload.events}
    getReplayCurrentTime={getReplayCurrentTime}
    noteSlot={(
      <NoteSharePopover
        getReplayCurrentTime={getReplayCurrentTime}
        onNoteSaved={onNoteSaved}
        onOpenChange={onNotePopoverChange}
        onOpenPopover={onOpenNote}
        openRequest={noteShareOpenRequest}
      />
    )}
    isPlayingRef={isPlayingRef}
    onFullscreenChange={onFullscreenChange}
    playerInstanceRef={playerInstanceRef}
    replayDurationMs={replayDurationMs}
    replayReady={replayReady}
    replayRevision={playerMountRevision}
    seekReplay={seekReplay}
    skipInactivePreferenceRef={skipInactivePreferenceRef}
    speedOptions={PLAYBACK_SPEED_OPTIONS}
    stageRef={stageRef}
    togglePlay={togglePlay}
    warming={warming}
  />
);

// Each part declares the defaults for the props it uses.
const SessionReplayPlayerStack = props => {
  return (
    <>
      <SessionReplayStageStack {...props} />
      <ReplayTransportDock data-testid="behaviorlens-transport-dock">
        <SessionReplayTimeline {...props} />
        <SessionReplayControls {...props} />
      </ReplayTransportDock>
    </>
  );
};

SessionReplayPlayerStack.propTypes = {
  activitySparklineOptions: PropTypes.object,
  canFullscreen: PropTypes.bool,
  getReplayCurrentTime: PropTypes.func.isRequired,
  isEmbedded: PropTypes.bool.isRequired,
  isPlayingRef: PropTypes.shape({ current: PropTypes.bool }),
  noteShareOpenRequest: PropTypes.number,
  onFullscreenChange: PropTypes.func.isRequired,
  onNoteSaved: PropTypes.func,
  onNotePopoverChange: PropTypes.func,
  onOpenNote: PropTypes.func.isRequired,
  onSelectNote: PropTypes.func,
  payload: PropTypes.object.isRequired,
  onSeekActivity: PropTypes.func,
  playerInstanceRef: PropTypes.object.isRequired,
  playerMountRevision: PropTypes.number.isRequired,
  replayDurationMs: PropTypes.number.isRequired,
  replayReady: PropTypes.bool.isRequired,
  replayStageProps: PropTypes.object.isRequired,
  seekReplay: PropTypes.func.isRequired,
  sessionId: PropTypes.string.isRequired,
  showAgentUserActivityBar: PropTypes.bool.isRequired,
  skipInactivePreferenceRef: PropTypes.object.isRequired,
  stageRef: PropTypes.object.isRequired,
  togglePlay: PropTypes.func.isRequired,
  upNext: PropTypes.shape({
    countdown: PropTypes.number.isRequired,
    onCancel: PropTypes.func.isRequired,
    onDismiss: PropTypes.func,
    onPlayNow: PropTypes.func.isRequired,
    session: PropTypes.object,
    sessionId: PropTypes.oneOfType([PropTypes.number, PropTypes.string]).isRequired
  }),
  warming: PropTypes.bool.isRequired
};

SessionReplayStageStack.propTypes = SessionReplayPlayerStack.propTypes;
SessionReplayTimeline.propTypes = SessionReplayPlayerStack.propTypes;
SessionReplayControls.propTypes = SessionReplayPlayerStack.propTypes;

export default SessionReplayPlayerStack;
