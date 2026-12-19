// A study participant's visit: exchanges the code in the address for the attempt, shows
// the task panel on every page of the visit, and ends the attempt. They agreed to have the
// task recorded and nothing else. So from the moment a code is found, this tab records only
// while a task is under way in it, and nothing once that is over, however it ended. A visit
// that never had a code is an ordinary one, recorded at once.
import { redeemStudyCode, takeStudyCode } from './studyCode';
import { createTaskPanel } from './taskPanel';

const BACK = 'You can close this tab and go back to the study page.';

export const MESSAGES = {
  finished: ['Thank you', `This task is finished and your recording is saved. ${BACK}`],
  time_limit: ['Time is up', `The time for this task has passed. Your recording is saved. ${BACK}`],
  // The attempt ended, but part of it could not be stored.
  unsaved: ['Thank you', `This task is finished, but part of the recording could not be saved. ${BACK}`],
  idle: ['This task has ended', 'Nothing happened for 10 minutes, so this task has ended. Go back to the study page to start it again.'],
  invalid: ['This task could not be opened', 'Go back to the study page and start the task again.'],
  blocked: ['This task could not be opened', 'It needs site data, such as cookies, which this browser blocks here or has no room for. Nothing is recorded. Allow it for this site or use another browser, then start the task again from the study page.']
};

// Marks the tab as a study's, in its own storage: a page load keeps it and another tab does
// not share it. 'opening' while the code is exchanged, 'running', then 'over'. It is never
// taken away, so a page that finds it and no task under way does not record.
export const STUDY_TAB_KEY = 'bl:study-tab';

// Null when the tab is not a study's; undefined when the browser does not let us know.
const readMark = win => {
  try {
    return win.sessionStorage.getItem(STUDY_TAB_KEY);
  } catch (error) {
    return undefined;
  }
};

// Whether the mark was kept.
const setMark = (win, mark) => {
  try {
    win.sessionStorage.setItem(STUDY_TAB_KEY, mark);
  } catch (error) { /* storage blocked or full */ }
  return readMark(win) === mark;
};

// Whether a mark could be kept here. Storage that is full can be read but not written, and a
// tab whose mark was lost that way looks like an ordinary one. The check takes more room than
// a mark does.
const canMark = win => {
  const key = `${STUDY_TAB_KEY}-check`;
  try {
    win.sessionStorage.setItem(key, 'opening');
    const kept = win.sessionStorage.getItem(key) === 'opening';
    win.sessionStorage.removeItem(key);
    return kept;
  } catch (error) {
    return false;
  }
};

const watchTask = (recorder, { win, now, createPanel }) => {
  const attempt = recorder.getAttempt();
  if (!attempt?.instructions) return null;
  let panel = null;
  let timer = null;
  let ending = false;

  const finish = async reason => {
    if (ending) return;
    ending = true;
    win.clearInterval(timer);
    setMark(win, 'over');
    // A long pause ended the session, and the attempt with it.
    if (!recorder.getAttempt()) {
      recorder.stop({ untilDelivered: true });
      panel.showMessage(...MESSAGES.idle);
      return;
    }
    panel.setBusy('Saving…');
    const saving = recorder.endAttempt(reason);
    // Records nothing from here on, while what there is still goes out.
    recorder.stop();
    const saved = await saving;
    if (!saved) panel.showMessage(...MESSAGES.unsaved);
    else panel.showMessage(...(reason === 'time_limit' ? MESSAGES.time_limit : MESSAGES.finished));
  };
  const tick = () => {
    const left = attempt.endsAt ? attempt.endsAt - now() : null;
    if (!recorder.getAttempt() || (left !== null && left <= 0)) {
      finish('time_limit');
    } else if (left !== null) {
      panel.showTime(left);
    }
  };

  panel = createPanel({ title: attempt.title, text: attempt.instructions, onEnd: finish });
  timer = win.setInterval(tick, 1000);
  tick();
  return {
    remove() {
      win.clearInterval(timer);
      panel.remove();
    }
  };
};

// rrweb records nothing, our own marks included, before the page has got this far; a
// script that arrives earlier waits for the load event, as rrweb then does.
const whenRecording = (win, run) => {
  if (win.document.readyState === 'loading') win.addEventListener('load', run, { once: true });
  else run();
};

/** Starts the recorder, as a participant's when there is a code or a task under way. */
export const startVisit = async ({
  recorder, api, key, win = window, now = () => Date.now(), redeem = redeemStudyCode, createPanel = createTaskPanel
}) => {
  let task = null;
  const watch = () => {
    task?.remove();
    task = watchTask(recorder, { win, now, createPanel });
  };
  const say = ([title, text]) => whenRecording(win, () => createPanel({ title, text }));
  // Going back revives a page as it was left; its task may have ended since.
  win.addEventListener('pageshow', event => {
    if (!event.persisted) return;
    const mark = readMark(win);
    if (mark === null || mark === 'running') {
      watch();
    } else {
      recorder.stop();
      task?.remove();
    }
  });

  const code = takeStudyCode(win);
  if (!code) {
    const mark = readMark(win);
    if (mark === undefined || (mark === null && !canMark(win))) {
      // It may be a study's tab whose task is over: there is no way to tell.
      console.warn('[BehaviorLens] session storage is blocked or full; not recording.');
      return;
    }
    if (mark === null || (mark === 'running' && recorder.getAttempt())) {
      recorder.start();
      whenRecording(win, watch);
      return;
    }
    if (mark === 'over') return;
    // Either the page before this one was left while it exchanged the code, or the pause
    // was so long that it had no time to say so.
    setMark(win, 'over');
    say(recorder.attemptExpired() ? MESSAGES.idle : MESSAGES.invalid);
    return;
  }
  // Before anything else: the code is out of the address, so the next page cannot tell.
  if (!setMark(win, 'opening')) {
    // Not exchanged, so nothing has started. The task could not outlive a page load.
    say(MESSAGES.blocked);
    return;
  }
  const attempt = await redeem({ api, key, code });
  if (!attempt || !setMark(win, 'running')) {
    setMark(win, 'over');
    say(MESSAGES.invalid);
    return;
  }
  recorder.start();
  whenRecording(win, () => {
    const { timeLimitSeconds, title, instructions } = attempt;
    recorder.startAttempt({
      id: attempt.id,
      taskId: attempt.taskId,
      panel: {
        title,
        instructions,
        endsAt: timeLimitSeconds ? now() + timeLimitSeconds * 1000 : undefined
      }
    });
    watch();
  });
};
