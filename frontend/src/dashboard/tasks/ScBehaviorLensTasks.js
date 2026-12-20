import styled, { css } from 'styled-components';
import { Link } from 'react-router-dom';
import {
  Dropdown, InputText, SegmentedControl
} from '../../ui';
import { ProjectCard, ProjectPage } from '../project/ScBehaviorLensProject';

const TASK_CARD_SHADOW = '0 2px 4px rgba(84, 95, 111, 0.12), 0 0 1px rgba(37, 45, 91, 0.04)';

const focusRing = css`
  outline: 2px solid #0075e3;
  outline-offset: 2px;
`;

export const WidePage = styled(ProjectPage)`
  max-width: 960px;
`;

export const PageToolbar = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  color: #343c6a;
  font-size: 14px;
  line-height: 1.5;

  > p {
    flex: 1 1 0;
    min-width: 0;
    margin: 0;
  }

  /* The page's main action stays at the top right, however the text beside it wraps. */
  > a,
  > button {
    flex: none;
    align-self: flex-start;
  }
`;

// Matches Sessions' WorkspaceBackLink (ScBehaviorLensWorkspace.js): 24px chevron +
// bold navy label, no button chrome or underline.
export const BackLink = styled(Link)`
  display: inline-flex;
  align-items: center;
  align-self: flex-start;
  margin-left: -6px;
  border-radius: 4px;
  color: #343c6a;
  font-family: inherit;
  font-size: 16px;
  font-weight: 700;
  line-height: 24px;
  text-decoration: none;
  white-space: nowrap;
  transition: color 120ms ease;

  svg {
    flex: 0 0 auto;
    width: 24px;
    height: 24px;
  }

  &:hover {
    color: #0a1551;
  }

  &:focus-visible {
    ${focusRing}
  }
`;

export const TaskCard = styled(ProjectCard)`
  border-color: #e5eaf5;
  border-radius: 12px;
  padding: 20px 24px;
  box-shadow: ${TASK_CARD_SHADOW};
`;

const PLAYLIST_CARD_SHADOW = '0 4px 16px rgba(13, 20, 51, 0.06)';

export const TaskPlaylistCard = styled.section`
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  overflow: hidden;
  border: 1px solid #e5eaf5;
  border-radius: 8px;
  background: #ffffff;
  box-shadow: ${PLAYLIST_CARD_SHADOW};
`;

export const TaskSearchBar = styled.div`
  padding: 14px 20px;
  border-bottom: 1px solid #eef0f6;
`;

export const TaskSearchWrap = styled.div`
  position: relative;
  width: 100%;

  svg {
    position: absolute;
    left: 11px;
    top: 50%;
    transform: translateY(-50%);
    width: 15px;
    height: 15px;
    color: #6f76a7;
    pointer-events: none;
  }
`;

export const TaskSearchInput = styled.input`
  box-sizing: border-box;
  width: 100%;
  height: 36px;
  padding: 0 12px 0 34px;
  border: 1px solid #c7c9dc;
  border-radius: 4px;
  color: #0a1551;
  background: #ffffff;
  font-family: inherit;
  font-size: 13px;
  font-weight: 500;
  outline: 2px solid transparent;
  outline-offset: 0;
  transition: border-color 120ms ease, outline-color 120ms ease;

  &::placeholder {
    color: #6f76a7;
    font-weight: 400;
    opacity: 1;
  }

  &:hover:not(:focus):not(:focus-visible) {
    border-color: #979dc6;
  }

  &:focus,
  &:focus-visible {
    border-color: #0075e3;
    outline-color: rgba(119, 207, 255, 0.5);
  }
`;

export const TaskPlaylistBody = styled.div`
  padding: 4px 8px 8px;
`;

export const TaskListCard = styled.section`
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  overflow: hidden;
  border: 1px solid #e5eaf5;
  border-radius: 12px;
  background: #fefeff;
  box-shadow: ${TASK_CARD_SHADOW};
`;

export const TaskListCardHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 20px;
  border-bottom: 1px solid #eef0f6;
`;

export const TaskListFooter = styled.div`
  padding: 12px 20px;
  border-top: 1px solid #eef0f6;
`;

export const TaskListEmptySearch = styled.div`
  padding: 28px 20px;
  color: #6f76a7;
  font-size: 14px;
  text-align: center;
`;

