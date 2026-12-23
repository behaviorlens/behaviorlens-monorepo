import { Link } from 'react-router-dom';
import styled, { css } from 'styled-components';

export const EvaluationRailView = styled.div`
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
  min-height: 0;

  > section {
    flex: 0 1 auto;
    min-height: 0;
    padding: 18px 16px 14px;
  }
`;

export const EvaluationHeaderReason = styled.p`
  margin: 0;
  color: #0a1551;
  font-size: 13px;
  font-weight: 700;
  line-height: 16px;
`;

export const EvaluationDetailLink = styled(Link)`
  flex: 0 1 auto;
  min-width: 0;
  max-width: 72%;
  overflow: hidden;
  color: #4276ff;
  font-size: 12px;
  font-weight: 500;
  line-height: 15px;
  text-decoration: none;
  text-overflow: ellipsis;
  white-space: nowrap;

  &:hover {
    text-decoration: underline;
  }
`;

export const AttemptSwitcher = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  flex: 0 0 auto;
`;

export const AttemptSwitchButton = styled.button`
  padding: 4px 10px;
  border: 1px solid ${({ $active }) => ($active ? '#0075e3' : '#d9e8ff')};
  border-radius: 999px;
  color: ${({ $active }) => ($active ? '#0075e3' : '#343c6a')};
  background: ${({ $active }) => ($active ? '#e6f4ff' : '#ffffff')};
  font-family: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: border-color 120ms ease, background-color 120ms ease, color 120ms ease;

  &:hover {
    border-color: #0075e3;
  }
`;

// The rail is as tall as the window, so its content scrolls inside the card when long.
export const PanelBody = styled.div`
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 14px;
  min-height: 0;
  overflow-y: auto;
`;

export const PanelLoading = styled.div`
  display: flex;
  flex: 1 1 auto;
  align-items: center;
  justify-content: center;
`;

export const PanelText = styled.p`
  margin: 0;
  color: #5b6296;
  font-size: 13px;
  line-height: 1.5;
`;

// Section of an attempt's rules inside the white RailCard; subsequent sections
// are separated by a horizontal divider (matches the Task editor card).
export const EvidenceFrame = styled.div`
  display: flex;
  flex: 0 0 auto;
  flex-direction: column;
  gap: 6px;
  min-width: 0;

  & + & {
    padding-top: 14px;
    border-top: 1px solid #e8e9ef;
  }
`;

export const EvidenceHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 0 6px;

  h4 {
    margin: 0;
    color: #6f76a7;
    font-size: 14px;
    font-weight: 700;
    line-height: 1.2;
    text-transform: uppercase;
  }
`;

export const EvidenceCount = styled.span`
  padding: 2px 8px;
  border-radius: 999px;
  color: #343c6a;
  background: #e6eefc;
  font-size: 11px;
  font-weight: 600;
  line-height: 1.4;
  white-space: nowrap;
`;

export const EvidenceList = styled.ul`
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
`;

const ICON_BADGES = {
  good: { background: '#e2f5df', color: '#1f6b1f' },
  bad: { background: '#fde8e8', color: '#b42318' },
  neutral: { background: '#e6eefc', color: '#6f76a7' }
};

export const EvidenceLine = styled.div`
  position: relative;
  display: flex;
  align-items: center;
  gap: 8px;
  box-sizing: border-box;
  width: 100%;
  min-height: 36px;
  margin: 0;
  padding: 6px 8px;
  border-radius: 6px;
  color: ${({ $tone }) => ($tone === 'neutral' ? '#6f76a7' : '#0a1551')};
  background: ${({ $active }) => ($active ? '#e2eeff' : 'transparent')};
  font-family: inherit;
  font-size: 12px;
  font-weight: ${({ $tone }) => ($tone === 'neutral' ? 400 : 500)};
  line-height: 1.25;
  text-align: left;
  transition: background-color 120ms ease;

  ${({ $active, $clickable }) => $clickable && css`
    cursor: pointer;

    &:hover {
      background: ${$active ? '#d9e8ff' : '#e9f2ff'};
    }
  `}
`;

export const EvidenceIcon = styled.span`
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  color: ${({ $tone }) => (ICON_BADGES[$tone] || ICON_BADGES.neutral).color};
  background: ${({ $tone }) => (ICON_BADGES[$tone] || ICON_BADGES.neutral).background};

  svg {
    width: 11px;
    height: 11px;
  }
`;

export const EvidenceText = styled.span`
  flex: 1 1 auto;
  min-width: 0;
  overflow-wrap: anywhere;
`;

// Matches Activity Log's RailLogTime; ::after makes the entire row clickable to seek.
export const EvidenceSeek = styled.button`
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: 4px;
  color: #6f76a7;
  background: transparent;
  font-family: inherit;
  font-size: 12px;
  font-weight: 500;
  line-height: 1.25;
  font-variant-numeric: tabular-nums;
  cursor: pointer;

  &::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: 6px;
  }

  /* A time with nowhere to jump, as in Test rules: plain text. */
  ${({ $static }) => $static && css`
    cursor: default;

    &::after {
      content: none;
    }
  `}

  &:focus-visible {
    outline: 2px solid #0075e3;
    outline-offset: 2px;
  }
`;
