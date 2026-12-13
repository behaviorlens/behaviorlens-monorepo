import React from 'react';
import PropTypes from 'prop-types';
import { Avatar } from '../ui';
import { projectRoleWithArticle } from '../contexts/ProjectContext';

const initialsOf = name => name
  .trim()
  .split(/\s+/u)
  .slice(0, 2)
  .map(part => part.charAt(0).toUpperCase())
  .join('');

// "Ada Lovelace invited you to Demo Shop as a member", above a form opened from an invitation link.
const InvitationBanner = ({
  invitedBy = '', invitedByAvatar = '', projectName, role = ''
}) => {
  const roleLabel = projectRoleWithArticle(role);
  return (
    <div className="auth-invitation" role="note">
      {invitedBy && (
        <Avatar
          size="x-small"
          img={invitedByAvatar || undefined}
          initials={initialsOf(invitedBy)}
          className="auth-invitation-avatar"
        />
      )}
      <p className="auth-invitation-text">
        {invitedBy ? <strong>{invitedBy}</strong> : 'You were'}
        {invitedBy ? ' invited you to ' : ' invited to '}
        <strong className="auth-invitation-project">{projectName}</strong>
        {roleLabel ? ` as ${roleLabel}` : ''}
      </p>
    </div>
  );
};

InvitationBanner.propTypes = {
  invitedBy: PropTypes.string,
  invitedByAvatar: PropTypes.string,
  projectName: PropTypes.string.isRequired,
  role: PropTypes.string
};

export default InvitationBanner;
