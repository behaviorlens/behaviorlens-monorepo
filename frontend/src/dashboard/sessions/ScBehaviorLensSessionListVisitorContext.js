import styled, { css, keyframes } from 'styled-components';
import { Link } from 'react-router-dom';

const livePulse = keyframes`
  0%, 100% {
    opacity: 1;
  }

  50% {
    opacity: 0.4;
  }
`;

const SOURCE_PILL_STYLES = {
  'AI Persona': { background: '#e6f4ff', color: '#0075e3' },
  Human: { background: '#f1f3fa', color: '#343c6a' },
  Live: { background: '#ecfdf5', color: '#15803d' }
};

export const VisitorContextLabels = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
`;

export const VisitorContextLabel = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex: none;
  min-width: 0;
  padding: 2px 8px;
  border-radius: 999px;
  background: ${({ children }) => SOURCE_PILL_STYLES[children]?.background || '#f1f3fa'};
  color: ${({ children }) => SOURCE_PILL_STYLES[children]?.color || '#343c6a'};
  font-size: 11px;
  font-weight: 600;
  line-height: 16px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;

  ${({ children }) => children === 'Live' && css`
    &::before {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: #16a34a;
      content: '';
      flex: 0 0 auto;
      animation: ${livePulse} 1.8s ease-in-out infinite;
    }
  `}
`;

// The study a visit took part in. A long name is cut off so the source pill beside it
// never is. The column around it (ContextBlock) lets presses through to the row's link.
export const StudyContextLink = styled(Link)`
  pointer-events: auto;
  flex: 0 1 auto;
  min-width: 40px;
  padding: 2px 8px;
  border-radius: 999px;
  overflow: hidden;
  color: #5b3cc4;
  background: #f0ebff;
  font-size: 11px;
  font-weight: 600;
  line-height: 16px;
  text-decoration: none;
  text-overflow: ellipsis;
  white-space: nowrap;

  &:hover {
    background: #e3daff;
  }

  &:focus-visible {
    outline: 2px solid #0075e3;
    outline-offset: 1px;
  }
`;
