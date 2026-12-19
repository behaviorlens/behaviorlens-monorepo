import React, { useContext, useState } from 'react';
import PropTypes from 'prop-types';
import { Link, NavLink } from 'react-router-dom';
import styled from 'styled-components';
import { Button } from '../ui';
import {
  IconAngleLeft,
  IconAngleRight,
  IconChevronDown,
  IconClipboardList,
  IconHouseFilled,
  IconNotificationTextFilled,
  IconSliders,
  IconTarget,
  IconUsersFilled
} from '../ui/icons';
import BrandMark from '../auth/BrandMark';
import { AppHeaderContext } from '../contexts/AppHeaderContext';
import SavedFiltersNavigation from './saved-filters/SavedFiltersNavigation';
import SavedFiltersDialogs from './saved-filters/SavedFiltersDialogs';
import { useBehaviorLensSavedFiltersContext } from './saved-filters/BehaviorLensSavedFiltersContext';
import {
  mentionsAndNotesPath, projectMembersPath, projectSettingsPath, sessionListPath, studiesPath, tasksPath
} from './shared/behaviorLensPaths';
import { readSidebarCollapsed, writeSidebarCollapsed } from './shared/behaviorLensLayoutPreferences';
import { SHELL_COMPACT_MAX_WIDTH, useCompactShellNav } from './useCompactShellNav';
import {
  SIDEBAR_RAIL_WIDTH,
  SIDEBAR_TRANSITION,
  SIDEBAR_WIDTH,
  sidebarRailRow,
  sidebarRow,
  sidebarRowActive
} from './shellSidebarRail';

// Paths are read when the shell renders: they carry the active project.
const getPrimaryNavigation = () => [
  {
    label: 'Sessions', path: sessionListPath(), icon: IconHouseFilled, exact: true
  },
  { label: 'Tasks', path: tasksPath(), icon: IconTarget },
  { label: 'Studies', path: studiesPath(), icon: IconClipboardList }
];

const getSecondaryNavigationGroups = () => [
  [
    {
      label: 'Mentions & Notes',
      path: mentionsAndNotesPath(),
      icon: IconNotificationTextFilled
    }
  ],
  [
    { label: 'Project Settings', path: projectSettingsPath(), icon: IconSliders },
    { label: 'Members', path: projectMembersPath(), icon: IconUsersFilled }
  ]
];

const COMPACT_NAVIGATION_ID = 'behaviorlens-shell-navigation';
const COMPACT_MEDIA = `@media (max-width: ${SHELL_COMPACT_MAX_WIDTH}px)`;

const findNavigationIcon = label => [
  ...getPrimaryNavigation(),
  ...[].concat(...getSecondaryNavigationGroups())
].find(item => item.label === label)?.icon;

// The list pages' frame: the full-height sidebar on the left, the navy header
// across the top of the page column, the page below it. On a narrow window
// they stack: header, then the sidebar as a collapsible card, then the page.
const ShellViewport = styled.div`
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  height: 100vh;
  max-height: 100%;
  min-height: 0;
  overflow: hidden;

  ${COMPACT_MEDIA} {
    height: auto;
    max-height: none;
    min-height: 100vh;
    overflow: visible;
  }
`;

const Shell = styled.div.attrs({
  'data-behaviorlens-shell': ''
})`
  box-sizing: border-box;
  flex: 1 1 auto;
  min-height: 0;
  height: 100%;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  display: grid;
  grid-template-columns: ${({ $collapsed }) => ($collapsed ? SIDEBAR_RAIL_WIDTH : SIDEBAR_WIDTH)}px minmax(0, 1fr);
  grid-template-rows: auto minmax(0, 1fr);
  grid-template-areas:
    "sidebar header"
    "sidebar page";
  align-items: stretch;
  transition: grid-template-columns ${SIDEBAR_TRANSITION};
  background: #f8fafb;
  overflow: hidden;

  ${COMPACT_MEDIA} {
    height: auto;
    min-height: 100vh;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto auto auto;
    grid-template-areas:
      "header"
      "sidebar"
      "page";
    overflow: visible;
  }
`;

