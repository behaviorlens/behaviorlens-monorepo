import React, {
  useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState
} from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { Button } from '../../ui';
import {
  IconCheck, IconCopyFilled, IconFilePencilFilled, IconXmark
} from '../../ui/icons';
import { useSessionReviewMetadataContext } from '../review/SessionReviewMetadataPanel';
import {
  SessionNoteComposer,
  SessionNotesStateGate,
  useReviewMentionUsers
} from './SessionNotesUI';
import { formatReplayTimestamp } from '../shared/behaviorLensNoteTimestamps';
import { buildShareMomentUrl } from './behaviorLensShareMomentUrl';
import { WorkspaceActionPopoverClose } from '../workspace/ScBehaviorLensWorkspace';
import { COPY_FEEDBACK_MS, copyToClipboard } from '../../lib/clipboard';
import { NOOP, RETURN_NULL } from '../../lib/propDefaults';

const POPOVER_MAX_HEIGHT = 900;
const POPOVER_EDGE_GAP = 12;
const DEFAULT_SHELL_TOP = 72;

const PopoverAnchor = styled.div`
  position: relative;
  display: inline-flex;

  /* The replay bar's style: borderless slate text, darker navy on hover, like
     the Back link. */
  > .bl-button {
    height: 32px;
    padding: 0 8px;
    border-color: transparent;
    border-radius: 4px;
    background: transparent;
    color: #343c6a;
    font-size: 14px;
    font-weight: 600;
  }

  > .bl-button:hover {
    border-color: transparent;
    background: transparent;
    color: #0a1551;
  }

  > .bl-button svg {
    width: 16px;
    height: 16px;
  }

  /* 8px between icon and label, instead of Mantine's 10px. */
  > .bl-button .mantine-Button-section {
    margin: 0;
    margin-inline-end: 8px;
  }
`;

// Moment composer and timestamped share link from Figma 1341:59785.
const PopoverSurface = styled.div`
  position: absolute;
  bottom: calc(100% + 12px);
  left: 50%;
  z-index: 30;
  box-sizing: border-box;
  width: min(420px, calc(100vw - 24px));
  height: auto;
  max-height: ${({ $maxHeight }) => `${$maxHeight}px`};
  display: flex;
  flex-direction: column;
  overflow: hidden;
  transform: translateX(-50%);
  border: 1px solid #e3e5f5;
  border-radius: 12px;
  background: #ffffff;
  box-shadow: 0 10px 12px rgba(13, 20, 51, 0.18);
`;

const PopoverComposerSection = styled.div`
  flex: 0 0 auto;
  box-sizing: border-box;
  padding: 20px 20px 16px;
  overflow: visible;

  > form {
    display: flex;
    flex-direction: column;
  }

  .bl-form-helper-text {
    margin-top: 8px;
    color: #6f76a7;
    font-size: 12px;
    line-height: normal;
  }

`;

const PopoverHeader = styled.header`
  position: relative;
  margin-bottom: 16px;
  padding-right: 28px;
`;

const PopoverHeading = styled.h2`
  margin: 0;
  color: #0a1551;
  font-size: 18px;
  font-weight: 700;
  line-height: normal;
`;

const PopoverStartLabel = styled.p`
  margin: 2px 0 0;
  color: #6f76a7;
  font-size: 14px;
  font-weight: 400;
  line-height: normal;
`;

const PopoverCloseButton = styled(WorkspaceActionPopoverClose)`
  position: absolute;
  top: 1px;
  right: 0;
`;

const PopoverShareSection = styled.section`
  flex: 0 0 auto;
  box-sizing: border-box;
  padding: 16px 20px 20px;
  border-top: 1px solid #e8e9ef;
`;

const PopoverShareTitle = styled.h3`
  margin: 0 0 10px;
  color: #0a1551;
  font-size: 14px;
  font-weight: 700;
  line-height: normal;
`;

// Like Page Insights' selector box: the whole box copies the link, and only its
// copy icon darkens on hover.
const PopoverShareCopyIcon = styled.span`
  display: inline-flex;
  flex: 0 0 auto;
  color: #6f76a7;
  transition: color 120ms ease;

  svg {
    width: 16px;
    height: 16px;
  }
`;

const PopoverShareField = styled.div`
  box-sizing: border-box;
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  min-width: 0;
  height: 32px;
  padding: 0 12px;
  /* The link field's own colours: white, grey border, muted 12px text. */
  border: 1px solid #d4d8e5;
  border-radius: 4px;
  background: #ffffff;
  color: #6c73a8;
  font-size: 12px;
  cursor: pointer;

  &:hover ${PopoverShareCopyIcon} {
    color: #0a1551;
  }

  &:focus-visible {
    outline: 2px solid #0075e3;
    outline-offset: 2px;
  }
`;

