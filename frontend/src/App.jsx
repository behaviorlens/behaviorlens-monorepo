import React, { useEffect, useMemo } from 'react';
import PropTypes from 'prop-types';
import {
  Redirect, Route, Switch, useHistory, useLocation
} from 'react-router-dom';
import BehaviorLensMain from './dashboard';
import { UserContext } from './contexts/UserContext';
import { ProjectContext } from './contexts/ProjectContext';
import SignedOutPages from './auth/SignedOutPages';
import AcceptInvitePage from './auth/AcceptInvitePage';
import {
  AUTH_LOADING, AUTH_SIGNED_IN, AUTH_SIGNED_OUT, findProject, pickProject,
  rememberLastProject, useAuthSession
} from './auth/useAuthSession';
import NewProjectPage from './dashboard/project/NewProjectPage';
import ProjectSwitcher from './dashboard/project/ProjectSwitcher';
import {
  INVITATION_ROUTE, NEW_PROJECT_PATH, PROJECT_ROUTE, projectPath, sessionPath
} from './dashboard/shared/behaviorLensPaths';
import { setActiveProject } from './services/BehaviorLensService';
import { Button, Loader } from './ui';

// White on the navy header; the ghost button's own color is the brand blue.
const SIGN_OUT_STYLE = { '--button-color': '#ffffff', '--button-hover': 'rgba(255, 255, 255, 0.14)' };

const AppHeader = ({
  currentSlug = '', onSignOut, projects, user
}) => {
  const history = useHistory();
  return (
    <header className="standalone-header">
      <div className="standalone-account">
        <a className="standalone-brand" href="/app" aria-label="Open BehaviorLens sessions">
          BehaviorLens
        </a>
        {projects.length > 0 && (
          <ProjectSwitcher
            currentSlug={currentSlug}
            projects={projects}
            onNewProject={() => history.push(NEW_PROJECT_PATH)}
          />
        )}
      </div>
      <div className="standalone-account">
        <span className="standalone-user">{user.displayName}</span>
        <Button size="small" variant="ghost" style={SIGN_OUT_STYLE} onClick={onSignOut}>
          Sign out
        </Button>
      </div>
    </header>
  );
};

AppHeader.propTypes = {
  currentSlug: PropTypes.string,
  onSignOut: PropTypes.func.isRequired,
  projects: PropTypes.arrayOf(PropTypes.object).isRequired,
  user: PropTypes.shape({ displayName: PropTypes.string }).isRequired
};

// Everything under /app/p/<slug>. The slug in the URL picks the project: every
// API call and every dashboard link below uses it.
const ProjectScope = ({
  header, project = null, reloadProjects
}) => {
  // Set while rendering, so the pages' first requests already go to this project.
  setActiveProject(project?.slug || '');

  useEffect(() => {
    if (project?.slug) rememberLastProject(project.slug);
  }, [project?.slug]);

  const projectContext = useMemo(() => ({
    project, isOwner: project?.role === 'owner', reloadProjects
  }), [project, reloadProjects]);

  if (!project) {
    return (
      <>
        {header}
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
      {header}
      <BehaviorLensMain />
    </ProjectContext.Provider>
  );
};

ProjectScope.propTypes = {
  header: PropTypes.node,
  project: PropTypes.shape({ slug: PropTypes.string, role: PropTypes.string }),
  reloadProjects: PropTypes.func.isRequired
};

const App = () => {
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

  const renderHeader = currentSlug => !isEmbedded && (
    <AppHeader currentSlug={currentSlug} projects={projects} user={user} onSignOut={signOut} />
  );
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
                header={renderHeader(project?.slug || '')}
                project={project}
                reloadProjects={reload}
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

export default App;