const ShellHeader = styled.div`
  grid-area: header;
  min-width: 0;
`;

const getCompactSidebarPadding = ({ $expanded }) => ($expanded ? '8px 8px 16px' : '8px');

// Holds the sidebar and its collapse toggle, which sits on the sidebar's edge
// and so must live outside the sidebar's overflow clipping.
const SidebarFrame = styled.div`
  position: relative;
  z-index: 2;
  grid-area: sidebar;
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  height: 100%;

  ${COMPACT_MEDIA} {
    height: auto;
    margin: 12px 12px 0;
  }
`;

// 8px under the 56px header and 8px above the first tab, half over the page column.
const SidebarToggle = styled.button`
  position: absolute;
  z-index: 2;
  top: 64px;
  right: -12px;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: 50%;
  color: #ffffff;
  background: #0075e3;
  box-shadow: 0 2px 6px rgba(13, 20, 51, 0.2);
  cursor: pointer;
  transition: background-color 120ms ease;

  svg {
    width: 14px;
    height: 14px;
    stroke-width: 2.5;
  }

  &:hover {
    background: #0062c0;
  }

  &:focus-visible {
    outline: 2px solid #0075e3;
    outline-offset: 2px;
  }

  ${COMPACT_MEDIA} {
    display: none;
  }
`;

const Sidebar = styled.aside`
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-height: 0;
  height: 100%;
  box-sizing: border-box;
  padding: 0 0 24px;
  overflow: hidden;
  border-radius: 0 28px 28px 0;
  background: #ffffff;
  box-shadow: 4px 0 26px rgba(10, 21, 81, 0.08);

  ${COMPACT_MEDIA} {
    height: auto;
    /* Stacked above the page the card keeps the nav padding only while the
       collapsible navigation is open. It never scrolls: Saved Filters sits
       last and its list absorbs extra rows. */
    padding: ${getCompactSidebarPadding};
    overflow: visible;
    border: 1px solid rgba(232, 232, 232, 0.8);
    border-radius: 16px;
    box-shadow: 0 2px 4px rgba(84, 95, 111, 0.16), 0 0 1px rgba(37, 45, 91, 0.04);
  }
`;

// The logo row, a little taller than the 56px header so the collapse toggle,
// which hangs just under the header, clears the first row. On the rail only the mark
// stays, centred over the icons below.
const SidebarBrand = styled(Link)`
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  height: 72px;
  padding-left: 20px;
  color: #0a1551;
  text-decoration: none;
  white-space: nowrap;

  .auth-brand {
    gap: 10px;
  }

  .auth-brand-mark {
    flex: 0 0 auto;
    width: 28px;
    height: 28px;
  }

  .auth-brand-name {
    font-size: 20px;
    opacity: ${({ $collapsed }) => ($collapsed ? 0 : 1)};
    transition: opacity 150ms ease;
  }

  &:focus-visible {
    outline: 2px solid #0075e3;
    outline-offset: -2px;
  }

  ${COMPACT_MEDIA} {
    display: none;
  }
`;

// The whole collapsed bar is the toggle: label on the left, chevron pinned right.
const CompactNavHeader = styled.div`
  flex: 0 0 auto;

  .bl-button {
    justify-content: flex-start;
    gap: 8px;
  }

  svg:last-of-type {
    margin-left: auto;
    transform: rotate(${({ $expanded }) => ($expanded ? '180deg' : '0deg')});
    transition: transform 120ms ease;
  }
`;

const NavigationRegion = styled.div`
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-height: 0;
  padding-top: 24px;

  &[hidden] {
    display: none;
  }

  ${COMPACT_MEDIA} {
    flex: 0 0 auto;
    margin-top: 8px;
    padding-top: 0;
  }
`;

