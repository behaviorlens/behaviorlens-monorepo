import React, {
  useCallback, useContext, useEffect, useState
} from 'react';
import {
  Alert, Avatar, Button, ConfirmationDialog, FormControl, FormLabel, InputText, Loader,
  Notification, SegmentedControl, Tag
} from '../../ui';
import { IconCopyFilled } from '../../ui/icons';
import { ProjectContext } from '../../contexts/ProjectContext';
import { UserContext } from '../../contexts/UserContext';
import {
  createInvitation, listProjectMembers, removeProjectMember
} from '../../services/BehaviorLensService';
import { invitationPath } from '../shared/behaviorLensPaths';
import {
  MemberIdentity, MemberList, MemberRow, ProjectActions, ProjectCard, ProjectCardTitle,
  ProjectCopy, ProjectForm, ProjectPage
} from './ScBehaviorLensProject';
import { apiErrorMessage, copyText, initialsOf } from './projectHelpers';

const ROLE_OPTIONS = [
  { id: 'member', value: 'member', text: 'Member' },
  { id: 'owner', value: 'owner', text: 'Owner' }
];

const formatDay = value => {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
};

// Who belongs to the project. Owners invite people with a single-use link and
// can remove members; members see the list.
const ProjectMembersPage = () => {
  const { isOwner, project } = useContext(ProjectContext);
  const { state: userState } = useContext(UserContext);
  const currentUsername = userState?.user?.username || '';
  const [members, setMembers] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [inviteRole, setInviteRole] = useState('member');
  const [inviting, setInviting] = useState(false);
  const [invitation, setInvitation] = useState(null);
  const [inviteError, setInviteError] = useState('');
  const [memberToRemove, setMemberToRemove] = useState(null);
  const [removing, setRemoving] = useState(false);

  const load = useCallback(() => {
    setLoadError('');
    return listProjectMembers()
      .then(setMembers)
      .catch(() => setLoadError('The members could not be loaded.'));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const invite = event => {
    event.preventDefault();
    if (inviting) return;
    setInviting(true);
    setInviteError('');
    createInvitation(inviteRole)
      .then(created => setInvitation({
        role: created.role,
        expires: formatDay(created.expires_at),
        url: `${window.location.origin}${invitationPath(created.token)}`
      }))
      .catch(error => setInviteError(apiErrorMessage(error, 'The invitation could not be created. Try again.')))
      .then(() => setInviting(false));
  };

  const copyInvitation = () => copyText(invitation.url)
    .then(copied => Notification.show(copied
      ? { description: 'Invitation link copied.', colorStyle: 'success' }
      : { description: 'Copying is not available in this browser. Select the link instead.', colorStyle: 'error' }))
    .catch(() => Notification.show({ description: 'The link could not be copied.', colorStyle: 'error' }));

  const remove = () => {
    setRemoving(true);
    removeProjectMember(memberToRemove.username)
      .then(() => {
        Notification.show({
          description: `${memberToRemove.displayName} was removed from ${project.name}.`,
          colorStyle: 'success'
        });
        if (memberToRemove.username === currentUsername) {
          // You left: this project is no longer yours to see.
          window.location.assign('/app');
          return null;
        }
        return load();
      })
      .catch(error => Notification.show({
        description: apiErrorMessage(error, 'The member could not be removed. Try again.'),
        colorStyle: 'error'
      }))
      .then(() => {
        setRemoving(false);
        setMemberToRemove(null);
      });
  };

  return (
    <ProjectPage>
      {isOwner && (
        <ProjectCard aria-labelledby="project-invite-title">
          <ProjectCardTitle id="project-invite-title">Invite someone</ProjectCardTitle>
          <ProjectCopy>
            Create a link and send it yourself. It works once, for whoever opens it first and signs
            in or creates an account.
          </ProjectCopy>
          <ProjectForm onSubmit={invite}>
            {inviteError && <Alert colorStyle="error" compact role="alert" description={inviteError} />}
            <ProjectActions>
              <SegmentedControl
                name="invite-role"
                aria-label="Role for the invited person"
                options={ROLE_OPTIONS}
                selected={inviteRole}
                onChange={setInviteRole}
              />
              <Button type="submit" loader={inviting} loaderText="Creating link">
                Create invitation link
              </Button>
            </ProjectActions>
            {invitation && (
              <FormControl id="project-invitation-link">
                <FormLabel>
                  {`Link for one ${invitation.role}${invitation.expires ? `, valid until ${invitation.expires}` : ''}`}
                </FormLabel>
                <ProjectActions>
                  <InputText
                    readOnly
                    value={invitation.url}
                    style={{ flex: '1 1 320px' }}
                    onFocus={event => event.target.select()}
                  />
                  <Button
                    variant="outline"
                    colorStyle="secondary"
                    startIcon={IconCopyFilled}
                    onClick={copyInvitation}
                  >
                    Copy link
                  </Button>
                </ProjectActions>
              </FormControl>
            )}
          </ProjectForm>
        </ProjectCard>
      )}

      <ProjectCard aria-labelledby="project-members-title">
        <ProjectCardTitle id="project-members-title">
          {members ? `Members (${members.length})` : 'Members'}
        </ProjectCardTitle>
        {!isOwner && <ProjectCopy>Project owners invite and remove members.</ProjectCopy>}
        {loadError && (
          <>
            <Alert colorStyle="error" role="alert" description={loadError} />
            <ProjectActions>
              <Button variant="outline" colorStyle="secondary" onClick={load}>Try again</Button>
            </ProjectActions>
          </>
        )}
        {!members && !loadError && <Loader />}
        {members && (
          <MemberList>
            {members.map(member => (
              <MemberRow key={member.username} data-testid={`project-member-${member.username}`}>
                <Avatar size="small" img={member.avatarUrl} initials={initialsOf(member.displayName)} />
                <MemberIdentity>
                  <span>
                    {member.displayName}
                    {member.username === currentUsername ? ' (you)' : ''}
                  </span>
                  <span>{`@${member.username} · ${member.email}`}</span>
                </MemberIdentity>
                <Tag size="small" colorStyle={member.role === 'owner' ? 'blue' : 'gray'}>
                  {member.role === 'owner' ? 'Owner' : 'Member'}
                </Tag>
                {isOwner && (
                  <Button
                    size="small"
                    variant="ghost"
                    colorStyle="error"
                    aria-label={`Remove ${member.displayName}`}
                    onClick={() => setMemberToRemove(member)}
                  >
                    Remove
                  </Button>
                )}
              </MemberRow>
            ))}
          </MemberList>
        )}
      </ProjectCard>

      <ConfirmationDialog
        isOpen={Boolean(memberToRemove)}
        title={memberToRemove?.username === currentUsername
          ? `Leave ${project?.name}?`
          : `Remove ${memberToRemove?.displayName}?`}
        description={memberToRemove?.username === currentUsername
          ? 'You will lose access to this project until an owner invites you again.'
          : 'They lose access to this project at once.'}
        confirmText={memberToRemove?.username === currentUsername ? 'Leave project' : 'Remove member'}
        confirmLoadingText="Removing"
        confirmButtonProps={{ colorStyle: 'error' }}
        isConfirming={removing}
        onCancel={() => setMemberToRemove(null)}
        onConfirm={remove}
      />
    </ProjectPage>
  );
};

export default ProjectMembersPage;
