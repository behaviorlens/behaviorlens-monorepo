import styled, { css } from 'styled-components';
import { Dropdown } from '../../ui';

export const ControlBar = styled.div`
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 16px;
  min-height: 56px;
  padding: 0 20px;
  background: transparent;

  @media (max-width: 720px) {
    gap: 10px;
    padding: 0 10px;
  }
`;

export const ControlGroup = styled.div`
  display: flex;
  align-items: center;
  gap: 16px;
`;

// The thin line between the bar's controls; the controls themselves have no
// outline.
export const ControlDivider = styled.span`
  flex: 0 0 auto;
  width: 1px;
  height: 24px;
  background: #e0e2ea;
`;

// Play, clock, Notes & Share, speed, and Skip inactivity. Fullscreen stays
// outside so it never inherits the locked fade. Magnet Button uses
// `duration-300`; this group snaps opacity so Scroll Maps does not wait on
// that fade or on the stage swap.
export const ControlLockedGroup = styled.div`
  display: flex;
  align-items: center;
  gap: 16px;
  flex: 1 1 auto;
  min-width: 0;
  opacity: ${({ $locked }) => ($locked ? 0.45 : 1)};
  cursor: ${({ $locked }) => ($locked ? 'not-allowed' : 'default')};
  transition: none;

  .bl-button,
  button,
  [data-testid='behaviorlens-control-speed'] {
    transition: none;
    transition-duration: 0ms;
  }

  ${({ $locked }) => $locked && css`
    && button:disabled,
    && .bl-button,
    && [aria-disabled='true'] {
      opacity: 1;
      cursor: not-allowed;
    }
  `}
`;

export const ControlSpacer = styled.div`
  flex: 1 1 auto;
`;

// Figma triangle-circle-filled (`440:20235`): 40px navy disc, 16px white glyph.
// Play and pause share the same disc and glyph size.
export const ControlPlayButton = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  min-width: 40px;
  max-width: 40px;
  height: 40px;
  min-height: 40px;
  max-height: 40px;
  flex: 0 0 auto;
  box-sizing: border-box;
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: #343c6a;
  color: #ffffff;
  cursor: pointer;
  line-height: 0;

  svg,
  svg.behaviorlens-transport-glyph {
    width: 16px;
    height: 16px;
    flex: 0 0 auto;
    fill: currentColor;
  }

  &:hover:not(:disabled) {
    background: #0a1551;
    color: #ffffff;
  }

  &:disabled {
    cursor: not-allowed;
    opacity: 0.45;
    transition: none;
  }

  &:focus-visible {
    outline: 2px solid #343c6a;
    outline-offset: 2px;
  }
`;

export const ControlReplayGlyph = styled.span`
  position: relative;
  display: inline-block;
  width: 18px;
  height: 18px;
  flex: 0 0 18px;
  color: currentColor;

  && > svg {
    position: absolute;
  }

  /* The rotate arrow is an outline icon: filling it turns it into a blob. */
  && > svg:first-child {
    inset: 0;
    width: 18px;
    height: 18px;
    fill: none;
    stroke-width: 2.5;
  }

  && > svg:last-child {
    top: 6px;
    left: 7px;
    width: 6px;
    height: 6px;
    fill: currentColor;
  }
`;

export const ControlIconButton = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: #343c6a;
  cursor: pointer;

  svg {
    width: 24px;
    height: 24px;
  }

  &:hover {
    color: #0a1551;
  }

  &:focus-visible {
    outline: 2px solid #2e6fdb;
    outline-offset: 2px;
  }
`;

export const ControlTime = styled.span`
  color: #343c6a;
  font-size: 14px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
`;

// styled(Dropdown) lands on Magnet's trigger only — never wrap Dropdown in a
// sized box or the open menu inherits the trigger height.
// Borderless like the bar's other controls, in Notes & Share's slate text that
// turns darker navy on hover, like the Back link. Opening it leaves no blue
// border or ring; only keyboard focus shows a ring. Only as wide as the speed, with 4px between it
// and the arrow. Its list starts at the button's left edge and is at least
// 96px wide, so the selected speed's check mark fits beside "1.75x".
export const ControlSpeedSelect = styled(Dropdown).attrs({
  size: 'small',
  style: { minWidth: 96 },
  useAsSelect: false
})`
  && {
    justify-content: flex-start;
    gap: 4px;
    width: max-content;
    min-width: 0;
    white-space: nowrap;
  }

  /* No border in any state: the shared dropdown's hover, focus and open
     borders are more specific than any selector here can be. */
  &&& {
    border-color: transparent !important;
  }

  &&&[aria-expanded='true'] {
    outline-color: transparent;
  }

  &&&:focus-visible {
    outline-color: #0075e3;
    outline-offset: 2px;
  }

  &&& {
    background: transparent;
    color: #343c6a;
    font-size: 14px;
    font-weight: 600;
  }

  &&:hover:not(:disabled):not([aria-disabled='true']) {
    color: #0a1551;
    background: transparent;
  }

  /* 14px, the same as the text, rather than the usual 16px arrow. */
  && .bl-dropdown-arrow svg {
    width: 14px;
    height: 14px;
  }

  && > span:first-of-type {
    flex: 0 0 auto;
    width: max-content;
    min-width: max-content;
    max-width: none;
    overflow: visible;
    text-overflow: clip;
  }

  &&:disabled,
  &&[aria-disabled='true'] {
    opacity: 0.45;
    cursor: not-allowed;
    transition: none;
  }
`;

// Toggle for "Skip inactivity" / "Skipping inactivity": borderless like the
// bar's other controls either way; when on, a check mark comes before the text.
// Slate, darker navy on hover, like the Back link.
export const ControlSkipToggle = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  box-sizing: border-box;
  height: 32px;
  margin: 0;
  padding: 0 10px;
  border: 1px solid transparent;
  border-radius: 4px;
  background: transparent;
  color: #343c6a;
  cursor: pointer;
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  white-space: nowrap;

  svg {
    width: 14px;
    height: 14px;
    flex: 0 0 auto;
  }

  &:hover:not(:disabled) {
    color: #0a1551;
  }

  /* Only a keyboard focus ring; a click leaves no highlight. */
  &:focus-visible {
    outline: 2px solid #0075e3;
    outline-offset: 2px;
  }
`;

// ---------------------------------------------------------------------------
// Right rail
// ---------------------------------------------------------------------------
