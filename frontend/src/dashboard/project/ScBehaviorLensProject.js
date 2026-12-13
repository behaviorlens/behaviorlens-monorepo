import styled from 'styled-components';
import { Dropdown, Tag } from '../../ui';

export const ProjectPage = styled.div`
  display: flex;
  flex-direction: column;
  gap: 16px;
  width: 100%;
  max-width: 760px;
  padding-bottom: 24px;
`;

export const ProjectCard = styled.section`
  display: flex;
  flex-direction: column;
  gap: 16px;
  box-sizing: border-box;
  padding: 20px 24px;
  border: 1px solid rgba(232, 232, 232, 0.8);
  border-radius: 16px;
  background: #fefeff;
  box-shadow: 0 2px 4px rgba(84, 95, 111, 0.16), 0 0 1px rgba(37, 45, 91, 0.04);
`;

export const ProjectCardTitle = styled.h2`
  margin: 0;
  color: #0a1551;
  font-size: 16px;
  font-weight: 700;
  line-height: 1.3;
`;

export const ProjectCopy = styled.p`
  margin: 0;
  color: #343c6a;
  font-size: 14px;
  line-height: 1.5;
`;

export const ProjectForm = styled.form`
  display: flex;
  flex-direction: column;
  gap: 16px;

  .bl-form-control {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .bl-label {
    color: #0a1551;
    font-size: 14px;
    font-weight: 500;
  }

  .bl-input-number {
    box-sizing: border-box;
    width: 120px;
    height: 36px;
    padding: 0 12px;
    border: 1px solid #c7c9dc;
    border-radius: 4px;
    color: #0a1551;
    font-size: 14px;
  }

  .bl-textarea {
    min-height: 88px;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 13px;
  }
`;

// Beside a Copy button when the browser blocked copying.
export const CopyFailedNote = styled.span`
  color: #b42318;
  font-size: 13px;
`;

export const ProjectActions = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
`;

export const CodeBlock = styled.pre`
  margin: 0;
  padding: 12px 14px;
  overflow-x: auto;
  border: 1px solid #dadef3;
  border-radius: 8px;
  color: #0a1551;
  background: #f3f3fe;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 13px;
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-all;
`;

export const MemberList = styled.ul`
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
`;

export const MemberRow = styled.li`
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
  padding: 12px 0;
  border-top: 1px solid #eef0f8;

  &:first-child {
    border-top: 0;
    padding-top: 0;
  }
`;

export const MemberIdentity = styled.div`
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-width: 0;
  color: #0a1551;
  font-size: 14px;
  line-height: 1.4;

  span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  span + span {
    color: #6c73a8;
    font-size: 13px;
  }
`;

// Owner, Admin and Member tags share one width, so the rows line up.
export const MemberRoleTag = styled(Tag)`
  flex: 0 0 auto;
  justify-content: center;
  width: 68px;
`;

// The role picker and the Remove and Leave buttons share this width.
const MEMBER_CONTROL_WIDTH = '96px';

// A fixed-width cell at the end of a member row: Remove or Leave, or the role (a tag,
// centered, or the owner's dropdown), so every row lines up.
export const MemberAction = styled.div`
  display: flex;
  flex: 0 0 auto;
  justify-content: center;
  width: ${MEMBER_CONTROL_WIDTH};

  > .bl-button {
    width: 100%;
  }
`;

// The owner's role picker on everyone else's row: the size of the Remove button beside it.
export const MemberRoleSelect = styled(Dropdown)`
  flex: 0 0 auto;
  gap: 6px;
  width: ${MEMBER_CONTROL_WIDTH};
  height: 32px;
  min-height: 32px;
`;

// The type-the-name field, and any error, in the Delete project dialog.
export const DeleteConfirmField = styled.div`
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-top: 4px;
  text-align: left;
`;
