import React, { useMemo, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { formatReplayClock } from './ReplayControlBar';
import SessionActivityCard from './SessionActivityCard';
import { useSessionReviewMetadataContext } from '../review/SessionReviewMetadataPanel';
import useCurrentReplayTime from './useReplayCurrentTime';
import { buildInactivityGaps } from './behaviorLensInactivity';
import { collectTimestampedNotes } from './behaviorLensSessionTimeline';
import {
  CompactInactive,
  CompactPlayed,
  CompactPlayhead,
  CompactTimeline,
  CompactTrack,
  EmptyTimeline,
  NotesStrip,
  NotesStripIcon,
  TimelineClock,
  TimelineClockRow,
  TimelineShell
} from './ScBehaviorLensSessionTimeline';
import { EMPTY_ARRAY } from '../../lib/propDefaults';

const percentAt = (offsetMs, duration) => (
  duration > 0 ? Math.min(100, Math.max(0, (offsetMs / duration) * 100)) : 0
);
const EMPTY_NOTES = [];
const formatTimelineClock = ms => {
  const [minutes, seconds] = formatReplayClock(ms).split(':');
  return `${minutes.padStart(2, '0')}:${seconds}`;
};

const SessionTimeline = ({
  activitySparklineOptions = null,
  events = EMPTY_ARRAY,
  isPlayingRef = null,
  onSeekActivity,
  onSelectNote,
  playbackLocked = false,
  playerInstanceRef,
  replayDurationMs,
  replayReady,
  replayRevision = 0,
  seekReplay,
  showNotes = true
}) => {
  const reviewContext = useSessionReviewMetadataContext();
  const notes = showNotes && Array.isArray(reviewContext?.controller?.notes)
    ? reviewContext.controller.notes
    : EMPTY_NOTES;
  const liveTimeMs = useCurrentReplayTime(playerInstanceRef, replayReady, replayRevision);
  const duration = Math.max(0, Number(replayDurationMs) || 0);
  // Locking Scroll Maps prevents seeking; it should not visually move the
  // progress or playhead away from the moment the reviewer was watching.
  const currentTimeMs = liveTimeMs;
  const noteMarks = useMemo(
    () => collectTimestampedNotes(notes, duration),
    [duration, notes]
  );
  const inactivityGaps = useMemo(() => buildInactivityGaps(events), [events]);

  const seekPreservingPlay = offsetMs => (
    seekReplay(offsetMs, Boolean(isPlayingRef?.current))
  );
  // Scroll Maps freezes playback: the track, sparkline, and note icons
  // must not seek, and they use the same faded disabled look as play.
  //
  // Pressing the bar jumps there and holding it drags the playhead, as on a
  // video site: the replay follows paused, and playback carries on from where
  // the pointer is let go if it was playing before.
  const [dragMs, setDragMs] = useState(null);
  const dragRef = useRef(null);
  const trackRef = useRef(null);
  const offsetAt = event => {
    const bounds = trackRef.current.getBoundingClientRect();
    const ratio = bounds.width > 0 ? (event.clientX - bounds.left) / bounds.width : 0;
    return Math.round(Math.min(1, Math.max(0, ratio)) * duration);
  };
  // Rebuilding a frame is not free, so while dragging the replay is moved at
  // most every 80 ms; the playhead itself follows the pointer every move.
  const followDrag = offsetMs => {
    const drag = dragRef.current;
    setDragMs(offsetMs);
    const now = performance.now();
    if (now - drag.seekedAt < 80) return;
    drag.seekedAt = now;
    seekReplay(offsetMs, false);
  };
  // The bar keeps the pointer until it is let go, so letting go over a note
  // marker never opens that note. A press on a note marker opens it only when
  // the pointer did not move; moving it first drags the playhead instead.
  const startDrag = (event, note = null) => {
    if (playbackLocked || event.button !== 0 || !trackRef.current) return;
    event.preventDefault();
    trackRef.current.setPointerCapture?.(event.pointerId);
    dragRef.current = {
      moved: false,
      note,
      seekedAt: 0,
      startX: event.clientX,
      wasPlaying: Boolean(isPlayingRef?.current)
    };
    if (!note) followDrag(offsetAt(event));
  };
  const handlePointerMove = event => {
    const drag = dragRef.current;
    if (!drag) return;
    if (Math.abs(event.clientX - drag.startX) > 3) drag.moved = true;
    if (drag.note && !drag.moved) return;
    followDrag(offsetAt(event));
  };
  const openNote = note => {
    seekReplay(note.offsetMs, false);
    if (typeof onSelectNote === 'function' && note.noteId != null) {
      onSelectNote(note.noteId, note.offsetMs);
    }
  };
  const endDrag = event => {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;
    setDragMs(null);
    if (drag.note && !drag.moved) {
      if (event.type === 'pointerup') openNote(drag.note);
      return;
    }
    seekReplay(offsetAt(event), drag.wasPlaying);
  };
  const shownTimeMs = dragMs ?? currentTimeMs;

  return (
    <TimelineShell data-testid="behaviorlens-session-timeline">
      {duration > 0 ? (
        <CompactTimeline>
          <SessionActivityCard
            onSeek={offsetMs => (
              onSeekActivity
                ? onSeekActivity(offsetMs, Boolean(isPlayingRef?.current))
                : seekPreservingPlay(offsetMs)
            )}
            options={activitySparklineOptions}
            seekEnabled={!playbackLocked}
          />
          <CompactTrack
            role="slider"
            tabIndex={playbackLocked ? -1 : 0}
            aria-disabled={playbackLocked || undefined}
            aria-label={playbackLocked ? 'Session timeline' : 'Seek session timeline'}
            $locked={playbackLocked}
            ref={trackRef}
            onPointerDown={playbackLocked ? undefined : startDrag}
            onPointerMove={playbackLocked ? undefined : handlePointerMove}
            onPointerUp={playbackLocked ? undefined : endDrag}
            onPointerCancel={playbackLocked ? undefined : endDrag}
            onKeyDown={playbackLocked ? undefined : (event => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                seekPreservingPlay(currentTimeMs);
              }
            })}
            data-testid="behaviorlens-timeline-track"
          >
            <CompactPlayed $percent={percentAt(shownTimeMs, duration)} />
            {inactivityGaps.map(gap => (
              <CompactInactive
                key={gap.id}
                aria-hidden="true"
                data-testid="behaviorlens-timeline-inactivity"
                $startPercent={percentAt(gap.startMs, duration)}
                $endPercent={percentAt(gap.endMs, duration)}
              />
            ))}
            <CompactPlayhead $percent={percentAt(shownTimeMs, duration)} />
          </CompactTrack>
          <NotesStrip data-testid="behaviorlens-notes-strip">
            {noteMarks.map(note => (
              <NotesStripIcon
                key={note.id}
                type="button"
                disabled={playbackLocked}
                $locked={playbackLocked}
                $percent={percentAt(note.offsetMs, duration)}
                aria-label={playbackLocked
                  ? `Note at ${formatReplayClock(note.offsetMs)}`
                  : `Jump replay to note at ${formatReplayClock(note.offsetMs)}`}
                title={playbackLocked ? 'Playback is paused on Scroll Maps' : note.label}
                data-testid="behaviorlens-timeline-note"
                onPointerDown={playbackLocked ? undefined : event => startDrag(event, note)}
                // Only the keyboard reaches this: a pointer press is handed to
                // the bar above, which opens the note on a plain click.
                onClick={playbackLocked ? undefined : event => {
                  if (event.detail === 0) openNote(note);
                }}
              />
            ))}
          </NotesStrip>
          <TimelineClockRow aria-hidden="true">
            <TimelineClock>{formatTimelineClock(0)}</TimelineClock>
            <TimelineClock>{formatTimelineClock(duration)}</TimelineClock>
          </TimelineClockRow>
        </CompactTimeline>
      ) : <EmptyTimeline>No timeline data is available for this replay.</EmptyTimeline>}
    </TimelineShell>
  );
};

SessionTimeline.propTypes = {
  activitySparklineOptions: PropTypes.object,
  events: PropTypes.array,
  isPlayingRef: PropTypes.shape({ current: PropTypes.bool }),
  onSeekActivity: PropTypes.func,
  onSelectNote: PropTypes.func,
  playbackLocked: PropTypes.bool,
  playerInstanceRef: PropTypes.shape({ current: PropTypes.any }).isRequired,
  replayDurationMs: PropTypes.number.isRequired,
  replayReady: PropTypes.bool.isRequired,
  replayRevision: PropTypes.number,
  seekReplay: PropTypes.func.isRequired,
  showNotes: PropTypes.bool
};

export default SessionTimeline;
