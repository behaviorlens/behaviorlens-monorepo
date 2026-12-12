import React from 'react';
import PropTypes from 'prop-types';
import { Avatar } from '../ui';

const initialsOf = name => name
  .trim()
  .split(/\s+/u)
  .slice(0, 2)
  .map(part => part.charAt(0).toUpperCase())
  .join('');

// "Ada Lovelace invited you to Demo Shop", above a form opened from an invitation link.
const InvitationBanner = ({ invitedBy = '', projectName }) => (
  <div className="auth-invitation" role="note">
    {invitedBy && <Avatar size="x-small" initials={initialsOf(invitedBy)} className="auth-invitation-avatar" />}
    <p className="auth-invitation-text">
      {invitedBy ? <strong>{invitedBy}</strong> : 'You were'}
      {invitedBy ? ' invited you to ' : ' invited to '}
      <strong className="auth-invitation-project">{projectName}</strong>
    </p>
  </div>
);

InvitationBanner.propTypes = {
  invitedBy: PropTypes.string,
  projectName: PropTypes.string.isRequired
};

export default InvitationBanner;
