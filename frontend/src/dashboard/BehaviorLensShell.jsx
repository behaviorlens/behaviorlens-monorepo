import React, { useContext, useState } from 'react';
import PropTypes from 'prop-types';
import { Link, NavLink } from 'react-router-dom';
import styled, { css, keyframes } from 'styled-components';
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
    /* The page takes the height a short page leaves over, not the rows above it. */
    grid-template-rows: auto auto minmax(0, 1fr);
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

// The stacked bar: a 40px button with the card's 8px padding and 1px border around it.
const COMPACT_BAR_HEIGHT = 58;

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
    /* Only ever as tall as the closed bar: the open menu lies over the page, above
       anything the page stacks itself. */
    z-index: 30;
    height: ${COMPACT_BAR_HEIGHT}px;
    margin: 12px 12px 0;

    @media (prefers-reduced-motion: reduce) {
      * {
        animation: none !important;
        transition: none !important;
      }
    }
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
    position: absolute;
    top: 0;
    right: 0;
    left: 0;
    height: auto;
    /* Never taller than the window, less the header (56px) and a margin on both sides;
       the navigation inside scrolls instead. */
    max-height: calc(100vh - 80px);
    max-height: calc(100dvh - 80px);
    padding: ${getCompactSidebarPadding};
    transition: padding ${SIDEBAR_TRANSITION};
    overflow: hidden;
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

  /* One of the menu's own rows (sidebarRow): as far in, so the icons line up, with the
     same corners, colours and hover. */
  .bl-button.bl-button {
    padding: 0 8px;
    border-radius: 8px;
    color: #343c6a;
    background: transparent;
    transition: background-color 120ms ease, color 120ms ease;
  }

  .mantine-Button-section[data-position='left'] svg {
    color: #4f568a;
    transition: color 120ms ease;
  }

  .bl-button.bl-button:hover {
    color: #0075e3;
    background: #e6f4ff;

    svg {
      color: currentColor;
    }
  }

  .bl-button.bl-button:focus-visible {
    outline: 2px solid #0075e3;
    outline-offset: -2px;
  }

  .mantine-Button-inner {
    justify-content: flex-start;
    width: 100%;
  }

  .mantine-Button-section[data-position='left'] {
    margin-right: 14px;
  }

  .mantine-Button-section[data-position='right'] {
    margin-left: auto;
  }

  .mantine-Button-section[data-position='right'] svg {
    transform: rotate(${({ $expanded }) => ($expanded ? '180deg' : '0deg')});
    transition: transform ${SIDEBAR_TRANSITION};
  }
`;

// Stacked, the navigation opens downwards the way the sidebar opens sideways: its one
// grid row grows from nothing to the menu's height while the menu fades in. Closed, it
// is invisible, so nothing in it can be reached with the keyboard.
const NavigationRegion = styled.div`
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-height: 0;
  padding-top: 24px;

  ${COMPACT_MEDIA} {
    display: grid;
    grid-template-rows: ${({ $expanded }) => ($expanded ? '1fr' : '0fr')};
    grid-template-columns: minmax(0, 1fr);
    padding-top: 0;
    visibility: ${({ $expanded }) => ($expanded ? 'visible' : 'hidden')};
    transition:
      grid-template-rows ${SIDEBAR_TRANSITION},
      visibility ${SIDEBAR_TRANSITION};
  }
`;

// No scrollbar while the menu is still growing.
const holdScrollbar = keyframes`
  from, to { overflow-y: hidden; }
`;

const Navigation = styled.nav`
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-height: 0;
  gap: 6px;

  ${COMPACT_MEDIA} {
    /* On a short window the menu scrolls inside the card. */
    overflow-x: hidden;
    overflow-y: ${({ $expanded }) => ($expanded ? 'auto' : 'hidden')};
    overscroll-behavior: contain;
    scrollbar-width: thin;
    opacity: ${({ $expanded }) => ($expanded ? 1 : 0)};
    transition: opacity 150ms ease;
    /* The gap under the bar belongs to the list: were it the region's, it would grow with
       the animation and push every row down as the menu opens. */
    > :first-child {
      margin-top: 8px;
    }

    animation: ${({ $expanded }) => ($expanded ? css`${holdScrollbar} ${SIDEBAR_TRANSITION}` : 'none')};
  }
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
    /* The stacked bar's 12px margins. */
    padding: 18px 12px 12px;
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
      <NavigationRegion id={COMPACT_NAVIGATION_ID} $expanded={expanded}>
        <Navigation $expanded={expanded} aria-label="BehaviorLens navigation">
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
