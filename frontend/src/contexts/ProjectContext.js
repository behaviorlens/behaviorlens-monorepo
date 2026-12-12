import { createContext } from 'react';

// The project in the dashboard URL and the signed-in user's part in it.
export const ProjectContext = createContext({
  // { id, slug, name, role } where role is 'owner' or 'member'.
  project: null,
  isOwner: false,
  // Reads the user's projects again (after a rename, for example).
  reloadProjects: () => Promise.resolve(null)
});
