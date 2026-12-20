import React, {
  useCallback, useContext, useEffect, useMemo, useRef, useState
} from 'react';
import {
  Alert, Avatar, Button, ConfirmationDialog, FormControl, FormHelperText, CenteredLoader,
  DropdownOption
} from '../../ui';
import { IconCheck, IconCopyFilled } from '../../ui/icons';
import { SelectorCopyIcon } from '../page-insights/ScBehaviorLensPageInsights';
import { PROJECT_ROLE_LABELS, ProjectContext } from '../../contexts/ProjectContext';
import { UserContext } from '../../contexts/UserContext';
import {
  createInvitation, listProjectMembers, removeProjectMember, setProjectMemberRole
} from '../../services/BehaviorLensService';
import { invitationPath } from '../shared/behaviorLensPaths';
import {
  CopyFailedNote, InvitationLinkBox, InviteRoleSwitch, MemberAction, MemberButtonSlot, MemberIdentity, MemberList, MemberRoleSelect, MemberRoleTag, MemberRow,
  ProjectActions, ProjectCard,
  ProjectCardTitle, ProjectCopy, ProjectForm, ProjectPage
} from './ScBehaviorLensProject';
import { apiErrorMessage, initialsOf } from './projectHelpers';
import { COPY_FEEDBACK_MS, copyToClipboard } from '../../lib/clipboard';
import LeaveProjectDialog from './LeaveProjectDialog';

// How long Copy link shows its check mark, as on Project Settings.

// The owner invites admins and members; admins invite members only.
const ROLE_OPTIONS = [
  { id: 'member', value: 'member', text: 'Member' },
  { id: 'admin', value: 'admin', text: 'Admin' }
];

const ROLE_TAG_COLORS = { owner: 'blue', admin: 'green', member: 'gray' };

const formatDay = value => {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
};