const Navigation = styled.nav`
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-height: 0;
  gap: 6px;
`;

const NavigationGroup = styled.div`
  display: flex;
  flex-direction: column;
  flex: 0 0 auto;
  gap: 6px;
`;

const NavigationLink = styled(NavLink)`
  ${sidebarRow}
  ${({ $collapsed }) => $collapsed && sidebarRailRow}

  &.behaviorlens-navigation-active {
    ${sidebarRowActive}
  }
`;

const Page = styled.main`
  grid-area: page;
  display: flex;
  flex-direction: column;
  width: 100%;
  min-width: 0;
  min-height: 0;
  height: 100%;
  box-sizing: border-box;
  padding: ${({ $flushPage }) => ($flushPage ? '26px 24px 24px 37px' : '26px 30px 28px 37px')};
  overflow-x: hidden;
  overflow-y: ${({ $flushPage }) => ($flushPage ? 'hidden' : 'auto')};

  ${COMPACT_MEDIA} {
    height: auto;
    padding: ${({ $flushPage }) => ($flushPage ? '18px 12px 12px' : '18px 18px 12px')};
    overflow: visible;
  }
`;

const PageTitle = styled.h1`
  flex: 0 0 auto;
  margin: 0 0 16px;
  color: #091551;
  font-size: 24px;
  font-weight: 700;
  line-height: 24px;
`;

const PageBody = styled.div`
  display: flex;
  flex-direction: column;
  flex: 1;
  width: 100%;
  min-width: 0;
  min-height: 0;
`;

const renderNavigationLink = (item, savedFilterSelected, collapsed) => {
  const Icon = item.icon;
  return (
    <NavigationLink
      key={item.path}
      $collapsed={collapsed}
      title={collapsed ? item.label : undefined}
      exact={item.exact}
      to={item.path}
      activeClassName="behaviorlens-navigation-active"
      isActive={match => Boolean(match) && !savedFilterSelected}
    >
      <Icon aria-hidden="true" />
      <span>{item.label}</span>
    </NavigationLink>
  );
};

const BehaviorLensSidebar = ({
  collapsed, compact, expanded, onToggleCollapsed, onToggleExpanded, savedFilterSelected, sidebarRef, title
}) => (
  <SidebarFrame>
    <SidebarToggle
      type="button"
      aria-label={collapsed ? 'Expand menu' : 'Collapse menu'}
      title={collapsed ? 'Expand menu' : 'Collapse menu'}
      aria-expanded={!collapsed}
      onClick={onToggleCollapsed}
    >
      {collapsed ? <IconAngleRight aria-hidden="true" /> : <IconAngleLeft aria-hidden="true" />}
    </SidebarToggle>
    <Sidebar ref={sidebarRef} $expanded={expanded}>
      <SidebarBrand
        to={sessionListPath()}
        $collapsed={collapsed}
        aria-label="Open BehaviorLens sessions"
      >
        <BrandMark />
      </SidebarBrand>
      {compact && (
        <CompactNavHeader $expanded={expanded}>
          <Button
            fullWidth
            variant="ghost"
            colorStyle="secondary"
            startIcon={findNavigationIcon(title)}
            endIcon={IconChevronDown}
            aria-expanded={expanded}
            aria-controls={COMPACT_NAVIGATION_ID}
            onClick={onToggleExpanded}
          >
            {title}
          </Button>
        </CompactNavHeader>
      )}
      <NavigationRegion id={COMPACT_NAVIGATION_ID} hidden={compact && !expanded}>
        <Navigation aria-label="BehaviorLens navigation">
          <NavigationGroup>
            {getPrimaryNavigation().map(item => renderNavigationLink(item, savedFilterSelected, collapsed))}
          </NavigationGroup>
          {getSecondaryNavigationGroups().map(group => (
            <NavigationGroup key={group[0].path}>
              {group.map(item => renderNavigationLink(item, savedFilterSelected, collapsed))}
            </NavigationGroup>
          ))}
          <SavedFiltersNavigation
            collapsed={collapsed}
            onExpandSidebar={onToggleCollapsed}
          />
        </Navigation>
      </NavigationRegion>
    </Sidebar>
  </SidebarFrame>
);

