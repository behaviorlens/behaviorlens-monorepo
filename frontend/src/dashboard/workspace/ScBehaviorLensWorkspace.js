import styled from 'styled-components';
import {
  Button, UnstyledButton
} from '../../ui';

// Styled primitives for the Session Replay workspace layout (reference:
// Figma berkay gönder 291:7276). Visual parity targets: a 78px control bar
// with Back, mode tabs, and session actions; a stage column; a
// fixed-width right rail; and a bottom replay control bar pinned to the
// stage column.

export const WORKSPACE_RAIL_WIDTH = 556;

export const WorkspaceLayout = styled.div`
  display: flex;
  flex-direction: column;
  height: calc(100vh - 56px);
  background: #f8fafb;

  @media (max-width: 1180px) {
    height: auto;
    min-height: calc(100vh - 56px);
  }
`;

export const WorkspaceShell = styled.div`
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-height: 0;
`;

// ---------------------------------------------------------------------------
// Workspace mode tabs (Session Replay | Page Insights)
// ---------------------------------------------------------------------------

export const WorkspaceTopRow = styled.div`
  position: relative;
  z-index: 5;
  display: flex;
  align-items: stretch;
  flex: 0 0 auto;
  min-height: 78px;
  padding: ${({ $overlay }) => ($overlay ? '0 20px' : '0 20px 0 10px')};
  background: #ffffff;
  border-bottom: 1px solid #e8e9ef;

  @media (max-width: 720px) {
    min-height: 50px;
    padding: 0 10px;
  }
`;

// Figma 291:7327 — chevron + visible "Back", no button chrome.
export const WorkspaceBackLink = styled.a`
  display: inline-flex;
  align-items: center;
  color: #343c6a;
  font-family: inherit;
  font-size: 16px;
  font-weight: 700;
  text-decoration: none;
  white-space: nowrap;

  svg {
    width: 24px;
    height: 24px;
    flex: 0 0 auto;
  }

  &:hover {
    color: #0a1551;
  }

  &:focus-visible {
    outline: 2px solid #0075e3;
    outline-offset: 2px;
    border-radius: 4px;
  }
`;

export const WorkspaceTopLeft = styled.div`
  display: flex;
  align-items: center;
  gap: 14px;
  min-width: 0;
  flex: 1 1 0;
  pointer-events: none;

  & > * {
    pointer-events: auto;
  }
`;

export const WorkspaceOverlayClose = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  align-self: center;
  width: 32px;
  height: 32px;
  padding: 0;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: #5b6577;
  cursor: pointer;

  svg {
    width: 15px;
    height: 15px;
  }

  &:hover {
    background: #f1f4f9;
    color: #172033;
  }

  &:focus-visible {
    outline: 2px solid #2e6fdb;
    outline-offset: 2px;
  }
`;

export const WorkspaceTopRight = styled.div`
  position: relative;
  z-index: 4;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex: 1 1 0;
  min-width: 0;
  pointer-events: none;

  & > * {
    pointer-events: auto;
  }
`;

export const WorkspaceActionCluster = styled.div`
  position: relative;
  display: flex;
  align-items: center;
  gap: 6px;

`;

// Holds the review trigger (Add Reviewer or the review pill) and its popover, so the
// popover lines up with whichever trigger is showing rather than the whole row.
export const WorkspaceReviewAnchor = styled.div`
  position: relative;
  display: inline-flex;

  /* Add Reviewer: 8px from each edge (7px plus the 1px border) and 8px
     between icon and label, instead of Mantine's 12px padding and 10px. */
  > .bl-button {
    padding: 0 7px;
  }

  > .bl-button .mantine-Button-section {
    margin: 0;
    margin-inline-end: 8px;
  }
`;

export const WorkspaceActionButtonSkeleton = styled.span`
  display: inline-block;
  width: 132px;
  height: 32px;
  border-radius: 8px;
  background: #e8edf5;
