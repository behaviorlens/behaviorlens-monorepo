import React, { useState } from 'react';
import PropTypes from 'prop-types';
import {
  Alert, Button, FormControl, FormHelperText, FormLabel, InputPassword, InputText, UnstyledButton
} from '../ui';
import AuthLayout from './AuthLayout';
import InvitationBanner from './InvitationBanner';
import { INVITATION_SHAPE, validateAccount } from './accountRules';

// The API's errors about one field: shown under it instead of in the alert.
const FIELD_PROBLEMS = {
  EMAIL_TAKEN: { email: 'An account with that email already exists.' },
  USERNAME_TAKEN: { username: 'That username is taken. Choose another.' }
};

const errorMessage = error => {
  const status = error?.response?.status;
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
  // Messages by field, each shown under its own; editing a field clears its message.
  const [problems, setProblems] = useState({});
  const [emailTaken, setEmailTaken] = useState(false);

  const setField = field => event => {
    const { value } = event.target;
    setAccount(current => ({ ...current, [field]: value }));
    setProblems(current => ({ ...current, [field]: '' }));
  };

  const submit = event => {
    event.preventDefault();
    if (pending) return;
    const found = validateAccount(account);
    setProblems(found);
    setEmailTaken(false);
    setError('');
    if (Object.keys(found).length > 0) return;
    setPending(true);
    Promise.resolve(onRegister({
      displayName: account.displayName.trim(),
      username: account.username.trim(),
      email: account.email.trim(),
      password: account.password
    })).catch(registerError => {
      const code = registerError?.response?.data?.errorCode;
      const taken = FIELD_PROBLEMS[code];
      if (taken) setProblems(taken);
      else setError(errorMessage(registerError));
      setEmailTaken(code === 'EMAIL_TAKEN');
      setPending(false);
    });
  };

  const controlProps = field => ({ colorStyle: problems[field] ? 'error' : undefined });
  const inputProps = (field, id) => ({
    'aria-invalid': Boolean(problems[field]),
    'aria-describedby': problems[field] ? `${id}-helper` : undefined,
    value: account[field],
    onChange: setField(field)
  });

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
        {error && <Alert colorStyle="error" compact role="alert" description={error} />}
        <FormControl id="register-name" required {...controlProps('displayName')}>
          <FormLabel>Name</FormLabel>
          <InputText
            name="name"
            autoComplete="name"
            autoFocus
            {...inputProps('displayName', 'register-name')}
          />
          {problems.displayName && <FormHelperText role="alert">{problems.displayName}</FormHelperText>}
        </FormControl>
        <FormControl id="register-username" required {...controlProps('username')}>
          <FormLabel>Username</FormLabel>
          <InputText
            name="username"
            autoComplete="username"
            autoCapitalize="none"
            {...inputProps('username', 'register-username')}
          />
          {problems.username && <FormHelperText role="alert">{problems.username}</FormHelperText>}
        </FormControl>
        <FormControl id="register-email" required {...controlProps('email')}>
          <FormLabel>Email</FormLabel>
          <InputText
            name="email"
            type="email"
            autoComplete="email"
            {...inputProps('email', 'register-email')}
          />
          {problems.email && (
            <FormHelperText role="alert">
              {problems.email}
              {emailTaken && (
                <>
                  {' '}
                  <UnstyledButton className="auth-link" onClick={onShowSignIn}>Sign in instead</UnstyledButton>.
                </>
              )}
            </FormHelperText>
          )}
        </FormControl>
        <FormControl id="register-password" required {...controlProps('password')}>
          <FormLabel>Password</FormLabel>
          <InputPassword
            name="password"
            autoComplete="new-password"
            {...inputProps('password', 'register-password')}
          />
          {problems.password && <FormHelperText role="alert">{problems.password}</FormHelperText>}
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