BehaviorLensSidebar.propTypes = {
  collapsed: PropTypes.bool.isRequired,
  compact: PropTypes.bool.isRequired,
  expanded: PropTypes.bool.isRequired,
  onToggleCollapsed: PropTypes.func.isRequired,
  onToggleExpanded: PropTypes.func.isRequired,
  savedFilterSelected: PropTypes.bool.isRequired,
  sidebarRef: PropTypes.shape({ current: PropTypes.instanceOf(Element) }).isRequired,
  title: PropTypes.string.isRequired
};

export const getBehaviorLensPageTitle = ({
  selectedSavedFilter, title, useSelectedSavedFilterTitle
}) => (
  useSelectedSavedFilterTitle && selectedSavedFilter?.name ? selectedSavedFilter.name : title
);

const BehaviorLensShellContent = ({
  children = null, flushPage = false, title, useSelectedSavedFilterTitle = false
}) => {
  const {
    compact, expanded, sidebarRef, toggleExpanded
  } = useCompactShellNav();
  // Remembered in browser storage, so the sidebar stays collapsed across pages,
  // sessions and reloads. Below the compact width the stacked navigation takes
  // over and the rail does not apply.
  const [collapsedPreference, setCollapsedPreference] = useState(readSidebarCollapsed);
  const header = useContext(AppHeaderContext)('shell');
  const collapsed = collapsedPreference && !compact;
  const toggleCollapsed = () => {
    const next = !collapsedPreference;
    setCollapsedPreference(next);
    writeSidebarCollapsed(next);
  };
  const {
    savedFiltersLoading,
    selectedSavedFilter,
    selectedSavedFilterId
  } = useBehaviorLensSavedFiltersContext();
  const savedFilterSelected = Boolean(
    selectedSavedFilter || (savedFiltersLoading && selectedSavedFilterId)
  );
  const pageTitle = getBehaviorLensPageTitle({
    selectedSavedFilter,
    title,
    useSelectedSavedFilterTitle
  });

  return (
    <ShellViewport>
      <Shell $collapsed={collapsed}>
        {header && <ShellHeader>{header}</ShellHeader>}
        <BehaviorLensSidebar
          collapsed={collapsed}
          compact={compact}
          expanded={expanded}
          onToggleCollapsed={toggleCollapsed}
          onToggleExpanded={toggleExpanded}
          savedFilterSelected={savedFilterSelected}
          sidebarRef={sidebarRef}
          title={title}
        />
        <Page $flushPage={flushPage}>
          <PageTitle>{pageTitle}</PageTitle>
          <PageBody>{children}</PageBody>
        </Page>
      </Shell>
    </ShellViewport>
  );
};

BehaviorLensShellContent.propTypes = {
  children: PropTypes.node,
  flushPage: PropTypes.bool,
  title: PropTypes.string.isRequired,
  useSelectedSavedFilterTitle: PropTypes.bool
};

const BehaviorLensShell = ({
  children = null, flushPage = false, title, useSelectedSavedFilterTitle = false
}) => (
  <>
    <BehaviorLensShellContent
      flushPage={flushPage}
      title={title}
      useSelectedSavedFilterTitle={useSelectedSavedFilterTitle}
    >
      {children}
    </BehaviorLensShellContent>
    <SavedFiltersDialogs />
  </>
);

BehaviorLensShell.propTypes = {
  children: PropTypes.node,
  flushPage: PropTypes.bool,
  title: PropTypes.string.isRequired,
  useSelectedSavedFilterTitle: PropTypes.bool
};

export default BehaviorLensShell;