// The rows of the Tasks and Studies pages.
export const ItemList = styled.ul`
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
`;

export const ItemRow = styled.li`
  position: relative;
  display: flex;
  align-items: center;
  gap: 16px;
  min-width: 0;
  padding: 14px 0;
  border-top: 1px solid #eef0f8;

  &:first-child {
    border-top: 0;
    padding-top: 0;
  }

  &:last-child {
    padding-bottom: 0;
  }
`;

export const TaskRow = styled.li`
  position: relative;
  display: grid;
  grid-template-columns: minmax(180px, 1fr) minmax(200px, auto);
  align-items: center;
  gap: 6px 24px;
  min-width: 0;
  min-height: 62px;
  padding: 11px 16px 11px 12px;
  border-bottom: 1px solid #eef0f6;
  transition: background-color 120ms ease;

  &:last-child {
    border-bottom: 0;
  }

  &:hover {
    background: #fbfcff;
  }

  &:has(:focus-visible) {
    background: #f6f9ff;
  }

  @media (max-width: 720px) {
    grid-template-columns: minmax(0, 1fr);
    padding: 10px 12px 10px 10px;
  }
`;

export const TaskRowIdentity = styled.div`
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
`;

export const TaskRowTitle = styled(Link)`
  overflow: hidden;
  color: #0a1551;
  font-size: 14px;
  font-weight: 700;
  line-height: 1.2;
  text-decoration: none;
  text-overflow: ellipsis;
  white-space: nowrap;

  &:focus-visible {
    ${focusRing}
    border-radius: 4px;
  }

  /* The whole row opens it. */
  &::after {
    content: '';
    position: absolute;
    inset: 0;
  }
`;

export const TaskRowMeta = styled.span`
  overflow: hidden;
  color: #6f76a7;
  font-size: 12px;
  line-height: 1.25;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

export const ItemMain = styled.div`
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
`;

export const ItemTitle = styled(Link)`
  overflow: hidden;
  color: #0a1551;
  font-size: 14px;
  font-weight: 700;
  line-height: 1.35;
  text-decoration: none;
  text-overflow: ellipsis;
  white-space: nowrap;

  &:hover {
    color: #0062c0;
  }

  &:focus-visible {
    ${focusRing}
    border-radius: 4px;
  }

  /* The whole row opens it. */
  &::after {
    content: '';
    position: absolute;
    inset: 0;
  }
`;

export const ItemDetail = styled.span`
  overflow: hidden;
  color: #5b6296;
  font-size: 13px;
  line-height: 1.4;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

export const RuleChipList = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
  min-width: 0;

  @media (max-width: 720px) {
    grid-column: 1 / -1;
    justify-content: flex-start;
  }
`;

export const RuleChip = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  max-width: 260px;
  padding: 2px 8px;
  overflow: hidden;
  border-radius: 999px;
  color: ${({ $kind }) => ($kind === 'failure' ? '#b42318' : '#1f6b1f')};
  background: ${({ $kind }) => ($kind === 'failure' ? '#fde8e8' : '#e2f5df')};
  font-size: 11px;
  font-weight: 600;
  line-height: 16px;
  white-space: nowrap;

  svg {
    width: 11px;
    height: 11px;
    flex: 0 0 auto;
  }

  > span {
    overflow: hidden;
    text-overflow: ellipsis;
  }
`;

// A version's rules: chips that show the whole rule, over more lines if it is long.
export const FullRuleChips = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
`;

export const FullRuleChip = styled(RuleChip)`
  max-width: 100%;
  border-radius: 10px;
  white-space: normal;
  overflow-wrap: anywhere;
`;

export const RuleChipMore = styled.span`
  color: #6f76a7;
  font-size: 11.5px;
  font-weight: 600;
`;

export const ItemSide = styled.div`
  display: flex;
  flex: 0 0 auto;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 8px 12px;
  color: #6f76a7;
  font-size: 13px;
`;

export const FieldRow = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr) 210px;
  align-items: start;
  gap: 16px;

  @media (max-width: 640px) {
    grid-template-columns: minmax(0, 1fr);
  }
`;

export const Problem = styled.p`
  margin: 4px 0 0;
  color: #dc2626;
  font-size: 12px;
  line-height: 1.4;
`;

export const Note = styled.p`
  margin: 0;
  color: #6f76a7;
  font-size: 13px;
  line-height: 1.5;
`;

