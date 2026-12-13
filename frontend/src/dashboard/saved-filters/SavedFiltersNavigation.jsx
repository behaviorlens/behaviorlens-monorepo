import React from 'react';
import PropTypes from 'prop-types';
import { Button } from '../../ui';
import {
  IconFunnelFilled,
  IconTrashFilled
} from '../../ui/icons';
import {
  SavedFiltersBody,
  SavedFiltersItem,
  SavedFiltersItemAction,
  SavedFiltersItemButton,
  SavedFiltersList,
  SavedFiltersListFade,
  SavedFiltersListWrap,
  SavedFiltersNav,
  SavedFiltersToggle,
  SavedFiltersMessage,
  SavedFiltersStatus
} from './ScBehaviorLensSavedFilters';
import { savedFilterIdsMatch } from './behaviorLensSavedFilters';
import { useBehaviorLensSavedFiltersContext } from './BehaviorLensSavedFiltersContext';
import useScrollEdgeFades from '../shared/useScrollEdgeFades';

const SavedFiltersScrollableList = ({
  deleting,
  handleSavedFilterChange,
  openDeleteDialog,
  savedFilters,
  selectedSavedFilter
}) => {
  const { fadeBottom, fadeTop, scrollRef } = useScrollEdgeFades(
    savedFilters.map(item => item.id).join(':')
  );

  return (
    <SavedFiltersListWrap>
      <SavedFiltersList
        ref={scrollRef}
        aria-label="Saved filters"
      >
        {savedFilters.map(item => {
          const selected = savedFilterIdsMatch(selectedSavedFilter?.id, item.id);
          return (
            <SavedFiltersItem key={item.id} $selected={selected}>
              <SavedFiltersItemButton
                type="button"
                $selected={selected}
                aria-current={selected ? 'true' : undefined}
                aria-pressed={selected}
                onClick={() => handleSavedFilterChange(String(item.id))}
              >
                <span>{item.name}</span>
              </SavedFiltersItemButton>
              <SavedFiltersItemAction
                type="button"
                aria-label={`Delete Saved Filter "${item.name}"`}
                disabled={deleting}
                onClick={() => openDeleteDialog(item)}
              >
                <IconTrashFilled aria-hidden="true" />
              </SavedFiltersItemAction>
            </SavedFiltersItem>
          );
        })}
      </SavedFiltersList>
      <SavedFiltersListFade aria-hidden="true" $edge="top" $opacity={fadeTop} />
      <SavedFiltersListFade aria-hidden="true" $edge="bottom" $opacity={fadeBottom} />
    </SavedFiltersListWrap>
  );
};

// On the collapsed sidebar rail only the funnel shows; it opens the sidebar
// rather than selecting a filter, since the list it would select from is hidden.
const SavedFiltersNavigation = ({ collapsed = false, onExpandSidebar = null }) => {
  const controller = useBehaviorLensSavedFiltersContext();

  if (!controller) {
    return null;
  }

  const {
    deleting,
    handleSavedFilterChange,
    loadSavedFilters,
    openDeleteDialog,
    savedFilters,
    savedFiltersError,
    savedFiltersLoading,
    selectedSavedFilter,
    selectedSavedFilterId
  } = controller;
  const savedFilterSelected = Boolean(
    selectedSavedFilter || (savedFiltersLoading && selectedSavedFilterId)
  );

  const handleSavedFiltersClick = () => {
    if (collapsed) {
      onExpandSidebar?.();
      return;
    }
    if (savedFiltersLoading || savedFiltersError) {
      return;
    }
    if (savedFilters.length > 0) {
      const firstSavedFilterId = String(savedFilters[0].id);
      if (!savedFilterIdsMatch(selectedSavedFilterId, firstSavedFilterId)) {
        handleSavedFilterChange(firstSavedFilterId);
      }
    }
  };

  return (
    <SavedFiltersNav>
      <SavedFiltersToggle
        type="button"
        $collapsed={collapsed}
        $selected={savedFilterSelected}
        aria-pressed={savedFilterSelected}
        title={collapsed ? 'Saved Filters' : undefined}
        onClick={handleSavedFiltersClick}
      >
        <IconFunnelFilled aria-hidden="true" />
        <span>Saved Filters</span>
      </SavedFiltersToggle>

      <SavedFiltersBody hidden={collapsed}>
        {savedFiltersLoading && <SavedFiltersMessage $inset>Loading Saved Filters...</SavedFiltersMessage>}
        {!savedFiltersLoading && savedFiltersError && (
          <SavedFiltersStatus>
            <SavedFiltersMessage $error role="alert">{savedFiltersError}</SavedFiltersMessage>
            <Button
              type="button"
              size="small"
              colorStyle="secondary"
              variant="outline"
              onClick={loadSavedFilters}
            >
              Retry
            </Button>
          </SavedFiltersStatus>
        )}
        {!savedFiltersLoading && !savedFiltersError && !savedFilters.length && (
          <SavedFiltersMessage $inset>No saved filters yet.</SavedFiltersMessage>
        )}
        {!savedFiltersLoading && !savedFiltersError && savedFilters.length > 0 && (
          <SavedFiltersScrollableList
            deleting={deleting}
            handleSavedFilterChange={handleSavedFilterChange}
            openDeleteDialog={openDeleteDialog}
            savedFilters={savedFilters}
            selectedSavedFilter={selectedSavedFilter}
          />
        )}
      </SavedFiltersBody>
    </SavedFiltersNav>
  );
};

SavedFiltersNavigation.propTypes = {
  collapsed: PropTypes.bool,
  onExpandSidebar: PropTypes.func
};

export default SavedFiltersNavigation;