// Who belongs to the project. The owner and admins invite people with a single-use
// link. The owner removes anyone else and makes people admins or members; admins
// remove members. Admins and members can leave; the owner deletes the project instead.
const ProjectMembersPage = () => {
  const { canManageMembers, isOwner, project } = useContext(ProjectContext);
  const { state: userState } = useContext(UserContext);
  const currentUsername = userState?.user?.username || '';
  const [members, setMembers] = useState(null);
  const [linkCopied, setLinkCopied] = useState(false);
  const [linkCopyFailed, setLinkCopyFailed] = useState(false);
  const copyTimerRef = useRef(null);
  const [loadError, setLoadError] = useState('');
  const [inviteRole, setInviteRole] = useState('member');
  const [inviting, setInviting] = useState(false);
  const [invitation, setInvitation] = useState(null);
  const [inviteError, setInviteError] = useState('');
  const [memberToRemove, setMemberToRemove] = useState(null);
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState('');
  const [leaving, setLeaving] = useState(false);
  const [roleChanging, setRoleChanging] = useState('');

  const load = useCallback(() => {
    setLoadError('');
    setRemoveError('');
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
    createInvitation(isOwner ? inviteRole : 'member')
      .then(created => setInvitation({
        role: created.role,
        expires: formatDay(created.expires_at),
        url: `${window.location.origin}${invitationPath(created.token)}`
      }))
      .catch(error => setInviteError(apiErrorMessage(error, 'The invitation could not be created. Try again.')))
      .then(() => setInviting(false));
  };

  useEffect(() => () => clearTimeout(copyTimerRef.current), []);

  const copyInvitation = () => copyToClipboard(invitation.url)
    .then(copied => {
      setLinkCopyFailed(!copied);
      if (!copied) return;
      setLinkCopied(true);
      clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setLinkCopied(false), COPY_FEEDBACK_MS);
    });

  const remove = () => {
    setRemoving(true);
    setRemoveError('');
    removeProjectMember(memberToRemove.username)
      .then(load)
      .catch(error => setRemoveError(apiErrorMessage(error, 'The member could not be removed. Try again.')))
      .then(() => {
        setRemoving(false);
        setMemberToRemove(null);
      });
  };

  const changeRole = (member, role) => {
    if (roleChanging) return;
    setRoleChanging(member.username);
    setRemoveError('');
    setProjectMemberRole(member.username, role)
      .then(updated => setMembers(current => current.map(item => (
        item.username === member.username ? { ...item, role: updated?.role || role } : item
      ))))
      .catch(error => setRemoveError(apiErrorMessage(error, 'The role could not be changed. Try again.')))
      .then(() => setRoleChanging(''));
  };

  // The owner first, then you, then everyone else in the API's order (by name).
  const orderedMembers = useMemo(() => {
    if (!members) return null;
    const rank = member => {
      if (member.role === 'owner') return 0;
      return member.username === currentUsername ? 1 : 2;
    };
    return [...members].sort((a, b) => rank(a) - rank(b));
  }, [currentUsername, members]);

  // What the signed-in user may do to someone in the list.
  const canRemove = member => member.username !== currentUsername && member.role !== 'owner'
    && (isOwner || (canManageMembers && member.role === 'member'));
  const canLeave = member => member.username === currentUsername && member.role !== 'owner';
  const roleTag = member => (
    <MemberRoleTag size="small" colorStyle={ROLE_TAG_COLORS[member.role] || 'gray'}>
      {PROJECT_ROLE_LABELS[member.role] || PROJECT_ROLE_LABELS.member}
    </MemberRoleTag>
  );

  if (!members && !loadError) {
    return (
      <ProjectPage>
        <CenteredLoader />
      </ProjectPage>
    );
  }

  return (
    <ProjectPage>
      {canManageMembers && (
        <ProjectCard aria-labelledby="project-invite-title">
          <ProjectCardTitle id="project-invite-title">Invite someone</ProjectCardTitle>
          <ProjectCopy>
            Create a link and send it yourself. It works once, for whoever opens it first and signs
            in or creates an account.
          </ProjectCopy>
          <ProjectForm onSubmit={invite}>
            {inviteError && <Alert colorStyle="error" compact role="alert" description={inviteError} />}
            <ProjectActions>
              {isOwner && (
                <InviteRoleSwitch
                  name="invite-role"
                  aria-label="Role for the invited person"
                  options={ROLE_OPTIONS}
                  selected={inviteRole}
                  onChange={setInviteRole}
                />
              )}
              <Button type="submit" loader={inviting} loaderText="Creating link">
                Create invitation link
              </Button>
            </ProjectActions>
            {invitation && (
              <FormControl id="project-invitation-link">
                {/* A click anywhere copies, the button's included: it bubbles to the box. */}
                <InvitationLinkBox $copyable onClick={copyInvitation}>
                  <input
                    id="project-invitation-link"
                    readOnly
                    aria-label="Invitation link"
                    aria-describedby="project-invitation-link-helper"
                    value={invitation.url}
                  />
                  <button type="button" aria-label={linkCopied ? 'Link copied' : 'Copy link'}>
                    <SelectorCopyIcon aria-hidden="true">
                      {linkCopied ? <IconCheck /> : <IconCopyFilled />}
                    </SelectorCopyIcon>
                  </button>
                </InvitationLinkBox>
                <FormHelperText>
                  {`For one ${invitation.role === 'admin' ? 'admin' : 'member'}.${invitation.expires ? ` Valid until ${invitation.expires}.` : ''}`}
                </FormHelperText>
                {linkCopyFailed && (
                  <CopyFailedNote role="status">
                    Your browser blocked copying. Select the link and copy it yourself.
                  </CopyFailedNote>
                )}
              </FormControl>
            )}
          </ProjectForm>
        </ProjectCard>
      )}

      <ProjectCard aria-labelledby="project-members-title">
        <ProjectCardTitle id="project-members-title">
          {members ? `Members (${members.length})` : 'Members'}
        </ProjectCardTitle>
        <ProjectCopy>
          {isOwner
            ? 'You own this project: you can make people admins or members and remove anyone.'
            : canManageMembers
              ? 'As an admin you can invite people and remove members. Only the owner changes roles and removes admins.'
              : 'The owner and admins invite people and remove members.'}
        </ProjectCopy>
        {removeError && <Alert colorStyle="error" compact role="alert" description={removeError} />}
        {loadError && (
          <>
            <Alert colorStyle="error" role="alert" description={loadError} />
            <ProjectActions>
              <Button variant="outline" colorStyle="secondary" onClick={load}>Try again</Button>
            </ProjectActions>
          </>
        )}
        {members && (
          <MemberList>
            {orderedMembers.map(member => (
              <MemberRow key={member.username} data-testid={`project-member-${member.username}`}>
                <Avatar size="small" img={member.avatarUrl} initials={initialsOf(member.displayName)} />
                <MemberIdentity>
                  <span>
                    {member.displayName}
                    {member.username === currentUsername ? ' (you)' : ''}
                  </span>
                  <span>{`@${member.username} · ${member.email}`}</span>
                </MemberIdentity>
                {/* A button (Remove, or Leave on your own row) comes first; the role,
                    a tag or the owner's dropdown, always sits in the last column. */}
                {canRemove(member) && (
                  <MemberButtonSlot>
                    <Button
                      size="small"
                      variant="outline"
                      colorStyle="error"
                      aria-label={`Remove ${member.displayName}`}
                      onClick={() => setMemberToRemove(member)}
                    >
                      Remove
                    </Button>
                  </MemberButtonSlot>
                )}
                {canLeave(member) && (
                  <MemberButtonSlot>
                    <Button
                      size="small"
                      variant="outline"
                      colorStyle="error"
                      aria-label={`Leave ${project?.name || 'this project'}`}
                      onClick={() => setLeaving(true)}
                    >
                      Leave
                    </Button>
                  </MemberButtonSlot>
                )}
                <MemberAction>
                  {isOwner && member.role !== 'owner' ? (
                    // The owner sets everyone else's role here.
                    <MemberRoleSelect
                      size="small"
                      value={member.role === 'admin' ? 'admin' : 'member'}
                      disabled={Boolean(roleChanging)}
                      aria-label={`Role of ${member.displayName}`}
                      aria-busy={roleChanging === member.username || undefined}
                      onChange={role => {
                        if (role !== member.role) changeRole(member, role);
                      }}
                    >
                      <DropdownOption value="admin">{PROJECT_ROLE_LABELS.admin}</DropdownOption>
                      <DropdownOption value="member">{PROJECT_ROLE_LABELS.member}</DropdownOption>
                    </MemberRoleSelect>
                  ) : roleTag(member)}
                </MemberAction>
              </MemberRow>
            ))}
          </MemberList>
        )}
      </ProjectCard>

      <ConfirmationDialog
        isOpen={Boolean(memberToRemove)}
        title={`Remove ${memberToRemove?.displayName}?`}
        description="They lose access to this project at once."
        confirmText="Remove member"
        confirmLoadingText="Removing"
        confirmButtonProps={{ colorStyle: 'error', variant: 'outline' }}
        isConfirming={removing}
        onCancel={() => setMemberToRemove(null)}
        onConfirm={remove}
      />
      <LeaveProjectDialog
        isOpen={leaving}
        onCancel={() => setLeaving(false)}
        projectName={project?.name || 'this project'}
        username={currentUsername}
      />
    </ProjectPage>
  );
};

export default ProjectMembersPage;
