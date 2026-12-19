import React, { useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import { Alert, ConfirmationDialog } from '../../ui';
import { removeProjectMember } from '../../services/BehaviorLensService';
import { DASHBOARD_HOME_PATH } from '../shared/behaviorLensPaths';
import { apiErrorMessage } from './projectHelpers';

// Confirms leaving the project. Admins and members can leave; the owner deletes the
// project instead. After leaving, a full page load opens another of the user's projects.
const LeaveProjectDialog = ({
  isOpen, onCancel, projectName, username
}) => {
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (isOpen) setError('');
  }, [isOpen]);

  const leave = () => {
    setLeaving(true);
    setError('');
    removeProjectMember(username)
      .then(() => window.location.assign(DASHBOARD_HOME_PATH))
      .catch(leaveError => {
        setError(apiErrorMessage(leaveError, 'You could not leave the project. Try again.'));
        setLeaving(false);
      });
  };

  return (
    <ConfirmationDialog
      isOpen={isOpen}
      title={`Leave ${projectName}?`}
      description="You lose access to this project until someone invites you again."
      content={error ? <Alert colorStyle="error" compact role="alert" description={error} /> : null}
      confirmText="Leave project"
      confirmLoadingText="Leaving"
      confirmButtonProps={{ colorStyle: 'error', variant: 'outline' }}
      isConfirming={leaving}
      onCancel={onCancel}
      onConfirm={leave}
    />
  );
};

LeaveProjectDialog.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  onCancel: PropTypes.func.isRequired,
  projectName: PropTypes.string.isRequired,
  username: PropTypes.string.isRequired
};

export default LeaveProjectDialog;
