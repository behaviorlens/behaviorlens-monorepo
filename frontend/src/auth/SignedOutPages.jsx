import React, { useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import { matchPath, useHistory, useLocation } from 'react-router-dom';
import SignInPage from './SignInPage';
import RegisterPage from './RegisterPage';
import { getInvitation } from '../services/BehaviorLensService';
import { INVITATION_ROUTE } from '../dashboard/shared/behaviorLensPaths';

// When someone opens an invitation link signed out, what it is for: the project and
// who sent it. The link stays in the address bar, so signing in or registering lands
// on it. Null when there is no link or it cannot be read; the forms work either way.
const useInvitation = () => {
  const { pathname } = useLocation();
  const token = matchPath(pathname, { path: INVITATION_ROUTE })?.params.token || '';
  const [invitation, setInvitation] = useState(null);

  useEffect(() => {
    let current = true;
    setInvitation(null);
    if (token) {
      getInvitation(token)
        .then(preview => {
          if (current && preview?.project_name) {
            setInvitation({
              projectName: preview.project_name,
              invitedBy: preview.invited_by || '',
              invitedByAvatar: preview.invited_by_avatar_url || '',
              role: preview.role || ''
            });
          }
        })
        .catch(() => null);
    }
    return () => {
      current = false;
    };
  }, [token]);

  return invitation;
};

// What a signed-out visitor sees on any dashboard URL: sign in, or create an account.
// Someone arriving from an invitation link starts on the register form, since they
// most likely have no account yet; either form switches to the other.
const SignedOutPages = ({ onRegister, onSignIn }) => {
  const location = useLocation();
  const history = useHistory();
  const fromInvitation = Boolean(matchPath(location.pathname, { path: INVITATION_ROUTE }));
  const [registering, setRegistering] = useState(fromInvitation);
  const invitation = useInvitation();
  // "Create account and join" and "Sign in to join" are the choice to join: the
  // invitation page, shown once signed in, joins without asking again.
  const joinAfter = action => credentials => {
    if (fromInvitation) {
      history.replace({ ...location, state: { joinInvitation: true } });
    }
    return action(credentials);
  };

  return registering
    ? <RegisterPage invitation={invitation} onRegister={joinAfter(onRegister)} onShowSignIn={() => setRegistering(false)} />
    : <SignInPage invitation={invitation} onSignIn={joinAfter(onSignIn)} onShowRegister={() => setRegistering(true)} />;
};

SignedOutPages.propTypes = {
  onRegister: PropTypes.func.isRequired,
  onSignIn: PropTypes.func.isRequired
};

export default SignedOutPages;
