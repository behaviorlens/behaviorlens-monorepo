import React, { useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import {
  Alert, ConfirmationDialog, FormControl, FormLabel, InputText
} from '../../ui';
import { deleteProject } from '../../services/BehaviorLensService';
import { DASHBOARD_HOME_PATH } from '../shared/behaviorLensPaths';
import { DeleteConfirmField } from './ScBehaviorLensProject';
import { apiErrorMessage } from './projectHelpers';

// Confirms deleting the project, which cannot be undone: the owner types its name
// first. After deleting, a full page load opens another of the user's projects.
const DeleteProjectDialog = ({ isOpen, onCancel, projectName }) => {
  const [typedName, setTypedName] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');
  const nameMatches = typedName.trim() === projectName;

  useEffect(() => {
    if (!isOpen) return;
    setTypedName('');
    setError('');
  }, [isOpen]);

  const confirmDelete = () => {
    if (!nameMatches || deleting) return;
    setDeleting(true);
    setError('');
    deleteProject(typedName.trim())
      .then(() => window.location.assign(DASHBOARD_HOME_PATH))
      .catch(deleteError => {
        setError(apiErrorMessage(deleteError, 'The project could not be deleted. Try again.'));
        setDeleting(false);
      });
  };

  return (
    <ConfirmationDialog
      isOpen={isOpen}
      title={`Delete ${projectName}?`}
      description="This deletes the project for everyone: its sessions and recordings, notes, reviews, Saved Filters and invitations. It cannot be undone."
      content={(
        <DeleteConfirmField>
          {error && <Alert colorStyle="error" compact role="alert" description={error} />}
          <FormControl id="delete-project-name">
            <FormLabel>{`Type ${projectName} to confirm`}</FormLabel>
            <InputText
              autoComplete="off"
              spellCheck={false}
              value={typedName}
              disabled={deleting}
              onChange={event => setTypedName(event.target.value)}
              onKeyDown={event => {
                if (event.key === 'Enter') confirmDelete();
              }}
            />
          </FormControl>
        </DeleteConfirmField>
      )}
      confirmText="Delete project"
      confirmLoadingText="Deleting"
      confirmButtonProps={{ colorStyle: 'error', variant: 'outline', disabled: !nameMatches }}
      isConfirming={deleting}
      onCancel={onCancel}
      onConfirm={confirmDelete}
    />
  );
};

DeleteProjectDialog.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  onCancel: PropTypes.func.isRequired,
  projectName: PropTypes.string.isRequired
};

export default DeleteProjectDialog;
