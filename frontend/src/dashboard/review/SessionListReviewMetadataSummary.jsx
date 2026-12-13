import React, { createContext, useContext } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { UnstyledButton } from '../../ui';
import { IconBookmarkFilled } from '../../ui/icons';
import useSessionListReviewMetadata from './useSessionListReviewMetadata';
import { getSessionListReviewLabel } from './behaviorLensReviewQueue';

const ReviewMetadataContext = createContext(null);

const BOOKMARKED_COLOR = '#2563eb';
const BOOKMARKED_HOVER_COLOR = '#1d4ed8';
const UNBOOKMARKED_COLOR = '#6f76a7';
const UNBOOKMARKED_HOVER_COLOR = '#343c6a';

const BookmarkState = styled(UnstyledButton)`
  position: relative;
  z-index: 2;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  width: 16px;
  height: 16px;
  padding: 0;
  border: 0;
  background: transparent;
  color: ${({ $bookmarked }) => ($bookmarked ? BOOKMARKED_COLOR : UNBOOKMARKED_COLOR)};
  cursor: pointer;
  user-select: none;
  transition: color 120ms ease;

  &:hover,
  &:focus,
  &:active {
    cursor: pointer;
  }

  &:hover,
  &:active {
    color: ${({ $bookmarked }) => ($bookmarked ? BOOKMARKED_HOVER_COLOR : UNBOOKMARKED_HOVER_COLOR)};
  }

  &:focus-visible {
    outline: 2px solid ${BOOKMARKED_COLOR};
    outline-offset: 2px;
  }

  svg {
    width: 16px;
    height: 16px;
    pointer-events: none;
  }
`;

const IdentityReviewStatus = styled.span`
  display: inline-flex;
  align-items: center;
  color: ${({ $status }) => ({
    in_review: '#f59e0b',
    loading: '#979dc6',
    resolved: '#64b200',
    unreviewed: '#c90909'
  }[$status] || '#979dc6')};

  &::before {
    content: '·';
    margin: 0 4px;
  }

  > * + * {
    margin-left: 4px;
  }
`;

export const SessionListReviewMetadataProvider = ({
  children, onMetadataChange, revalidate = true, sessionId
}) => {
  const reviewMetadata = useSessionListReviewMetadata(sessionId, revalidate, onMetadataChange);

  return (
    <ReviewMetadataContext.Provider value={reviewMetadata}>
      {children}
    </ReviewMetadataContext.Provider>
  );
};

SessionListReviewMetadataProvider.propTypes = {
  children: PropTypes.node.isRequired,
  onMetadataChange: PropTypes.func,
  revalidate: PropTypes.bool,
  sessionId: PropTypes.oneOfType([PropTypes.number, PropTypes.string]).isRequired
};

export const useSessionListReviewMetadataContext = () => useContext(ReviewMetadataContext);

const useReviewMetadataContext = useSessionListReviewMetadataContext;

export const SessionListReviewStatus = () => {
  const { review, reviewStatus } = useReviewMetadataContext();

  if (reviewStatus === 'unavailable') {
    return null;
  }
  if (reviewStatus !== 'ready') {
    return <IdentityReviewStatus $status="loading">Loading review...</IdentityReviewStatus>;
  }

  const status = review?.review_status || 'unreviewed';
  const label = getSessionListReviewLabel(review);

  if (!label) {
    return null;
  }

  return <IdentityReviewStatus $status={status}>{label}</IdentityReviewStatus>;
};

export const SessionListBookmarkIndicator = () => {
  const { bookmarkPending, metadata, toggleBookmark } = useReviewMetadataContext();

  if (!metadata) {
    return null;
  }

  const label = metadata.bookmarked ? 'Remove session bookmark' : 'Bookmark session';

  const handleClick = event => {
    event.preventDefault();
    event.stopPropagation();
    toggleBookmark();
  };

  return (
    <BookmarkState
      type="button"
      $bookmarked={metadata.bookmarked}
      aria-busy={bookmarkPending}
      aria-label={label}
      aria-pressed={metadata.bookmarked}
      onClick={handleClick}
    >
      <IconBookmarkFilled aria-hidden="true" />
    </BookmarkState>
  );
};
