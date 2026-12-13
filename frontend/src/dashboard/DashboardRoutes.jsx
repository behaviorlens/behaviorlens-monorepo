import React, { useContext } from 'react';
import { Route, Switch, useLocation } from 'react-router-dom';
import SessionListPage from './sessions/SessionListPage';
import SessionDetailPage from './workspace/SessionDetailPage';
import SharedWithMePage from './notes/SharedWithMePage';
import ProjectSettingsPage from './project/ProjectSettingsPage';
import ProjectMembersPage from './project/ProjectMembersPage';
import BehaviorLensShell from './BehaviorLensShell';
import { AppHeaderContext } from '../contexts/AppHeaderContext';
import { BehaviorLensSavedFiltersProvider } from './saved-filters/BehaviorLensSavedFiltersContext';
import {
  MENTIONS_AND_NOTES_ROUTE,
  mentionsAndNotesPath,
  PROJECT_MEMBERS_ROUTE,
  PROJECT_SETTINGS_ROUTE,
  projectMembersPath,
  projectSettingsPath,
  SESSION_DETAIL_ROUTE,
  SESSION_LIST_ROUTE
} from './shared/behaviorLensPaths';

// Pages inside the list shell. Named routes come before the session-id route.
const SHELL_ROUTES = [
  SESSION_LIST_ROUTE, MENTIONS_AND_NOTES_ROUTE, PROJECT_SETTINGS_ROUTE, PROJECT_MEMBERS_ROUTE
];

const shellTitle = pathname => {
  if (pathname === mentionsAndNotesPath()) return 'Mentions & Notes';
  if (pathname === projectSettingsPath()) return 'Project Settings';
  if (pathname === projectMembersPath()) return 'Members';
  return 'Sessions';
};

const BehaviorLensShellRoutes = () => {
  const { pathname } = useLocation();
  const title = shellTitle(pathname);

  return (
    <BehaviorLensSavedFiltersProvider>
      <BehaviorLensShell
        flushPage={title === 'Mentions & Notes'}
        title={title}
        useSelectedSavedFilterTitle={title === 'Sessions'}
      >
        <Switch>
          <Route exact path={SESSION_LIST_ROUTE} component={SessionListPage} />
          <Route exact path={MENTIONS_AND_NOTES_ROUTE} component={SharedWithMePage} />
          <Route exact path={PROJECT_SETTINGS_ROUTE} component={ProjectSettingsPage} />
          <Route exact path={PROJECT_MEMBERS_ROUTE} component={ProjectMembersPage} />
        </Switch>
      </BehaviorLensShell>
    </BehaviorLensSavedFiltersProvider>
  );
};

// The session workspace has no sidebar, so the header keeps the full width on top.
const SessionDetailRoute = () => {
  const renderHeader = useContext(AppHeaderContext);
  return (
    <>
      {renderHeader('session')}
      <SessionDetailPage />
    </>
  );
};

const DashboardRoutes = () => {
  return (
    <Switch>
      <Route exact path={SHELL_ROUTES} component={BehaviorLensShellRoutes} />
      <Route path={SESSION_DETAIL_ROUTE} component={SessionDetailRoute} />
    </Switch>
  );
};

export default DashboardRoutes;