`;

export const WorkspaceReviewPill = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 32px;
  padding: 0 10px;
  /* White like the bookmark and arrow buttons beside it; only the dot or check
     carries the status colour, the same amber and green as the session list. */
  border: 1px solid #d9e8ff;
  border-radius: 8px;
  background: #ffffff;
  color: #0a1551;
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  /* As tall as the avatar, so every label centres on the dot, icons and avatar. */
  line-height: 18px;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease;

  &:hover {
    background: #f3f8ff;
  }

  &:focus-visible {
    outline: 2px solid #0075e3;
    outline-offset: 1px;
  }

  svg {
    width: 14px;
    height: 14px;
    flex: 0 0 auto;
    pointer-events: none;
  }
`;

export const WorkspaceReviewPillDot = styled.span`
  /* 1px low, so it looks centred on a mostly lowercase label. */
  position: relative;
  top: 1px;
  width: 8px;
  height: 8px;
  border-radius: 999px;
  background: #f59e0b;
  flex: 0 0 auto;
`;

// The dot or check and the status word, as a badge shaped like the session list's
// "Sorted by Most Recent" value, in the session list's amber or green.
export const WorkspaceReviewPillStatus = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 22px;
  padding: 0 8px;
  border-radius: 11px;
  background: ${({ $resolved }) => ($resolved ? '#f1f9e6' : '#fef6e7')};
  color: ${({ $resolved }) => ($resolved ? '#64b200' : '#f59e0b')};
  font-weight: 700;

  svg {
    color: inherit;
  }
`;

export const WorkspaceReviewPillSep = styled.span`
  opacity: 0.4;
`;

export const WorkspaceReviewPillAssignee = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  /* The same text colour as the session list's Filters button. */
  color: #343c6a;
  font-weight: 500;
`;

export const WorkspaceReviewPillAvatar = styled.span`
  /* 1px low, like the dot, so it looks centred on the name. */
  position: relative;
  top: 1px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border-radius: 999px;
  background: #e6f4ff;
  color: #0062c0;
  font-size: 9px;
  font-weight: 700;
  line-height: 1;
  flex: 0 0 auto;
  overflow: hidden;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
`;

export const WorkspaceReviewPillName = styled.span`
  max-width: 112px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

export const WorkspaceReviewPillChevron = styled.span`
  display: inline-flex;
  align-items: center;
  /* The same caret colour as the session list's Filters button. */
  color: #6f76a7;
`;

export const WorkspaceIconButton = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  margin: 0;
  padding: 0;
  border: 1px solid #d9e8ff;
  border-radius: 8px;
  background: ${({ $muted }) => ($muted ? '#f9fafc' : '#ffffff')};
  color: #0075e3;
  cursor: pointer;

  svg {
    width: ${({ $chevron }) => ($chevron ? '24px' : '16px')};
    height: ${({ $chevron }) => ($chevron ? '24px' : '16px')};
    pointer-events: none;
  }

  &:hover:not(:disabled) {
    background: #f3f8ff;
    color: #0066c3;
  }

  &:disabled {
    color: #c7c9dc;
    cursor: default;
  }

  &:focus-visible {
    outline: 2px solid #0075e3;
    outline-offset: 1px;
  }
`;

export const WorkspaceActionPopover = styled.div`
  position: absolute;
  z-index: 40;
  top: calc(100% + 8px);
  right: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
  width: min(260px, calc(100vw - 32px));
  /* Tall enough for the reviewer menu, which ends at the card's bottom, to show
     about two to three people. */
  min-height: ${({ $hasStatus }) => ($hasStatus ? 'min(324px, 70vh)' : 'min(264px, 70vh)')};
  max-height: min(70vh, 520px);
  overflow: auto;
  border-radius: 12px;
  padding: 16px;
  background: #ffffff;
  box-shadow: 0 12px 32px rgba(13, 20, 51, 0.2);
`;

export const WorkspaceActionPopoverHeader = styled.div`
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  width: 100%;
  min-width: 0;
`;

export const WorkspaceActionPopoverBody = styled.div`
  width: 100%;
  min-width: 0;
`;

export const WorkspaceActionPopoverTitle = styled.h2`
  margin: 0;
  color: #0a1551;
  font-size: 18px;
  font-weight: 700;
  line-height: normal;
`;