// Plain text in place of Textarea's code font.
export const ProseField = styled.div`
  .bl-textarea {
    min-height: ${({ $rows }) => ($rows || 4) * 22}px;
    font-family: inherit;
    font-size: 14px;
  }
`;

// ---------------------------------------------------------------------------
// Unified Grading Rules card & Filter-style Criteria editor
// (Modeled on SessionFiltersPopover in ScBehaviorLensSessionPopovers.js)
// ---------------------------------------------------------------------------

// One card for the whole task: its details and its rules, a line between each, then the actions.
export const TaskEditorCard = styled.div`
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  overflow: hidden;
  border: 1px solid #e5eaf5;
  border-radius: 12px;
  background: #fefeff;
  box-shadow: ${TASK_CARD_SHADOW};

  && > * + * {
    border-top: 1px solid #e0e2ea;
  }

  /* No line above the actions; the space it took stays. */
  && > :last-child {
    border-top-color: transparent;
  }
`;

export const TaskDetailsSection = styled.section`
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 20px 24px;
`;

export const GradingSection = styled.fieldset`
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
  margin: 0;
  padding: 20px 24px;
  border-width: 0;
`;

export const GradingSectionHeader = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
  /* MatchSwitch's height, so the title stays put when it appears with a second rule. */
  min-height: 28px;
`;

export const GradingSectionTitleRow = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
`;

export const GradingSectionTitle = styled.h2`
  margin: 0;
  color: #0a1551;
  font-size: 16px;
  font-weight: 700;
  line-height: 1.3;
`;

export const OptionalBadge = styled.span`
  display: inline-flex;
  align-items: center;
  height: 20px;
  padding: 0 8px;
  border-radius: 999px;
  color: #6f76a7;
  background: #eef0f8;
  font-size: 11px;
  font-weight: 600;
`;

export const GradingSectionCopy = styled.p`
  margin: -6px 0 2px;
  color: ${({ $problem }) => ($problem ? '#dc2626' : '#6f76a7')};
  font-size: 13px;
  line-height: 1.45;
`;

export const GroupHeader = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  color: #343c6a;
  font-size: 13px;
`;

export const MatchControl = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: #6f76a7;
  font-size: 12px;
  font-weight: 500;
`;

export const MatchSwitch = styled(SegmentedControl)`
  && {
    box-sizing: border-box;
    height: 28px;
    padding: 2px;
    border-radius: 6px;
    background: #eaedfa;
  }

  && .mantine-SegmentedControl-control {
    display: flex;
  }

  && .mantine-SegmentedControl-label {
    display: flex;
    align-items: center;
    height: 100%;
    padding: 0 10px;
    color: #6f76a7;
    font-size: 12px;
    font-weight: 600;
  }

  && .mantine-SegmentedControl-label[data-active] {
    color: #0a1551;
  }
`;

export const RuleList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
`;

export const RuleItem = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
`;

// Exact 36px condition-row rhythm from SessionFiltersPopover.
export const RuleFields = styled.div`
  display: grid;
  grid-template-columns: 128px 130px minmax(0, 1fr) 24px;
  align-items: center;
  gap: 8px;
  min-width: 0;

  @media (max-width: 680px) {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) 24px;

    > :nth-child(3) {
      grid-column: 1 / -1;
    }

    > :nth-child(4) {
      grid-row: 1;
      grid-column: 3;
    }
  }
`;

const conditionDropdown = css`
  && {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0;
    box-sizing: border-box;
    width: 100%;
    min-width: 0;
    height: 36px;
    min-height: 36px;
    padding: 0 11px;
    border-radius: 4px;
    font-size: 13px;
    font-weight: 500;
    user-select: none;
  }

  &&:not(:focus-within):not([aria-expanded='true']) {
    border: 1px solid #c7c9dc;
  }

  &&:hover:not(:focus-within):not([aria-expanded='true']) {
    border-color: #979dc6;
  }

  && > span:first-of-type {
    flex: 1 1 auto;
    min-width: 0;
    padding: 0;
    text-align: left;
  }

  && > :last-child {
    flex: 0 0 auto;
    margin-inline-start: 6px;
    padding: 0;
  }

  && svg {
    width: 16px;
    height: 16px;
    color: #6f76a7;
  }
`;

export const RuleFieldSelect = styled(Dropdown)`
  ${conditionDropdown}

  && {
    color: #0a1551;
    background: #f9fafc;
  }
`;

