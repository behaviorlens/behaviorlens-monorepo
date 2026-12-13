import styled from 'styled-components';
import {
  BookmarkedToggleLabel,
  PlaylistCard,
  PlaylistTitle,
  Toolbar
} from '../sessions/ScBehaviorLensSessionListPage';

// A Saved Filter uses the sessions page's own layout and cards; these stay as
// named hooks for the list page.
export const SavedFilterToolbar = styled(Toolbar)``;

export const SavedFilterPlaylistCard = styled(PlaylistCard)``;

export const SavedFilterPlaylistTitle = styled(PlaylistTitle)``;

export const SavedFilterBookmarkedToggleLabel = styled(BookmarkedToggleLabel)``;