export const WorkspaceActionPopoverClose = styled(UnstyledButton)`
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  color: #6f76a7;
  cursor: pointer;

  svg {
    width: 16px;
    height: 16px;
  }

  &:hover {
    color: #0a1551;
  }

  &:focus-visible {
    border-radius: 4px;
    outline: 2px solid #0075e3;
    outline-offset: 2px;
  }
`;

export const WorkspacePosition = styled.span`
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
`;

export const WorkspaceModeTabList = styled.div`
  position: absolute;
  z-index: 3;
  left: 50%;
  top: 0;
  bottom: 0;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 22px;

  @media (max-width: 980px) {
    position: static;
    transform: none;
    gap: 24px;
  }

  @media (max-width: 560px) {
    gap: 12px;
  }
`;

// Figma 291:7321 — label with a 2px underline 11px beneath it, not a
// full-height tab with a bottom-edge rule.
export const WorkspaceModeTab = styled.button`
  display: inline-flex;
  flex-direction: column;
  align-items: stretch;
  gap: 11px;
  margin: 0;
  padding: 0;
  border: none;
  background: transparent;
  font-family: inherit;
  font-size: 16px;
  font-weight: 700;
  color: ${({ $active }) => ($active ? '#0075e3' : '#343c6a')};
  cursor: ${({ disabled }) => (disabled ? 'default' : 'pointer')};
  white-space: nowrap;

  &::after {
    content: '';
    height: 2px;
    border-radius: 2px;
    background: ${({ $active }) => ($active ? '#0075e3' : 'transparent')};
  }

  &:hover {
    color: ${({ $active, disabled }) => {
    if (disabled) return '#9ca3af';
    return $active ? '#0066c3' : '#0a1551';
  }};
  }

  &:hover::after {
    background: ${({ $active }) => ($active ? '#0066c3' : 'transparent')};
  }

  &:disabled {
    color: #9ca3af;
  }

  &:focus-visible {
    outline: 2px solid #2e6fdb;
    outline-offset: -2px;
  }

  @media (max-width: 560px) {
    font-size: 13px;
  }
`;

// ---------------------------------------------------------------------------
// Workspace body: stage column + right rail
// ---------------------------------------------------------------------------

export const WorkspaceBody = styled.div`
  --behaviorlens-workspace-rail-width: ${WORKSPACE_RAIL_WIDTH}px;

  position: relative;
  flex: 1 1 auto;
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr) var(--behaviorlens-workspace-rail-width);
  overflow: hidden;

  &:fullscreen,
  &:-webkit-full-screen {
    position: fixed;
    inset: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr);
    width: 100%;
    height: 100%;
    margin: 0;
    overflow: hidden;
    background: #f8fafb;
  }

  &:fullscreen > [role='separator'],
  &:fullscreen > [data-testid='session-insights-column'],
  &:fullscreen > [data-testid='behaviorlens-insights-rail'],
  &:-webkit-full-screen > [role='separator'],
  &:-webkit-full-screen > [data-testid='session-insights-column'],
  &:-webkit-full-screen > [data-testid='behaviorlens-insights-rail'] {
    display: none;
  }

  &:fullscreen > [data-testid='session-replay-column'],
  &:fullscreen > [data-testid='behaviorlens-insights-stage-column'],
  &:-webkit-full-screen > [data-testid='session-replay-column'],
  &:-webkit-full-screen > [data-testid='behaviorlens-insights-stage-column'] {
    min-height: 0;
    height: 100%;
    overflow: hidden;
  }

  &:fullscreen .behaviorlens-workspace-stage,
  &:-webkit-full-screen .behaviorlens-workspace-stage {
    min-height: 160px;
  }

  @media (max-width: 1180px) {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto auto;
    overflow-y: auto;

    &:fullscreen,
    &:-webkit-full-screen {
      grid-template-rows: minmax(0, 1fr);
      overflow: hidden;
    }
  }
`;

export const StageColumn = styled.div`
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  background: transparent;

  /* Stacked layout: a definite height, not just a minimum. The player sizes
     itself from this column's height, so a column that grew with the player
     fed back into the next fit and the stage grew without limit. */
  @media (max-width: 1180px) {
    height: min(70vh, 640px);
  }
`;

