import { createContext } from 'react';

// A project has one owner (its creator), admins who invite people and remove
// members, and members.
export const PROJECT_ROLE_LABELS = { owner: 'Owner', admin: 'Admin', member: 'Member' };

// "an admin", for sentences such as "Joining adds you as an admin".
export const projectRoleWithArticle = role => (
  { owner: 'the owner', admin: 'an admin', member: 'a member' }[role] || ''
);

// The project in the dashboard URL and the signed-in user's part in it.
export const ProjectContext = createContext({
  // { id, slug, name, role } where role is 'owner', 'admin' or 'member'.
  project: null,
  isOwner: false,
  // The owner or an admin: invites people and removes members.
  canManageMembers: false,
  // Reads the user's projects again (after a rename, for example).
  reloadProjects: () => Promise.resolve(null)
});
