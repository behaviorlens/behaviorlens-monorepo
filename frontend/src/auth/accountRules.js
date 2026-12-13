import PropTypes from 'prop-types';

// The account rules the API enforces, checked in the form first.
export const USERNAME_PATTERN = /^[A-Za-z0-9_-]{3,32}$/;
export const MIN_PASSWORD_LENGTH = 8;

// What is wrong with the account as typed, or '' when it can be sent.
export const validateAccount = ({
  displayName, email, password, username
}) => {
  if (!displayName.trim()) return 'Enter your name.';
  if (!USERNAME_PATTERN.test(username.trim())) {
    return 'Usernames are 3 to 32 letters, digits, hyphens or underscores.';
  }
  if (!/^[^@\s]+@[^@\s]+$/.test(email.trim())) return 'Enter a valid email address.';
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `Use a password of at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  return '';
};

// An invitation link's preview as the signed-out pages use it.
export const INVITATION_SHAPE = PropTypes.shape({
  projectName: PropTypes.string.isRequired,
  invitedBy: PropTypes.string,
  role: PropTypes.string
});
