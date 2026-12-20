import styled from 'styled-components';
import { Link } from 'react-router-dom';
import { Tag } from '../../ui';
import {
  RuleValueSelect, TaskListCard, TaskRow
} from '../tasks/ScBehaviorLensTasks';

const STATUS_COLORS = {
  open: ['#1f6b1f', '#e2f5df'],
  closed: ['#4f568a', '#e3e5f5']
};

export const StatusTag = styled(Tag)`
  flex: 0 0 auto;
  color: ${({ $status }) => STATUS_COLORS[$status]?.[0]};
  background: ${({ $status }) => STATUS_COLORS[$status]?.[1]};
  font-weight: 600;
`;

export const StudyRow = styled(TaskRow)`
  grid-template-columns: minmax(200px, 1fr) minmax(0, auto);

  @media (max-width: 720px) {
    grid-template-columns: minmax(0, 1fr);
  }
`;

export const StudyRowTitleRow = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;

  > a {
    min-width: 0;
  }
`;

export const StudyTaskChip = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  max-width: 220px;
  padding: 2px 8px;
  overflow: hidden;
  border-radius: 999px;
  color: #343c6a;
  background: #eef0f8;
  font-size: 11px;
  font-weight: 600;
  line-height: 16px;
  white-space: nowrap;

  > span:last-child {
    overflow: hidden;
    text-overflow: ellipsis;
  }
`;

export const StudyTaskChipIndex = styled.span`
  flex: 0 0 auto;
  color: #6f76a7;
  font-variant-numeric: tabular-nums;
`;

export const StudyTaskCount = styled.span`
  color: #6f76a7;
  font-size: 12px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
`;

export const TaskOrder = styled.ol`
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  margin: 0;
  padding: 0;
  list-style: none;
`;

export const TaskOrderRow = styled.li`
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
  min-width: 0;
`;

export const StudyTaskActions = styled.div`
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 2px;
`;

export const StudyTaskSelect = styled(RuleValueSelect)`
  && .bl-dropdown-value::before {
    content: '${({ $index }) => `${$index}.`}';
    flex: 0 0 auto;
    font-variant-numeric: tabular-nums;
  }
`;

// A study's read-only tasks inside the top header card.
// The study page's small titles, in the style of the form labels on New study.
export const SetupLabel = styled.h3`
  margin: 0;
  color: #0a1551;
  font-size: 14px;
  font-weight: 500;
  line-height: 1.4;
`;

export const SetupTasks = styled.ol`
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
`;

export const SetupTask = styled.li`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px 8px;
  min-width: 0;
  color: #0a1551;
  font-size: 14px;
  line-height: 1.5;

  > span:first-child {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  /* Centres the version pill on the letters, which sit just below the middle of their line. */
  > span:last-child {
    margin-top: 1px;
  }
`;

export const OrderButton = styled.button`
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: 4px;
  color: #6f76a7;
  background: transparent;
  cursor: pointer;
  transition: color 120ms ease, background-color 120ms ease;

  svg {
    width: 15px;
    height: 15px;
  }

  &:hover:not(:disabled) {
    color: #0075e3;
    background: #eef4ff;
  }

  &:disabled {
    opacity: 0.35;
    cursor: default;
  }

  &:focus-visible {
    outline: 2px solid #0075e3;
    outline-offset: 2px;
  }
`;

// Top header + participant link + Tasks card on StudyPage.
export const StudyHeaderCard = styled(TaskListCard)``;

export const StudyHeaderSection = styled.div`
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 16px 24px;
`;

export const StudyHeaderTasksSection = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 0 24px 16px;
`;

export const StudyHeaderRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 16px;
  min-width: 0;
`;

export const StudyHeaderIdentity = styled.div`
  display: flex;
  flex: 1 1 auto;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  min-width: 0;
`;

export const StudyHeaderTitle = styled.h2`
  margin: 0;
  min-width: 0;
  overflow: hidden;
  color: #0a1551;
  font-size: 18px;
  font-weight: 700;
  line-height: 1.3;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

// The same label and spacing as the Tasks below it.
export const StudyLinkRow = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
`;

export const StudyLinkLabel = styled(SetupLabel).attrs({ as: 'span' })``;

// Unified Results card: By task, then Attempts.
export const StudyResultsCard = styled(TaskListCard)`
  /* Room below the last list, so its closing line shows. */
  padding-bottom: 16px;
`;

// The whole card's heading, in the style of the study's name above it.
export const StudyResultsHeading = styled(StudyHeaderTitle)`
  padding: 16px 24px 0;
`;

export const StudyResultsSection = styled.section`
  display: flex;
  flex-direction: column;
  min-width: 0;
`;

export const StudyResultsSectionHeader = styled.div`
  padding: 14px 24px 10px;
`;

