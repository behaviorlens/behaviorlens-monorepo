import styled, { css } from 'styled-components';
import { ModalActions, ModalBody } from '../../ui';
import { SHELL_COMPACT_MAX_WIDTH } from '../useCompactShellNav';
import {
  SIDEBAR_WIDTH, sidebarRailRow, sidebarRow, sidebarRowActive
} from '../shellSidebarRail';

const focusRing = css`
  outline: 2px solid #4276ff;
  outline-offset: 2px;
`;

export const SavedFiltersNav = styled.div`
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-height: 0;
  border-radius: 8px;
  background: transparent;

  @media (max-width: ${SHELL_COMPACT_MAX_WIDTH}px) {
    flex: 0 0 auto;
  }
`;

export const SavedFiltersToggle = styled.button`
  flex: 0 0 auto;
  ${sidebarRow}
  ${({ $collapsed }) => $collapsed && sidebarRailRow}
  ${({ $selected }) => $selected && sidebarRowActive}
`;

// Always as wide as the open sidebar, which clips it: while the sidebar slides open the
// text is uncovered rather than wrapped onto extra lines.
export const SavedFiltersBody = styled.div`
  display: flex;
  width: ${SIDEBAR_WIDTH}px;

  &[hidden] {
    display: none;
  }

  flex: 1 1 auto;
  flex-direction: column;
  min-height: 0;

  @media (max-width: ${SHELL_COMPACT_MAX_WIDTH}px) {
    width: auto;
    flex: 0 0 auto;
  }
`;

export const SavedFiltersListWrap = styled.div`
  position: relative;
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-height: 0;

  @media (max-width: ${SHELL_COMPACT_MAX_WIDTH}px) {
    flex: 0 0 auto;
  }
`;

export const SavedFiltersListFade = styled.div`
  position: absolute;
  z-index: 3;
  right: 16px;
  left: 0;
  ${({ $edge }) => ($edge === 'top' ? 'top: 0;' : 'bottom: 0;')}
  height: 14px;
  opacity: ${({ $opacity }) => $opacity};
  pointer-events: none;
  background: rgba(255, 255, 255, 0.55);
  backdrop-filter: blur(2px);
  mask-image: ${({ $edge }) => ($edge === 'top'
    ? 'linear-gradient(to bottom, #000 30%, transparent)'
    : 'linear-gradient(to bottom, transparent, #000 70%)')};
  -webkit-backdrop-filter: blur(2px);
  -webkit-mask-image: ${({ $edge }) => ($edge === 'top'
    ? 'linear-gradient(to bottom, #000 30%, transparent)'
    : 'linear-gradient(to bottom, transparent, #000 70%)')};
  transition: none;
`;

export const SavedFiltersList = styled.ul`
  margin: 0;
  padding: 4px 0 0;
  list-style: none;
  flex: 1 1 auto;
  min-height: 0;
  overflow-x: hidden;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;

  /* Stacked, every filter shows and the whole menu scrolls when it has to. */
  @media (max-width: ${SHELL_COMPACT_MAX_WIDTH}px) {
    flex: 0 0 auto;
    overflow: visible;
  }
`;

// Pills indented under the Saved Filters tab; a selected one is pale blue so
// the tab above stays the strong mark.
export const SavedFiltersItem = styled.li`
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 28px;
  margin: 0 12px 3px 40px;
  padding: 0 8px;
  border-radius: 14px;
  background: ${({ $selected }) => ($selected ? '#e6f4ff' : 'transparent')};

  &:hover,
  &:has(:focus-visible) {
    background: ${({ $selected }) => ($selected ? '#e6f4ff' : '#f2f5fb')};
  }

  @media (max-width: ${SHELL_COMPACT_MAX_WIDTH}px) {
    /* The bullet as far under the label as on the sidebar; its rows start 17px further left. */
    margin: 0 0 3px 23px;
  }
`;

export const SavedFiltersItemButton = styled.button`
  display: flex;
  align-items: center;
  gap: 7px;
  flex: 1 1 auto;
  min-width: 0;
  padding: 6px 0 6px 4px;
  border: 0;
  color: ${({ $selected }) => ($selected ? '#0062c0' : '#4f568a')};
  font-family: inherit;
  font-size: 12px;
  font-weight: ${({ $selected }) => ($selected ? 700 : 500)};
  text-align: left;
  background: transparent;
  cursor: pointer;

  &:hover {
    color: ${({ $selected }) => ($selected ? '#0062c0' : '#0a1551')};
  }

  &:focus-visible {
    ${focusRing}
  }

  &::before {
    content: '';
    flex: 0 0 auto;
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: currentColor;
  }

  > span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
`;

export const SavedFiltersItemAction = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  width: 22px;
  height: 22px;
  padding: 0;
  border: 0;
  border-radius: 4px;
  color: #8a91b8;
  background: transparent;
  cursor: pointer;
  opacity: 0;
  pointer-events: none;
  transition: opacity 120ms ease, color 120ms ease;

  svg {
    width: 13px;
    height: 13px;
    color: currentColor;
  }

  &:hover:not(:disabled) {
    color: #0a1551;
  }

  &:disabled {
    cursor: default;
  }

  &:focus-visible {
    opacity: 1;
    pointer-events: auto;
    ${focusRing}
  }

  ${SavedFiltersItem}:hover &,
  ${SavedFiltersItem}:has(:focus-visible) & {
    opacity: 1;
    pointer-events: auto;
  }
`;

export const SavedFilterModalActions = styled(ModalActions)`
  && {
    flex-direction: row;
    justify-content: center;
  }

  && > * {
    width: auto;
  }
`;

// The title's text to the field's label looks as far apart as the field to the buttons:
// the title's tall line already adds about 10px below its letters.
export const SavedFilterModalBody = styled(ModalBody)`
  && {
    padding-top: 18px;
    padding-bottom: 28px;
  }

  form,
  .bl-form-control,
  .bl-input-container {
    width: 100%;
  }

  .bl-input {
    min-width: 0;
    width: 100%;
  }
`;

export const SavedFiltersMessage = styled.div`
  padding: ${({ $inset }) => ($inset ? '4px 12px 4px 52px' : '0')};

  @media (max-width: ${SHELL_COMPACT_MAX_WIDTH}px) {
    padding-left: ${({ $inset }) => ($inset ? '35px' : '0')};
  }
  font-size: 12px;
  line-height: 1.4;
  color: ${({ $error }) => ($error ? '#dc2626' : '#6f76a7')};
`;

export const SavedFiltersStatus = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  padding: 4px 12px 4px 52px;

  @media (max-width: ${SHELL_COMPACT_MAX_WIDTH}px) {
    padding-left: 35px;
  }
`;