const PopoverShareLink = styled.span`
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const PopoverShareFailed = styled.p`
  margin: 8px 0 0;
  color: #6c73a8;
  font-size: 12px;
  line-height: 1.4;
`;


// Notes & Share is the replay-level entry point to the existing notes feature.
// Opening pauses the replay. Note saving and the generated share link both use
// the live replay clock, so either action targets the frame shown to the user.
const NoteSharePopover = ({
  disabled = false,
  getReplayCurrentTime = RETURN_NULL,
  onNoteSaved = NOOP,
  onOpenChange = NOOP,
  onOpenPopover = NOOP,
  openRequest = 0
}) => {
  const anchorRef = useRef(null);
  const onOpenChangeRef = useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;
  const openRequestRef = useRef(openRequest);
  const triggerRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  // The page holds the Up next countdown while this popover is open.
  useEffect(() => {
    onOpenChangeRef.current(open);
  }, [open]);
  useEffect(() => () => onOpenChangeRef.current(false), []);
  const [currentReplayTimeMs, setCurrentReplayTimeMs] = useState(0);
  const [popoverMaxHeight, setPopoverMaxHeight] = useState(POPOVER_MAX_HEIGHT);
  const { mentionUsers, mentionUsersLoading } = useReviewMentionUsers();
  const { controller } = useSessionReviewMetadataContext();
  const shareMomentUrl = useMemo(() => {
    if (typeof window === 'undefined' || !window.location?.href) {
      return '';
    }
    return buildShareMomentUrl(window.location.href, currentReplayTimeMs);
  }, [currentReplayTimeMs]);

  useEffect(() => {
    if (!copied) return undefined;
    const timeout = window.setTimeout(() => setCopied(false), COPY_FEEDBACK_MS);
    return () => window.clearTimeout(timeout);
  }, [copied]);

  const updatePopoverMaxHeight = useCallback(() => {
    const anchorTop = anchorRef.current?.getBoundingClientRect().top;
    if (!Number.isFinite(anchorTop) || anchorTop <= 0) {
      setPopoverMaxHeight(POPOVER_MAX_HEIGHT);
      return;
    }
    const chromeTop = document.querySelector(
      '[data-testid="session-replay-column"], [data-testid="behaviorlens-insights-stage-column"]'
    )?.getBoundingClientRect().top;
    const shellTop = document.querySelector('[data-behaviorlens-shell]')
      ?.getBoundingClientRect().top;
    const topBoundary = Number.isFinite(chromeTop)
      ? chromeTop
      : (Number.isFinite(shellTop) ? shellTop : DEFAULT_SHELL_TOP);
    const availableHeight = anchorTop
      - topBoundary
      - POPOVER_EDGE_GAP;
    setPopoverMaxHeight(Math.max(0, Math.min(POPOVER_MAX_HEIGHT, availableHeight)));
  }, []);

  useLayoutEffect(() => {
    if (!open) {
      return undefined;
    }
    updatePopoverMaxHeight();
    window.addEventListener('resize', updatePopoverMaxHeight);
    window.visualViewport?.addEventListener('resize', updatePopoverMaxHeight);
    return () => {
      window.removeEventListener('resize', updatePopoverMaxHeight);
      window.visualViewport?.removeEventListener('resize', updatePopoverMaxHeight);
    };
  }, [open, updatePopoverMaxHeight]);

  const copyShareMoment = useCallback(async () => {
    if (!shareMomentUrl) {
      return;
    }
    const done = await copyToClipboard(shareMomentUrl);
    setCopied(done);
    setCopyFailed(!done);
  }, [shareMomentUrl]);

  const closePopover = useCallback(({ restoreFocus = true } = {}) => {
    setOpen(false);
    if (restoreFocus) {
      triggerRef.current?.focus();
    }
  }, []);

  const openPopover = useCallback(startAtOverride => {
    if (typeof onOpenPopover === 'function') {
      onOpenPopover();
    }
    const currentTime = Number.isFinite(startAtOverride)
      ? startAtOverride
      : (typeof getReplayCurrentTime === 'function' ? getReplayCurrentTime() : null);
    setCopied(false);
    setCopyFailed(false);
    setCurrentReplayTimeMs(Number.isFinite(currentTime) ? Math.max(0, currentTime) : 0);
    setOpen(true);
  }, [getReplayCurrentTime, onOpenPopover]);

  useEffect(() => {
    if (openRequestRef.current === openRequest) {
      return;
    }
    openRequestRef.current = openRequest;
    if (!disabled) {
      openPopover();
    }
  }, [disabled, openPopover, openRequest]);

  useEffect(() => {
    if (!open) {
      return undefined;
    }
    const sampleCurrentTime = () => {
      const currentTime = Number(getReplayCurrentTime?.());
      if (Number.isFinite(currentTime)) {
        setCurrentReplayTimeMs(Math.max(0, currentTime));
      }
    };
    sampleCurrentTime();
    const interval = window.setInterval(sampleCurrentTime, 250);
    return () => window.clearInterval(interval);
  }, [getReplayCurrentTime, open]);

  const toggle = useCallback(() => {
    if (disabled) {
      return;
    }
    if (open) {
      closePopover();
    } else {
      openPopover();
    }
  }, [closePopover, disabled, open, openPopover]);

  useEffect(() => {
    if (!disabled || !open) {
      return;
    }
    closePopover({ restoreFocus: false });
  }, [closePopover, disabled, open]);

  useEffect(() => {
    if (!open) {
      return undefined;
    }
    const handleKeyDown = event => {
      if (event.key === 'Escape' && !controller.notePendingDelete) {
        closePopover();
      }
    };
    const handlePointerDown = event => {
      if (!anchorRef.current || anchorRef.current.contains(event.target)) {
        return;
      }
      // The delete confirmation is a portaled dialog outside this anchor.
      // Treating its clicks as "outside" used to close the popover and unmount
      // the dialog before the delete could run.
      if (controller.notePendingDelete) {
        return;
      }
      if (event.target?.closest?.('[role="dialog"], [data-headlessui-portal]')) {
        return;
      }
      closePopover({ restoreFocus: false });
    };
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handlePointerDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handlePointerDown);
    };
  }, [closePopover, controller.notePendingDelete, open]);

  return (
    <PopoverAnchor ref={anchorRef}>
      <Button
        ref={triggerRef}
        type="button"
        variant="outline"
        theme="dark"
        size="small"
        startIcon={IconFilePencilFilled}
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={disabled}
        className="duration-0"
        title={disabled ? 'Playback is paused on Scroll Maps' : undefined}
        onClick={disabled ? undefined : toggle}
        data-testid="behaviorlens-control-note"
      >
        Notes & Share
      </Button>
      {open && (
        <PopoverSurface
          $maxHeight={popoverMaxHeight}
          role="dialog"
          aria-label="Notes & Share"
          data-testid="behaviorlens-note-share-popover"
        >
          <PopoverComposerSection>
            <PopoverHeader>
              <PopoverHeading>Add a note</PopoverHeading>
              <PopoverStartLabel>
                {`Start at ${formatReplayTimestamp(currentReplayTimeMs)}`}
              </PopoverStartLabel>
              <PopoverCloseButton
                type="button"
                aria-label="Close Notes & Share"
                onClick={() => closePopover()}
              >
                <IconXmark aria-hidden="true" />
              </PopoverCloseButton>
            </PopoverHeader>
            <SessionNotesStateGate controller={controller}>
              <SessionNoteComposer
                controller={controller}
                getReplayCurrentTime={getReplayCurrentTime}
                mentionUsers={mentionUsers}
                mentionUsersLoading={mentionUsersLoading}
                onSaved={() => {
                  closePopover();
                  onNoteSaved();
                }}
                variant="popover"
              />
            </SessionNotesStateGate>
          </PopoverComposerSection>
          <PopoverShareSection data-testid="behaviorlens-share-footer">
            <PopoverShareTitle>Share this moment</PopoverShareTitle>
            <PopoverShareField
              role="button"
              tabIndex={0}
              aria-label={copied ? 'Share link copied' : 'Copy share link'}
              title={shareMomentUrl}
              onClick={copyShareMoment}
              onKeyDown={event => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  copyShareMoment();
                }
              }}
              data-testid="behaviorlens-share-field"
            >
              <PopoverShareLink>{shareMomentUrl}</PopoverShareLink>
              <PopoverShareCopyIcon data-testid="behaviorlens-share-copy">
                {copied ? <IconCheck aria-hidden="true" /> : <IconCopyFilled aria-hidden="true" />}
              </PopoverShareCopyIcon>
            </PopoverShareField>
            {copyFailed && (
              <PopoverShareFailed role="status">
                Your browser blocked copying. Select the link and copy it yourself.
              </PopoverShareFailed>
            )}
          </PopoverShareSection>
        </PopoverSurface>
      )}
    </PopoverAnchor>
  );
};

NoteSharePopover.propTypes = {
  disabled: PropTypes.bool,
  getReplayCurrentTime: PropTypes.func,
  onNoteSaved: PropTypes.func,
  onOpenChange: PropTypes.func,
  onOpenPopover: PropTypes.func,
  openRequest: PropTypes.number
};

export default NoteSharePopover;
