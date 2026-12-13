import React, { useState } from 'react';
import PropTypes from 'prop-types';
import {
  Alert, Button, FormControl, FormHelperText, FormLabel, InputPassword, InputText, UnstyledButton
} from '../ui';
import AuthLayout from './AuthLayout';
import InvitationBanner from './InvitationBanner';
import { INVITATION_SHAPE, MIN_PASSWORD_LENGTH, validateAccount } from './accountRules';

const errorMessage = error => {
  const status = error?.response?.status;
  const code = error?.response?.data?.errorCode;
  if (code === 'USERNAME_TAKEN') return 'That username is taken. Choose another.';
  if (code === 'EMAIL_TAKEN') return 'An account with that email already exists.';
  if (status === 422) return 'Check the fields and try again.';
  if (status === 429) return 'Too many attempts. Wait a minute and try again.';
  return 'BehaviorLens could not be reached. Try again.';
};

// Creates an account and signs it in. onRegister rejects with the API's error.
const RegisterPage = ({ invitation = null, onRegister, onShowSignIn }) => {
  const [account, setAccount] = useState({
    displayName: '', username: '', email: '', password: ''
  });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [emailTaken, setEmailTaken] = useState(false);

  const setField = field => event => {
    const { value } = event.target;
    setAccount(current => ({ ...current, [field]: value }));
  };

  const submit = event => {
    event.preventDefault();
    if (pending) return;
    const problem = validateAccount(account);
    if (problem) {
      setError(problem);
      setEmailTaken(false);
      return;
    }
    setPending(true);
    setError('');
    setEmailTaken(false);
    Promise.resolve(onRegister({
      displayName: account.displayName.trim(),
      username: account.username.trim(),
      email: account.email.trim(),
      password: account.password
    })).catch(registerError => {
      setError(errorMessage(registerError));
      setEmailTaken(registerError?.response?.data?.errorCode === 'EMAIL_TAKEN');
      setPending(false);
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
            {invitation ? `Join ${invitation.projectName}` : 'Create your account'}
          </h1>
          <p className="auth-copy">
            {invitation ? 'Create your account to start reviewing.' : 'Record, replay and review visits with your team.'}
          </p>
        </div>
        {error && (
          <Alert colorStyle="error" compact role="alert" description={error}>
            {emailTaken && (
              <>
                {' '}
                <UnstyledButton className="auth-link" onClick={onShowSignIn}>
                  Sign in instead
                </UnstyledButton>
                .
              </>
            )}
          </Alert>
        )}
        <FormControl id="register-name" required>
          <FormLabel>Name</FormLabel>
          <InputText
            name="name"
            autoComplete="name"
            autoFocus
            value={account.displayName}
            onChange={setField('displayName')}
          />
        </FormControl>
        <FormControl id="register-username" required>
          <FormLabel>Username</FormLabel>
          <InputText
            name="username"
            autoComplete="username"
            autoCapitalize="none"
            aria-describedby="register-username-helper"
            value={account.username}
            onChange={setField('username')}
          />
          <FormHelperText>Teammates mention you by it. It cannot be changed later.</FormHelperText>
        </FormControl>
        <FormControl id="register-email" required>
          <FormLabel>Email</FormLabel>
          <InputText
            name="email"
            type="email"
            autoComplete="email"
            value={account.email}
            onChange={setField('email')}
          />
        </FormControl>
        <FormControl id="register-password" required>
          <FormLabel>Password</FormLabel>
          <InputPassword
            name="password"
            autoComplete="new-password"
            aria-describedby="register-password-helper"
            value={account.password}
            onChange={setField('password')}
          />
          <FormHelperText>{`At least ${MIN_PASSWORD_LENGTH} characters.`}</FormHelperText>
        </FormControl>
        <Button type="submit" className="auth-submit" fullWidth loader={pending} loaderText="Creating account">
          {invitation ? 'Create account and join' : 'Create account'}
        </Button>
        <p className="auth-copy auth-switch">
          Already have an account?{' '}
          <UnstyledButton className="auth-link" onClick={onShowSignIn}>Sign in</UnstyledButton>
        </p>
      </form>
    </AuthLayout>
  );
};

RegisterPage.propTypes = {
  invitation: INVITATION_SHAPE,
  onRegister: PropTypes.func.isRequired,
  onShowSignIn: PropTypes.func.isRequired
};

export default RegisterPage;
