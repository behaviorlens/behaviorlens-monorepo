import { css } from 'styled-components';
import { SHELL_COMPACT_MAX_WIDTH } from './useCompactShellNav';

const COMPACT_MEDIA = `@media (max-width: ${SHELL_COMPACT_MAX_WIDTH}px)`;

// Desktop sidebar: full height, 243px open, an icon rail when collapsed.
// Open rows are tabs out of the sidebar's left edge with the icon 25px in;
// rail rows are 44px circles 12px in with the icon 13px inside them. Both put
// the 18px icon at x = 25, and the margin and padding animate together, so the
// icons never move. The logo's 28px mark sits at x = 20 on the same centre.
export const SIDEBAR_WIDTH = 243;
export const SIDEBAR_RAIL_WIDTH = 68;
export const SIDEBAR_TRANSITION = '200ms ease';

// A sidebar entry: the nav links and the Saved Filters entry share it.
export const sidebarRow = css`
  display: flex;
  align-items: center;
  gap: 14px;
  box-sizing: border-box;
  width: calc(100% - 12px);
  height: 44px;
  margin: 0;
  padding: 0 16px 0 25px;
  border: 0;
  border-radius: 0 22px 22px 0;
  color: #343c6a;
  font-family: inherit;
  font-size: 14px;
  font-weight: 600;
  line-height: normal;
  text-align: left;
  text-decoration: none;
  white-space: nowrap;
  background: transparent;
  overflow: hidden;
  cursor: pointer;
  transition:
    width ${SIDEBAR_TRANSITION},
    margin ${SIDEBAR_TRANSITION},
    padding ${SIDEBAR_TRANSITION},
    border-radius ${SIDEBAR_TRANSITION},
    background-color 120ms ease,
    color 120ms ease,
    box-shadow 120ms ease;

  svg {
    flex: 0 0 auto;
    width: 18px;
    height: 18px;
    color: #4f568a;
    transition: color 120ms ease;
  }

  > span {
    overflow: hidden;
    text-overflow: ellipsis;
    transition: opacity 150ms ease;
  }

  &:hover {
    color: #0075e3;
    background: #e6f4ff;

    svg {
      color: currentColor;
    }
  }

  /* Inset: the sidebar clips anything drawn past its left edge. */
  &:focus-visible {
    outline: 2px solid #0075e3;
    outline-offset: -2px;
  }

  /* Stacked above the page the sidebar is a card again, so rows are too. */
  ${COMPACT_MEDIA} {
    width: 100%;
    height: 40px;
    padding: 0 8px;
    border-radius: 8px;
  }
`;

export const sidebarRowActive = css`
  color: #ffffff;
  font-weight: 700;
  background: #0075e3;
  box-shadow: 0 4px 12px rgba(0, 117, 227, 0.28);

  svg {
    color: currentColor;
  }

  &:hover {
    color: #ffffff;
    background: #0075e3;
  }
`;

// On the rail a row is a circle with only its icon; the label fades out.
export const sidebarRailRow = css`
  width: 44px;
  margin-left: 12px;
  padding: 0 13px;
  border-radius: 22px;

  > span {
    opacity: 0;
    pointer-events: none;
  }
`;