// The same label as Participant link and Tasks in the card above.
export const StudyResultsSectionTitle = styled(SetupLabel)``;

export const StudySectionCard = styled(TaskListCard)``;

export const StudySectionHeader = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
  padding: 14px 24px;
  border-bottom: 1px solid #eef0f6;
`;

export const StudyEmptyBody = styled.div`
  padding: 28px 24px;
  color: #6f76a7;
  font-size: 14px;
  line-height: 1.5;
  text-align: center;
`;

// Scrollable table region (~6 rows + sticky header) with SessionListFade frosted blur.
export const StudyTableFrame = styled.div`
  position: relative;
  min-width: 0;
  /* In line with the titles, with a line on every side. */
  margin: 0 24px;
  border: 1px solid #e0e2ea;
`;

export const TableScroll = styled.div`
  max-height: 294px;
  overflow-x: auto;
  overflow-y: auto;
  overscroll-behavior: contain;
`;

export const StudyTableFade = styled.div`
  position: absolute;
  z-index: 3;
  /* Keep the native scrollbar outside the blur, matching SessionListFade. */
  right: 16px;
  ${({ $edge }) => ($edge === 'top' ? 'top: 34px;' : 'bottom: 0;')}
  left: 0;
  height: 32px;
  opacity: ${({ $opacity }) => $opacity};
  pointer-events: none;
  background: rgba(255, 255, 255, 0.55);
  mask-image: ${({ $edge }) => ($edge === 'top'
    ? 'linear-gradient(to bottom, #000 30%, transparent)'
    : 'linear-gradient(to bottom, transparent, #000 70%)')};
  backdrop-filter: blur(2px);
  -webkit-mask-image: ${({ $edge }) => ($edge === 'top'
    ? 'linear-gradient(to bottom, #000 30%, transparent)'
    : 'linear-gradient(to bottom, transparent, #000 70%)')};
  -webkit-backdrop-filter: blur(2px);
  will-change: opacity;
`;

export const ResultsTable = styled.table`
  width: 100%;
  border-collapse: separate;
  border-spacing: 0;
  color: #0a1551;
  font-size: 13px;
  line-height: 1.4;

  th,
  td {
    padding: 11px 12px;
    border-top: 1px solid #e0e2ea;
    text-align: left;
    vertical-align: middle;
  }

  tr > * + * {
    border-left: 1px solid #e0e2ea;
  }

  thead th {
    position: sticky;
    top: 0;
    z-index: 2;
    padding-top: 8px;
    padding-bottom: 8px;
    border-top: 0;
    border-bottom: 1px solid #e0e2ea;
    color: #6f76a7;
    background: #ffffff;
    font-size: 12px;
    font-weight: 400;
    white-space: nowrap;
  }

  tbody tr:first-child th,
  tbody tr:first-child td {
    border-top: 0;
  }

  tbody th {
    min-width: 120px;
    font-weight: 600;
    white-space: nowrap;
  }

  .number {
    text-align: right;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .quiet {
    color: #5b6296;
  }

  .nowrap {
    white-space: nowrap;
  }
`;

const OUTCOME_NUMBER_COLORS = {
  success: '#1f6b1f',
  failure: '#b42318',
  inconclusive: '#8a5300',
  technical_interruption: '#4f568a'
};

export const OutcomeCount = styled.span`
  color: ${({ $count, $outcome }) => ($count > 0
    ? (OUTCOME_NUMBER_COLORS[$outcome] || '#0a1551')
    : '#979dc6')};
  font-weight: ${({ $count }) => ($count > 0 ? 600 : 400)};
`;

export const PassRateCell = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 108px;
`;

export const PassRateTrack = styled.div`
  display: flex;
  flex: 1 1 auto;
  height: 7px;
  overflow: hidden;
  border-radius: 999px;
  background: #eef0f6;
`;

const SEGMENT_COLORS = {
  success: '#22a046',
  failure: '#dc2626',
  inconclusive: '#d97706',
  technical_interruption: '#979dc6'
};

export const PassRateSegment = styled.div`
  width: ${({ $pct }) => `${$pct}%`};
  background: ${({ $outcome }) => SEGMENT_COLORS[$outcome] || '#979dc6'};
`;

export const PassRateLabel = styled.span`
  flex: 0 0 auto;
  width: 34px;
  color: #343c6a;
  font-size: 12px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  text-align: right;
`;

export const PassRateEmpty = styled.span`
  color: #979dc6;
  font-size: 12px;
`;

// When the attempt started, under its link.
export const SessionStartedAt = styled.span`
  display: block;
  color: #5b6296;
  font-size: 12px;
`;

export const SessionOpenLink = styled(Link)`
  color: #0075e3;
  font-size: 13px;
  font-weight: 600;
  text-decoration: none;
  white-space: nowrap;

  &:hover,
  &:focus-visible {
    text-decoration: underline;
  }
`;
