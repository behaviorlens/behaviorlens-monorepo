import styled from 'styled-components';
import { Link } from 'react-router-dom';
import { ProjectPage } from '../project/ScBehaviorLensProject';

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

export const BackLink = styled(Link)`
  display: inline-flex;
  align-items: center;
  align-self: flex-start;
  gap: 4px;
  border-radius: 4px;
  color: #0062c0;
  font-size: 14px;
  font-weight: 600;
  text-decoration: none;

  svg {
    width: 16px;
    height: 16px;
  }

  &:hover {
    text-decoration: underline;
  }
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

export const ItemMain = styled.div`
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
`;

export const ItemTitle = styled(Link)`
  overflow: hidden;
  color: #0a1551;
  font-size: 15px;
  font-weight: 600;
  line-height: 1.4;
  text-decoration: none;
  text-overflow: ellipsis;
  white-space: nowrap;

  &:hover {
    color: #0062c0;
    text-decoration: underline;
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

export const ItemSide = styled.div`
  display: flex;
  flex: 0 0 auto;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 8px 12px;
  color: #5b6296;
  font-size: 13px;
`;

export const FieldRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 16px;

  > * {
    flex: 1 1 220px;
    min-width: 0;
  }
`;

export const Problem = styled.p`
  margin: 0;
  color: #b42318;
  font-size: 13px;
  line-height: 1.4;
`;

export const Note = styled.p`
  margin: 0;
  color: #5b6296;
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

// Criteria editor

export const Group = styled.fieldset`
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
  margin: 0;
  padding: ${({ $nested }) => ($nested ? '12px' : '0')};
  border: ${({ $nested }) => ($nested ? '1px solid #dadef3' : '0')};
  border-radius: 8px;
  background: ${({ $nested }) => ($nested ? '#f8f9ff' : 'transparent')};
`;

export const GroupHeader = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  color: #343c6a;
  font-size: 14px;
`;

export const RuleItem = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  padding: 10px 12px;
  border: 1px solid ${({ $problem }) => ($problem ? '#f0a39b' : '#dadef3')};
  border-radius: 8px;
  background: #ffffff;
`;

export const RuleFields = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  min-width: 0;

  .bl-dropdown {
    flex: 0 0 auto;
  }

  .bl-input-container {
    flex: 1 1 200px;
    min-width: 0;
  }
`;

export const RemoveButton = styled.button`
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  margin: 0 0 0 auto;
  padding: 0;
  border: 0;
  border-radius: 6px;
  color: #5b6296;
  background: transparent;
  cursor: pointer;

  svg {
    width: 16px;
    height: 16px;
  }

  &:hover {
    color: #b42318;
    background: #fde8e8;
  }

  &:focus-visible {
    outline: 2px solid #0075e3;
  }
`;

export const PropertyRow = styled(RuleFields)`
  padding-left: 12px;
  border-left: 2px solid #dadef3;
  color: #5b6296;
  font-size: 13px;

  .bl-input-container {
    flex: 1 1 120px;
  }
`;

// What the criteria say about one attempt, or a whole visit
export const TrialItem = styled.div`
  display: flex;
  flex-direction: column;
  gap: 12px;

  & + & {
    margin-top: 16px;
    padding-top: 16px;
    border-top: 1px solid #eef0f8;
  }
`;

// Choosing a rule from a session

export const PickerBody = styled.div`
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-height: 320px;
`;

export const PickerList = styled.ul`
  display: flex;
  flex-direction: column;
  max-height: min(46vh, 420px);
  margin: 0;
  padding: 0;
  overflow-y: auto;
  border: 1px solid #eef0f8;
  border-radius: 8px;
  list-style: none;
`;

export const PickerRow = styled.li`
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 10px 12px;
  border-top: 1px solid #eef0f8;

  &:first-child {
    border-top: 0;
  }
`;

export const PickerTime = styled.span`
  flex: 0 0 44px;
  padding-top: 2px;
  color: #5b6296;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
`;

export const PickerText = styled.div`
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  color: #0a1551;
  font-size: 14px;
  line-height: 1.4;

  code {
    overflow: hidden;
    color: #5b6296;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 12px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
`;

export const PickerProperties = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px 16px;
  font-size: 13px;
`;

export const VersionList = styled(ItemList)`
  dl {
    display: grid;
    grid-template-columns: max-content minmax(0, 1fr);
    gap: 6px 16px;
    margin: 8px 0 0;
    font-size: 13px;
  }

  dt {
    color: #5b6296;
  }

  dd {
    margin: 0;
    color: #0a1551;
    overflow-wrap: anywhere;
    white-space: pre-line;
  }

  summary {
    color: #0a1551;
    font-size: 14px;
    cursor: pointer;
  }

  li {
    display: block;
  }
`;