export const RuleValueSelect = styled(Dropdown)`
  ${conditionDropdown}

  && {
    color: #0a1551;
    background: #ffffff;
  }
`;

export const RuleOperator = styled.span`
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  width: 100%;
  height: 36px;
  padding: 0 11px;
  border: 1px solid #c7c9dc;
  border-radius: 4px;
  color: #0a1551;
  background: #f9fafc;
  font-size: 13px;
  font-weight: 500;
  user-select: none;
`;

export const RuleValueInput = styled(InputText)`
  min-width: 0;
  width: 100%;

  .bl-input.bl-input {
    box-sizing: border-box;
    height: 36px;
    min-height: 36px;
    padding: ${({ $hasAction }) => ($hasAction ? '0 36px 0 11px' : '0 11px')};
    border-color: ${({ $problem }) => ($problem ? '#dc2626' : '#c7c9dc')};
    border-radius: 4px;
    color: #0a1551;
    background: #ffffff;
    font-family: inherit;
    font-size: 13px;
    font-weight: 500;
  }

  .bl-input.bl-input:hover:not(:focus):not(:disabled) {
    border-color: ${({ $problem }) => ($problem ? '#dc2626' : '#979dc6')};
  }

  .bl-input.bl-input:focus {
    border-color: ${({ $problem }) => ($problem ? '#dc2626' : '#0075e3')};
    outline: 2px solid ${({ $problem }) => ($problem
      ? 'rgba(220, 38, 38, 0.25)'
      : 'rgba(119, 207, 255, 0.5)')};
    outline-offset: 0;
  }

  .bl-input::placeholder {
    color: #6f76a7;
    font-weight: 400;
  }
`;

export const RuleSessionButton = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: 4px;
  color: #6f76a7;
  background: transparent;
  cursor: pointer;
  transition: color 120ms ease, background-color 120ms ease;

  svg {
    width: 14px;
    height: 14px;
  }

  &:hover {
    color: #0075e3;
    background: #eef4ff;
  }

  &:focus-visible {
    ${focusRing}
  }
`;

// Exact FilterConditionRemove styling from ScBehaviorLensSessionPopovers.js.
export const RemoveButton = styled.button`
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

  &:hover {
    color: #fa5252;
    background: #fff0f0;
  }

  &:focus-visible {
    ${focusRing}
  }
`;

export const PropertyList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 2px 0 2px 12px;
  padding-left: 14px;
  border-left: 2px solid #e3e5f5;
`;

export const PropertyRow = styled.div`
  display: grid;
  grid-template-columns: 42px 148px 98px 104px minmax(0, 1fr) 24px;
  align-items: center;
  gap: 8px;
  min-width: 0;

  @media (max-width: 780px) {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) 24px;

    > :nth-child(1) {
      display: none;
    }

    > :nth-child(5) {
      grid-column: 1 / -1;
    }

    > :nth-child(6) {
      grid-row: 1;
      grid-column: 3;
    }
  }
`;

export const PropertyWhere = styled.span`
  color: #6f76a7;
  font-size: 12px;
  font-weight: 500;
`;

export const PropertyHint = styled.p`
  margin: 0;
  color: #6f76a7;
  font-size: 12px;
  line-height: 1.4;
`;

// Matches FilterConditionActions + FilterAddCondition + FilterClearAll.
export const RuleActionsBar = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
  padding-top: 2px;
`;

export const RuleAddButton = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 0;
  border: 0;
  border-radius: 4px;
  color: #0075e3;
  background: transparent;
  font-family: inherit;
  font-size: 13px;
  font-weight: 700;
  white-space: nowrap;
  cursor: pointer;
  transition: color 120ms ease;

  &:hover:not(:disabled) {
    color: #0066c3;
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  &:focus-visible {
    ${focusRing}
  }
`;

export const RuleClearAll = styled(RemoveButton)`
  margin-left: auto;

  svg {
    width: 15px;
    height: 15px;
  }
`;

// A dialog that starts with a SessionPicker: tall enough for the open session menu (40px box, 4px gap and the
// menu's 219px, see SessionPicker), so the menu never hangs out below it.
export const SessionDialogBody = styled.div`
  display: flex;
  flex-direction: column;
  gap: 14px;
  box-sizing: border-box;
  min-height: 271px;
  padding-bottom: 8px;

  > .bl-dropdown {
    width: 100%;
    height: 40px;
    font-size: 13px;
  }
`;

