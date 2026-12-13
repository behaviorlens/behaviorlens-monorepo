import {
  useCallback, useRef, useState
} from 'react';
import { WORKSPACE_MODE_SESSION_REPLAY } from './WorkspaceModeTabs';

const useWorkspaceChrome = ({
  initialWorkspaceMode = WORKSPACE_MODE_SESSION_REPLAY,
  replayPaneRef
}) => {
  const [workspaceMode, setWorkspaceMode] = useState(initialWorkspaceMode);
  const workspaceFullscreenRef = useRef(null);
  const scrollToReplayTop = useCallback(() => {
    replayPaneRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, [replayPaneRef]);
  return {
    scrollToReplayTop,
    setWorkspaceMode,
    workspaceFullscreenRef,
    workspaceMode
  };
};

export default useWorkspaceChrome;
