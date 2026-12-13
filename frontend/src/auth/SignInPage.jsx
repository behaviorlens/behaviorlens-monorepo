import React, { useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import {
  Alert, Button, FormControl, FormLabel, InputPassword, InputText, UnstyledButton
} from '../ui';
import AuthLayout from './AuthLayout';
import InvitationBanner from './InvitationBanner';
import { INVITATION_SHAPE } from './accountRules';

const MIN_PENDING_MS = 450;

const errorMessage = error => {
  const status = error?.response?.status;
  if (status === 401) return 'Wrong username or password.';
  if (status === 422) return 'Enter your username and password.';
  if (status === 429) return 'Too many attempts. Wait a minute and try again.';
  return 'BehaviorLens could not be reached. Try again.';
};

// Username (or email) and password. onSignIn rejects when they are wrong.
const SignInPage = ({ invitation = null, onShowRegister, onSignIn }) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const pendingTimerRef = useRef(null);

  useEffect(() => () => clearTimeout(pendingTimerRef.current), []);

  const submit = event => {
    event.preventDefault();
    if (pending) return;
    // The button stays enabled: an empty form says what is missing instead.
    if (!username.trim() || !password) {
      setError('Enter your username and password.');
      return;
    }
    const startedAt = Date.now();
    setPending(true);
    setError('');
    clearTimeout(pendingTimerRef.current);
    Promise.resolve(onSignIn({ username: username.trim(), password }))
      .catch(signInError => {
        const message = errorMessage(signInError);
        const remaining = MIN_PENDING_MS - (Date.now() - startedAt);
        const finish = () => {
          setError(message);
          setPending(false);
        };
        if (remaining > 0) {
          pendingTimerRef.current = setTimeout(finish, remaining);
        } else {
          finish();
        }
      });
  };

  return (
    <AuthLayout>
      <form className="auth-card" onSubmit={submit} aria-labelledby="auth-title" noValidate>
        {invitation && (
          <InvitationBanner
            projectName={invitation.projectName}
            invitedBy={invitation.invitedBy}
            invitedByAvatar={invitation.invitedByAvatar}
            role={invitation.role}
          />
        )}
        <div className="auth-heading">
          <h1 id="auth-title" className="auth-title">
            {invitation ? `Sign in to join ${invitation.projectName}` : 'Welcome back'}
          </h1>
          <p className="auth-copy">See how people really use your site.</p>
        </div>
        {error && <Alert colorStyle="error" compact role="alert" description={error} />}
        <FormControl id="auth-username" required>
          <FormLabel>Username or email</FormLabel>
          <InputText
            name="username"
            autoComplete="username"
            autoCapitalize="none"
            autoFocus
            value={username}
            onChange={event => setUsername(event.target.value)}
          />
        </FormControl>
        <FormControl id="auth-password" required>
          <FormLabel>Password</FormLabel>
          <InputPassword
            name="password"
            autoComplete="current-password"
            value={password}
            onChange={event => setPassword(event.target.value)}
          />
        </FormControl>
        <Button type="submit" className="auth-submit" fullWidth loader={pending} loaderText="Signing in">
          Sign in
        </Button>
        <p className="auth-copy auth-switch">
          New to BehaviorLens?{' '}
          <UnstyledButton className="auth-link" onClick={onShowRegister}>Create an account</UnstyledButton>
        </p>
      </form>
    </AuthLayout>
  );
};

SignInPage.propTypes = {
  invitation: INVITATION_SHAPE,
  onShowRegister: PropTypes.func.isRequired,
  onSignIn: PropTypes.func.isRequired
};

export default SignInPage;