// The replay stage keeps a generous floor; rrweb's ResizeObserver refits the
// player to whatever height remains (aspect ratio preserved, never cropped).
// Like Page Insights, it runs edge to edge on a flat pale blue, with no card.
export const StageArea = styled.div`
  position: relative;
  min-width: 0;
  min-height: 300px;
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: #f5f9ff;

  @media (max-height: 760px) {
    min-height: 220px;
  }
`;

export const ReplayUpNextOverlay = styled.div`
  position: absolute;
  inset: 0;
  z-index: 30;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(10, 21, 81, 0.58);
  backdrop-filter: blur(2px);
`;

export const ReplayUpNextCard = styled.div`
  width: min(420px, 100%);
  padding: 24px;
  border: 1px solid #e0e2ea;
  border-radius: 12px;
  background: #ffffff;
  box-shadow: 0 12px 32px rgba(13, 20, 51, 0.24);
`;

export const ReplayUpNextKicker = styled.p`
  margin: 0 0 8px;
  color: #0075e3;
  font-size: 13px;
  font-weight: 600;
  line-height: 20px;
`;

export const ReplayUpNextTitle = styled.h2`
  display: -webkit-box;
  margin: 0;
  overflow: hidden;
  color: #0a1551;
  font-size: 18px;
  font-weight: 700;
  line-height: 24px;
  overflow-wrap: anywhere;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
`;

/* Only the visitor name truncates; duration and activity count stay whole. */
export const ReplayUpNextMeta = styled.p`
  display: flex;
  min-width: 0;
  margin: 8px 0 0;
  color: #6f76a7;
  font-size: 13px;
  font-weight: 500;
  line-height: 20px;
  white-space: nowrap;
`;

export const ReplayUpNextIdentity = styled.span`
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
`;

export const ReplayUpNextStats = styled.span`
  flex: 0 0 auto;
`;

export const ReplayUpNextActions = styled.div`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  margin-top: 20px;
`;

export const ReplayUpNextButton = styled(Button)`
  && {
    width: 100%;
    min-width: 0;
  }

  && svg {
    width: 14px;
    height: 14px;
  }
`;

export const ReplayTransportDock = styled.div`
  position: relative;
  /* Above Page Insights click/scroll overlays (z-index 5–9). Those overlays
    used to escape the stage stacking context and paint over Notes & Share. */
  z-index: 20;
  flex: 0 0 auto;
  background: transparent;
  isolation: isolate;
`;

// ---------------------------------------------------------------------------
// Rail previews
// ---------------------------------------------------------------------------

export const RailPreviewHeader = styled.div`
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  margin: 14px 0 4px;
`;

export const RailPreviewTitle = styled.h4`
  margin: 0;
  color: #6b7280;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.03em;
  text-transform: uppercase;
`;

export const RailPreviewLink = styled.button`
  margin: 0;
  border: 0;
  padding: 0;
  background: transparent;
  color: #1463ff;
  cursor: pointer;
  font: inherit;
  font-size: 12px;
  font-weight: 700;

  &:hover {
    text-decoration: underline;
  }

  &:focus-visible {
    outline: 2px solid #2e6fdb;
    outline-offset: 2px;
    border-radius: 4px;
  }
`;

export const RailPreviewEmpty = styled.div`
  padding: 8px 0 2px;
  color: #9ca3af;
  font-size: 12px;
`;

// ---------------------------------------------------------------------------
// Page-level loading / error / empty states
// ---------------------------------------------------------------------------

export const PageStateWrap = styled.div`
  display: grid;
  place-items: center;
  min-height: calc(100vh - 160px);
  padding: 24px;
`;

export const PageStatePanel = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  max-width: 420px;
  text-align: center;
`;

export const PageStateTitle = styled.div`
  color: #1f2937;
  font-size: 16px;
  font-weight: 700;
`;

export const PageStateBody = styled.div`
  color: #6b7280;
  font-size: 14px;
  line-height: 1.5;
`;

// ---------------------------------------------------------------------------
// Replay control bar (bottom of stage column)
// ---------------------------------------------------------------------------

export * from './ScBehaviorLensWorkspaceControls';
export * from './ScBehaviorLensWorkspaceRail';
