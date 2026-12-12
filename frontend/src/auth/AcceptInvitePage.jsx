import React, { useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import { useHistory, useParams } from 'react-router-dom';
import { Alert, Button, Loader } from '../ui';
import { acceptInvitation, getInvitation } from '../services/BehaviorLensService';
import { projectPath } from '../dashboard/shared/behaviorLensPaths';
import InvitationBanner from './InvitationBanner';

const LOADING = 'loading';
const READY = 'ready';
const INVALID = 'invalid';

// Shown to a signed-in user who opened an invitation link. Joining is a button
// press, never automatic: the link may have been opened by mistake.
const AcceptInvitePage = ({ onJoined, username }) => {
  const { token } = useParams();
  const history = useHistory();
  const [state, setState] = useState({ status: LOADING, invitation: null });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let current = true;
    setState({ status: LOADING, invitation: null });
    getInvitation(token)
      .then(invitation => {
        if (current) setState({ status: READY, invitation });
      })
      .catch(() => {
        if (current) setState({ status: INVALID, invitation: null });
      });
    return () => {
      current = false;
    };
  }, [token]);

  const join = () => {
    if (pending) return;
    setPending(true);
    setError('');
    acceptInvitation(token)
      .then(accepted => Promise.resolve(onJoined()).then(() => {
        history.replace(projectPath(accepted.project.slug));
      }))
      .catch(joinError => {
        setPending(false);
        if (joinError?.response?.status === 404) {
          setState({ status: INVALID, invitation: null });
        } else {
          setError('The invitation could not be accepted. Try again.');
        }
      });
  };

  if (state.status === LOADING) {
    return (
      <main className="auth-page" aria-busy="true">
        <Loader />
      </main>
    );
  }

  if (state.status === INVALID) {
    return (
      <main className="auth-page">
        <div className="auth-card" role="alert">
          <h1 className="auth-title">This invitation is not valid any more</h1>
          <p className="auth-copy">
            It was already used, or it expired. Ask a project owner for a new link.
          </p>
          <Button variant="outline" colorStyle="secondary" onClick={() => history.replace('/app')}>
            Go to my projects
          </Button>
        </div>
      </main>
    );
  }

  const { invited_by: invitedBy, project_name: projectName, role } = state.invitation;
  return (
    <main className="auth-page">
      <div className="auth-card">
        <InvitationBanner projectName={projectName} invitedBy={invitedBy || ''} />
        <div className="auth-heading">
          <h1 className="auth-title">{`Join ${projectName}`}</h1>
          <p className="auth-copy">
            {`You are signed in as ${username}. Joining adds you to ${projectName} as ${role === 'owner' ? 'an owner' : 'a member'}.`}
          </p>
        </div>
        {error && <Alert colorStyle="error" compact role="alert" description={error} />}
        <Button className="auth-submit" fullWidth loader={pending} loaderText="Joining" onClick={join}>
          {`Join ${projectName}`}
        </Button>
      </div>
    </main>
  );
};

AcceptInvitePage.propTypes = {
  // Reads the user's projects again; resolves when they include the new one.
  onJoined: PropTypes.func.isRequired,
  username: PropTypes.string.isRequired
};

export default AcceptInvitePage;
