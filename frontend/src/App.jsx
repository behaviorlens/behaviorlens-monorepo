import React, { useEffect, useMemo } from 'react';
import PropTypes from 'prop-types';
import {
  matchPath, Redirect, Route, Switch, useHistory, useLocation
} from 'react-router-dom';
import BehaviorLensMain from './dashboard';
import { UserContext } from './contexts/UserContext';
import { ProjectContext } from './contexts/ProjectContext';
import { AppHeaderContext } from './contexts/AppHeaderContext';
import SignedOutPages from './auth/SignedOutPages';
import AcceptInvitePage from './auth/AcceptInvitePage';
import AccountMenu from './auth/AccountMenu';
import {
  AUTH_LOADING, AUTH_SIGNED_IN, AUTH_SIGNED_OUT, findProject, pickProject,
  rememberLastProject, useAuthSession
} from './auth/useAuthSession';
import StudyPage from './participant/StudyPage';
import NewProjectPage from './dashboard/project/NewProjectPage';
import ProjectSwitcher from './dashboard/project/ProjectSwitcher';
import BrandLogoNavy from './assets/behaviorlens-logo-navy.svg';
import {
  INVITATION_ROUTE, NEW_PROJECT_PATH, PROJECT_ROUTE, projectPath, sessionPath, STUDY_ROUTE
} from './dashboard/shared/behaviorLensPaths';
import { setActiveProject } from './services/BehaviorLensService';
import { Button, Loader } from './ui';

// The navy header: logo and project switcher on the left, account menu on the
// right. 'page' spans the window; 'session' is the session workspace's, which
// shows the logo without the switcher; 'shell' sits beside the list shell's
// sidebar, which carries the logo, so the logo only shows when that sidebar
// stacks on a narrow window.
const AppHeader = ({
  currentSlug = '', onSignOut, projects, user, variant = 'page'
}) => {
  const history = useHistory();
  return (
    <header className={`standalone-header standalone-header-${variant}`}>
      <div className="standalone-account">
        <a className="standalone-brand" href="/app" aria-label="Open BehaviorLens sessions">
          <img className="standalone-brand-logo" src={BrandLogoNavy} alt="" />
          <span>BehaviorLens</span>
        </a>
        {variant !== 'session' && projects.length > 0 && (
          <ProjectSwitcher
            currentSlug={currentSlug}
            projects={projects}
            onNewProject={() => history.push(NEW_PROJECT_PATH)}
          />
        )}
      </div>
      <AccountMenu user={user} onSignOut={onSignOut} />
    </header>
  );
};

AppHeader.propTypes = {
  currentSlug: PropTypes.string,
  onSignOut: PropTypes.func.isRequired,
  projects: PropTypes.arrayOf(PropTypes.object).isRequired,
  user: PropTypes.shape({ displayName: PropTypes.string, username: PropTypes.string }).isRequired,
  variant: PropTypes.oneOf(['page', 'session', 'shell'])
};

// Everything under /app/p/<slug>. The slug in the URL picks the project: every
// API call and every dashboard link below uses it.
const ProjectScope = ({
  project = null, reloadProjects, renderHeader
}) => {
  // Set while rendering, so the pages' first requests already go to this project.
  setActiveProject(project?.slug || '');

  useEffect(() => {
    if (project?.slug) rememberLastProject(project.slug);
  }, [project?.slug]);

  const projectContext = useMemo(() => ({
    project,
    isOwner: project?.role === 'owner',
    canManageMembers: project?.role === 'owner' || project?.role === 'admin',
    reloadProjects
  }), [project, reloadProjects]);

  if (!project) {
    return (
      <>
        {renderHeader('page')}
        <main className="auth-page">
          <div className="auth-card" role="alert">
            <h1 className="auth-title">Project not found</h1>
            <p className="auth-copy">
              This project does not exist, or you do not belong to it. Ask one of its owners
              for an invitation link.
            </p>
            <Button as="a" href="/app" variant="outline" colorStyle="secondary">
              Go to my projects
            </Button>
          </div>
        </main>
      </>
    );
  }

  return (
    <ProjectContext.Provider value={projectContext}>
      <AppHeaderContext.Provider value={renderHeader}>
        <BehaviorLensMain />
      </AppHeaderContext.Provider>
    </ProjectContext.Provider>
  );
};

ProjectScope.propTypes = {
  project: PropTypes.shape({ slug: PropTypes.string, role: PropTypes.string }),
  reloadProjects: PropTypes.func.isRequired,
  renderHeader: PropTypes.func.isRequired
};

const Dashboard = () => {
  const location = useLocation();
  const isEmbedded = new URLSearchParams(location.search).get('embed') === '1';
  const {
    status, user, projects, register, reload, signIn, signOut
  } = useAuthSession();
  const userContext = useMemo(() => ({
    state: {
      auth: status === AUTH_SIGNED_IN,
      env: 'standalone',
      user: user || {}
    }
  }), [status, user]);

  if (status === AUTH_LOADING) {
    return (
      <main className="auth-page" aria-busy="true">
        <Loader />
      </main>
    );
  }

  if (status === AUTH_SIGNED_OUT) {
    return <SignedOutPages onRegister={register} onSignIn={signIn} />;
  }

  if (status !== AUTH_SIGNED_IN) {
    return (
      <main className="auth-page">
        <div className="auth-card" role="alert">
          <h1 className="auth-title">BehaviorLens could not be reached</h1>
          <p className="auth-copy">The API did not answer. Check that it is running, then try again.</p>
          <Button onClick={reload}>Try again</Button>
        </div>
      </main>
    );
  }

  const renderHeader = (currentSlug, variant = 'page') => (isEmbedded ? null : (
    <AppHeader
      currentSlug={currentSlug}
      projects={projects}
      user={user}
      variant={variant}
      onSignOut={signOut}
    />
  ));
  // Where /app goes: the last project used, the first one, or creating one.
  const home = pickProject(projects);
  const homePath = home ? projectPath(home.slug) : NEW_PROJECT_PATH;

  return (
    <UserContext.Provider value={userContext}>
      <Switch>
        <Route path={INVITATION_ROUTE}>
          {renderHeader('')}
          <AcceptInvitePage username={user.username} onJoined={reload} />
        </Route>
        <Route exact path={NEW_PROJECT_PATH}>
          {renderHeader('')}
          <NewProjectPage hasProjects={projects.length > 0} onCreated={reload} />
        </Route>
        <Redirect exact from="/app/p" to={homePath} />
        <Route
          path={PROJECT_ROUTE}
          render={({ match }) => {
            const project = findProject(projects, match.params.projectRef);
            return (
              <ProjectScope
                key={project?.slug || match.params.projectRef}
                project={project}
                reloadProjects={reload}
                renderHeader={variant => renderHeader(project?.slug || '', variant)}
              />
            );
          }}
        />
        {home && (
          // Links from before projects were in the URL: /app/<session id>.
          <Route
            exact
            path="/app/:sessionId"
            render={({ match }) => (
              <Redirect to={{
                pathname: sessionPath(match.params.sessionId, home.slug),
                search: location.search
              }}
              />
            )}
          />
        )}
        <Redirect to={homePath} />
      </Switch>
    </UserContext.Provider>
  );
};

// Study participants have no account, so their page never asks who is signed in.
const App = () => {
  const { pathname } = useLocation();
  const study = matchPath(pathname, { path: STUDY_ROUTE, exact: true });
  return study ? <StudyPage token={study.params.token} /> : <Dashboard />;
};

export default App;