// The card's last section: right-aligned actions, spaced as in dialogs.
export const TaskFooterBar = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  padding: 16px 24px;
`;

// What the rules say about a session: one part for each attempt in it, or the whole visit.
export const TrialPanel = styled.div`
  min-width: 0;
`;

export const TrialItem = styled.div`
  display: flex;
  flex-direction: column;
  gap: 12px;

  & + & {
    margin-top: 14px;
    padding-top: 14px;
    border-top: 1px solid #e5eaf5;
  }
`;

// Choosing an element from a session

// As tall as the session box above it.
export const PickerSearchInput = styled(TaskSearchInput)`
  height: 40px;
`;

export const PickerListFrame = styled.div`
  position: relative;
  min-width: 0;
`;

export const PickerList = styled.ul`
  display: flex;
  flex-direction: column;
  max-height: min(46vh, 420px);
  margin: 0;
  padding: 0;
  overflow-y: auto;
  list-style: none;
`;

export const PickerRow = styled.li`
  flex: none;
  border-top: 1px solid #eef0f6;

  &:first-child {
    border-top: 0;
  }
`;

// The whole row chooses the element.
export const PickerRowButton = styled.button`
  display: flex;
  align-items: center;
  gap: 12px;
  box-sizing: border-box;
  width: 100%;
  padding: 10px 12px;
  border: 0;
  color: #0a1551;
  background: transparent;
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color 120ms ease;

  &:hover {
    background: #f3f3fe;
  }

  &:focus-visible {
    ${focusRing}
    outline-offset: -2px;
  }
`;

export const PickerText = styled.span`
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  font-size: 14px;
  font-weight: 600;
  line-height: 1.3;
  overflow-wrap: anywhere;

  > small {
    overflow: hidden;
    color: #6f76a7;
    font-size: 12px;
    font-weight: 400;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
`;

// In the colours of the replay times elsewhere, which open the replay; this one is a label.
export const PickerTime = styled.span`
  flex: none;
  padding: 2px 8px;
  border-radius: 999px;
  color: #0062c0;
  background: #e6f4ff;
  font-size: 11px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  line-height: 16px;
`;

// Versions accordion card (clean chevron rows instead of native <details> triangles).
export const VersionCard = styled(TaskListCard)``;

export const VersionList = styled(ItemList)``;

export const VersionRow = styled.li`
  display: flex;
  flex-direction: column;
  border-top: 1px solid #eef0f6;

  &:first-child {
    border-top: 0;
  }
`;

export const VersionToggle = styled.button`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
  padding: 13px 20px;
  border: 0;
  background: transparent;
  color: #0a1551;
  font-family: inherit;
  font-size: 13px;
  text-align: left;
  cursor: pointer;
  transition: background-color 120ms ease;

  &:hover {
    background: #fbfcff;
  }

  &:focus-visible {
    ${focusRing}
    outline-offset: -2px;
  }
`;

export const VersionSummary = styled.span`
  display: flex;
  flex: 1 1 auto;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 10px;
  min-width: 0;
  color: #343c6a;
`;

export const VersionBadge = styled.span`
  display: inline-flex;
  align-items: center;
  height: 20px;
  padding: 0 8px;
  border-radius: 999px;
  color: ${({ $current }) => ($current ? '#0062c0' : '#4f568a')};
  background: ${({ $current }) => ($current ? '#e6f4ff' : '#e3e5f5')};
  font-size: 11px;
  font-weight: 600;
  /* A whole number: an inherited 16.5px puts the text a pixel too high. */
  line-height: 16px;
  white-space: nowrap;
`;

export const VersionChevron = styled.span`
  display: inline-flex;
  flex: 0 0 auto;
  color: #6f76a7;
  transform: rotate(${({ $open }) => ($open ? '180deg' : '0deg')});
  transition: transform 150ms ease;

  svg {
    width: 16px;
    height: 16px;
  }
`;

export const VersionDetails = styled.dl`
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  gap: 10px 20px;
  margin: 0;
  padding: 4px 20px 18px;
  font-size: 13px;
  line-height: 20px;

  dt {
    color: #6f76a7;
  }

  dd {
    margin: 0;
    color: #0a1551;
    overflow-wrap: anywhere;
    white-space: pre-line;
  }
`;
