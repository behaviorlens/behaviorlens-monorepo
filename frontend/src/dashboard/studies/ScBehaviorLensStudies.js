import styled from 'styled-components';
import { Tag } from '../../ui';

const STATUS_COLORS = {
  draft: ['#4f568a', '#e3e5f5'],
  open: ['#1f6b1f', '#e2f5df'],
  closed: ['#4f568a', '#f3f3fe']
};

export const StatusTag = styled(Tag)`
  justify-content: center;
  min-width: 60px;
  color: ${({ $status }) => STATUS_COLORS[$status]?.[0]};
  background: ${({ $status }) => STATUS_COLORS[$status]?.[1]};
  font-weight: 600;
`;

export const TaskOrder = styled.ol`
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
`;

export const TaskOrderRow = styled.li`
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  padding: 8px 8px 8px 12px;
  border: 1px solid #dadef3;
  border-radius: 8px;
  color: #0a1551;
  font-size: 14px;

  > span {
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
`;

export const OrderButton = styled.button`
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: 6px;
  color: #4f568a;
  background: transparent;
  cursor: pointer;

  svg {
    width: 16px;
    height: 16px;
  }

  &:hover:not(:disabled) {
    color: #0062c0;
    background: #e6f4ff;
  }

  &:disabled {
    opacity: 0.35;
    cursor: default;
  }

  &:focus-visible {
    outline: 2px solid #0075e3;
  }
`;

// A wide table scrolls inside its card instead of widening the page.
export const TableScroll = styled.div`
  overflow-x: auto;
`;

export const ResultsTable = styled.table`
  width: 100%;
  border-collapse: collapse;
  color: #0a1551;
  font-size: 14px;
  line-height: 1.4;

  th,
  td {
    padding: 10px 12px;
    border-top: 1px solid #eef0f8;
    text-align: left;
    vertical-align: middle;
  }

  thead th {
    padding-top: 0;
    border-top: 0;
    color: #5b6296;
    font-size: 13px;
    font-weight: 500;
    white-space: nowrap;
  }

  th:first-child,
  td:first-child {
    padding-left: 0;
  }

  th:last-child,
  td:last-child {
    padding-right: 0;
  }

  tbody th {
    min-width: 110px;
    font-weight: 500;
  }

  .number {
    text-align: right;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .quiet {
    color: #5b6296;
    font-size: 13px;
  }

  a {
    color: #0062c0;
    font-weight: 600;
    white-space: nowrap;
  }
`;
