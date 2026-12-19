// How a study page keeps and follows one participant.

const storageKey = token => `bl:participant:${token}`;

// Kept for this tab only: a reload continues, while the next person to open the link on
// the same computer starts as a participant of their own.
export const readParticipantToken = token => {
  try {
    return window.sessionStorage.getItem(storageKey(token)) || '';
  } catch (error) {
    return '';
  }
};

export const storeParticipantToken = (token, participantToken) => {
  try {
    window.sessionStorage.setItem(storageKey(token), participantToken);
  } catch (error) {
    // Storage blocked: a reload asks for consent again.
  }
};

// The task to do now: the first that is not finished, with its place in the study.
// Null once all are.
export const currentTask = tasks => {
  const index = tasks.findIndex(task => task.state !== 'finished');
  return index === -1 ? null : { ...tasks[index], number: index + 1, total: tasks.length };
};

export const timeLimitText = seconds => {
  if (!seconds) return '';
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  const parts = [
    minutes && `${minutes} minute${minutes === 1 ? '' : 's'}`,
    rest && `${rest} second${rest === 1 ? '' : 's'}`
  ].filter(Boolean);
  return `You have ${parts.join(' and ')} for this task.`;
};

// Opens a tab while the click is still being handled, which popup blockers allow, and
// sends it to the address once that is known. The tab cannot reach back to this page.
// `url` resolves to the address; the result has the tab, or null if none was opened.
export const openInNewTab = async url => {
  const tab = window.open('', '_blank');
  if (tab) tab.opener = null;
  try {
    const address = await url;
    tab?.location.replace(address);
    return { tab, address };
  } catch (error) {
    tab?.close();
    throw error;
  }
};

const TAB_CHECK_MS = 500;
const REPORT_AGAIN_MS = 3000;

// Follows a task's tab until it is closed, then calls `report` with the time, again and again
// until it gets through: closing a tab ends a task, while reloading it does not, and only
// this page can tell the two apart. Returns what stops following it.
export const followTab = (tab, report) => {
  let timer = null;
  let following = true;
  const send = closedAt => {
    report(closedAt).catch(error => {
      const status = error?.response?.status;
      const refused = status >= 400 && status < 500 && status !== 429;
      if (following && !refused) timer = window.setTimeout(() => send(closedAt), REPORT_AGAIN_MS);
    });
  };
  const stopLooking = () => {
    window.clearInterval(timer);
    document.removeEventListener('visibilitychange', look);
  };
  const look = () => {
    if (!tab.closed) return;
    stopLooking();
    send(Date.now());
  };
  timer = window.setInterval(look, TAB_CHECK_MS);
  // Browsers slow the timers of a page in the background; closing the tab shows this one.
  document.addEventListener('visibilitychange', look);
  return () => {
    following = false;
    stopLooking();
    window.clearTimeout(timer);
  };
};
