import styled from 'styled-components';

// The rail is as tall as the window, so its content scrolls inside the card.
export const PanelBody = styled.div`
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 16px;
  min-height: 0;
  overflow-y: auto;

  ul {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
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

export const AttemptSection = styled.section`
  display: flex;
  flex: 0 0 auto;
  flex-direction: column;
  gap: 12px;

  & + & {
    padding-top: 16px;
    border-top: 1px solid #e8e9ef;
  }
`;

export const AttemptHeader = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
`;

export const AttemptTitle = styled.h3`
  flex: 1 1 160px;
  min-width: 0;
  margin: 0;
  font-size: 15px;
  font-weight: 700;
  line-height: 1.35;
  overflow-wrap: anywhere;

  a {
    color: #0a1551;
    text-decoration: none;
  }

  a:hover {
    color: #0062c0;
    text-decoration: underline;
  }
`;

export const SignalsTitle = styled.h4`
  margin: 0 0 6px;
  color: #5b6296;
  font-size: 13px;
  font-weight: 600;
  line-height: 1.4;
`;

export const SignalItem = styled.li`
  display: flex;
  align-items: flex-start;
  gap: 8px;
  min-width: 0;
  color: #0a1551;
  font-size: 14px;
  line-height: 20px;

  > span:first-child {
    flex: 1 1 auto;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  strong {
    font-weight: 600;
  }
`;

export const EarlierList = styled.ul`
  li {
    display: flex;
    align-items: center;
    gap: 8px;
    color: #5b6296;
    font-size: 13px;
  }
`;
