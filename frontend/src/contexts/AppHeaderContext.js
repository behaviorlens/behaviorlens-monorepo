import { createContext } from 'react';

// Renders the app's navy header for the active project, or nothing when the
// dashboard is embedded. Pages place it themselves: the list shell puts it
// beside its full-height sidebar ('shell'), the session workspace puts it on top
// without the project switcher ('session'), other pages on top ('page').
export const AppHeaderContext = createContext(() => null);
