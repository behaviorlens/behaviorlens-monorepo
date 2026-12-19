// The shared recorder core. Both loaders (snippet for humans, init script for
// agents) build on this, so every session has the same events whatever the
// transport: rrweb's stream plus one `bl.interaction` custom event per click,
// change and submit.
//
// It also lets the API tell a complete recording from one whose last events were
// lost. A batch marked `checkpoint` says "the recording ends here: everything in it is
// in batches 0 to this one". One goes out when the visitor leaves the site, when a task
// attempt ends and when recording stops. Going quiet, switching tabs and opening another
// page of the site send none: the visit goes on, and what comes next could be lost. A page
// that goes away without saying where, as when its tab is closed or reloaded, gives its last
// batch the time, `exitAt`, instead: the study page can tell whether the tab closed then.
import { createBatcher } from './batcher';
import { watchDeparture } from './departure';
import { describeElement } from './describe';
import { createSessionStore } from './session';
import { isPanelEvent } from './taskPanel';
import { TRACK_TAG, trackedEvent } from './track';
import { variantCode } from './variant';

export const INTERACTION_TAG = 'bl.interaction';
export const ATTEMPT_START_TAG = 'bl.task.start';
export const ATTEMPT_END_TAG = 'bl.task.end';
export const ATTEMPT_VARIANT_TAG = 'bl.task.variant';

// Recording defaults. Inputs are masked for humans and agents alike so the two
// kinds of session stay comparable; elements marked bl-block are not recorded.
export const RRWEB_OPTIONS = {
  maskAllInputs: true,
  maskInputOptions: { password: true },
  blockClass: 'bl-block',
  maskTextClass: 'bl-mask',
  recordCanvas: false,
  collectFonts: false,
  inlineStylesheet: true
};

const pageMeta = win => ({
  url: win.location.href,
  title: win.document.title || null,
  userAgent: win.navigator.userAgent,
  language: win.navigator.language,
  platform: win.navigator.platform,
  timezone: (() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone;
    } catch (error) {
      return null;
    }
  })(),
  viewport: { width: win.innerWidth, height: win.innerHeight },
  screen: { width: win.screen?.width, height: win.screen?.height }
});

/**
 * @param {object} options
 * @param {Function} options.record   rrweb's record function (injected for tests)
 * @param {object} options.transport  { send(sessionId, batch, { final, untilDelivered }), end(sessionId) };
 *   send resolves to whether the batch and, for a checkpoint, every one before it arrived
 * @param {object} [options.meta]     session metadata: source, taskId, studyId, personaRunId, username
 * @param {boolean} [options.flushOnInteraction]  send the batch right after each click, change
 *   or submit, while the page is still alive; for transports that cannot deliver from a page
 *   being unloaded (the agent bridge)
 */
export const createRecorder = ({
  record,
  transport,
  meta = {},
  win = window,
  sessionStore = createSessionStore(),
  batchOptions = {},
  rrwebOptions = {},
  flushOnInteraction = false
}) => {
  const extraMeta = { source: 'human', ...meta };
  let metaPending = true;
  // Page details as of the visit's start (landing page), sent with its first batch.
  let landingMeta = null;
  let stopRecording = null;
  let stopped = false;
  // Whether a checkpoint already covers everything sent.
  let checkpointed = true;
  // The version of the site, as the site itself names it.
  let siteVariant = null;
  const cleanups = [];

  const onBatch = (events, {
    final, checkpoint: isCheckpoint = false, exitAt, untilDelivered = false
  }) => {
    const sessionId = sessionStore.open().id;
    const batch = { seq: sessionStore.nextSeq(), events };
    if (isCheckpoint) batch.checkpoint = true;
    if (exitAt) batch.exitAt = exitAt;
    checkpointed = isCheckpoint;
    if (metaPending) {
      batch.meta = { ...(landingMeta || pageMeta(win)), ...extraMeta };
      landingMeta = null;
      metaPending = false;
    }
    return transport.send(sessionId, batch, untilDelivered ? { final, untilDelivered } : { final });
  };
  const batcher = createBatcher({ onBatch, ...batchOptions });

  // The last batch of a recording or a page goes out even when it has no events, unless a
  // checkpoint has said it all.
  const flushLast = options => (checkpointed && !batcher.size()
    ? undefined
    : batcher.flush({ ...options, evenIfEmpty: true }));
  const checkpoint = (options = {}) => flushLast({ ...options, checkpoint: true });

  // The visitor came back to a page they had left, or went on to another, so the last
  // checkpoint did not end the visit after all. Says so at once, in case the rest is lost.
  const resume = () => {
    if (!stopped && checkpointed && !sessionStore.isIdle()) batcher.flush({ evenIfEmpty: true });
  };

  const emit = event => {
    if (stopped) return;
    if (sessionStore.attemptExpired()) {
      // A long pause ended a participant's task, and with it what they agreed to.
      // eslint-disable-next-line no-use-before-define
      stop({ untilDelivered: true });
      return;
    }
    if (sessionStore.isIdle()) {
      // A long pause ended the old session: send what belongs to it, then
      // start the new one with a fresh snapshot.
      checkpoint();
      sessionStore.rotate();
      landingMeta = pageMeta(win);
      metaPending = true;
      setTimeout(() => {
        try {
          record.takeFullSnapshot(true);
        } catch (error) { /* recording stopped */ }
      }, 0);
    }
    batcher.add(event);
    sessionStore.touch();
  };

  // Records one of our own events. False when recording has not started.
  const addEvent = (tag, payload) => {
    try {
      record.addCustomEvent(tag, payload);
      return true;
    } catch (error) {
      return false;
    }
  };

  const recordInteraction = type => event => {
    if (isPanelEvent(event)) return;
    const description = describeElement(event.target);
    if (!description) return;
    addEvent(INTERACTION_TAG, { type, url: win.location.href, ...description });
    if (flushOnInteraction) batcher.flush();
  };

  const listen = (target, name, handler, options) => {
    target.addEventListener(name, handler, options);
    cleanups.push(() => target.removeEventListener(name, handler, options));
  };

  // Single-page apps change the URL without a page load, which rrweb does not
  // treat as a new page. A fresh snapshot per route makes each route its own
  // page view for Page Insights.
  const watchRoutes = () => {
    let lastHref = win.location.href;
    const onRouteChange = () => setTimeout(() => {
      if (stopped || win.location.href === lastHref) return;
      lastHref = win.location.href;
      try {
        record.takeFullSnapshot(true);
      } catch (error) { /* recording stopped */ }
    }, 50);
    ['pushState', 'replaceState'].forEach(method => {
      const original = win.history[method];
      win.history[method] = function patchedHistory(...args) {
        const result = original.apply(this, args);
        onRouteChange();
        return result;
      };
      cleanups.push(() => { win.history[method] = original; });
    });
    listen(win, 'popstate', onRouteChange);
  };

  // With `untilDelivered` the last batch is tried until it arrives, for a page that stays open.
  const stop = ({ untilDelivered = false } = {}) => {
    if (stopped) return;
    const options = untilDelivered ? { untilDelivered } : { final: true };
    // Stopped by the site in the middle of a task, whose rest is then not recorded.
    if (sessionStore.attempt()) batcher.flush(options);
    else checkpoint(options);
    stopped = true;
    batcher.stop();
    stopRecording?.();
    cleanups.splice(0).forEach(cleanup => cleanup());
    transport.end?.(sessionStore.open().id);
  };

  return {
    start() {
      if (stopRecording || stopped) return;
      const continues = sessionStore.current().seq > 0;
      landingMeta = pageMeta(win);
      stopRecording = record({ ...RRWEB_OPTIONS, ...rrwebOptions, emit });
      listen(win.document, 'click', recordInteraction('click'), true);
      listen(win.document, 'change', recordInteraction('change'), true);
      listen(win.document, 'submit', recordInteraction('submit'), true);
      const departure = watchDeparture(win, listen);
      listen(win, 'pagehide', event => {
        const meaning = departure.meaningOf(event);
        if (meaning === 'left') checkpoint({ final: true });
        else if (meaning === 'unsure') flushLast({ final: true, exitAt: Date.now() });
        else batcher.flush({ final: true });
      });
      // The page may be closed without another word, above all on phones.
      listen(win.document, 'visibilitychange', () => {
        if (win.document.visibilityState === 'hidden') batcher.flush({ final: true });
      });
      // Going back can revive a page as it was left, with batch numbers that later
      // pages have used since; the API would drop those batches as repeats.
      listen(win, 'pageshow', event => {
        if (!event.persisted) return;
        sessionStore.reload();
        try {
          record.takeFullSnapshot(true);
        } catch (error) { /* recording stopped */ }
        resume();
      });
      watchRoutes();
      batcher.start();
      if (continues) resume();
    },
    identify(username) {
      extraMeta.username = username ? String(username).slice(0, 200) : undefined;
      metaPending = true;
    },
    setTask(taskId) {
      extraMeta.taskId = taskId ? String(taskId).slice(0, 64) : undefined;
      metaPending = true;
    },
    tag(name) {
      addEvent('bl.tag', { name: String(name).slice(0, 100) });
    },
    // Reports something the site knows happened; see track.js for what it may say.
    // Sent at once: a page often navigates right after.
    track(name, properties) {
      const { event, dropped } = trackedEvent(name, properties);
      if (!event) {
        console.warn('[BehaviorLens] track() needs a name like "order_placed"; nothing was recorded.');
        return;
      }
      if (dropped.length) {
        console.warn(`[BehaviorLens] track("${name}") left out: ${dropped.join(', ')}.`);
      }
      if (addEvent(TRACK_TAG, event)) batcher.flush();
    },
    // The site says which of its versions this visitor has, when there are several to
    // compare. It may do so before or during an attempt, and on every page.
    setVariant(name) {
      siteVariant = variantCode(name);
      if (name && !siteVariant) {
        console.warn('[BehaviorLens] setVariant() needs a short code like "new-checkout"; nothing was recorded.');
      }
      const attempt = sessionStore.attempt();
      if (!siteVariant || !attempt || attempt.variant === siteVariant) return;
      if (addEvent(ATTEMPT_VARIANT_TAG, { attemptId: attempt.id, taskId: attempt.taskId, variant: siteVariant })) {
        sessionStore.setAttempt({ ...attempt, variant: siteVariant });
        batcher.flush();
      }
    },
    // variant overrides what the site said with setVariant(). panel is what the
    // participant's task panel shows; it is kept for the visit's next pages and never
    // recorded.
    startAttempt({
      id, taskId, variant = siteVariant || undefined, panel
    }) {
      if (!addEvent(ATTEMPT_START_TAG, { attemptId: id, taskId, variant })) return;
      sessionStore.setAttempt({
        id, taskId, ...(variant ? { variant } : {}), ...panel
      });
      batcher.flush();
    },
    // Ends the attempt under way. Resolves to whether the API has everything up to
    // its end; the page is still open, so this keeps trying to deliver it.
    async endAttempt(reason) {
      const attempt = sessionStore.attempt();
      if (!attempt || !addEvent(ATTEMPT_END_TAG, { attemptId: attempt.id, taskId: attempt.taskId, reason })) {
        return false;
      }
      sessionStore.setAttempt(null);
      return Boolean(await checkpoint({ untilDelivered: true }));
    },
    getAttempt: () => sessionStore.attempt(),
    // Whether a long pause ended the attempt this visit last had under way.
    attemptExpired: () => sessionStore.attemptExpired(),
    // Resolves once the batch is handed over.
    flush: () => Promise.resolve(batcher.flush()),
    stop,
    getSessionId: () => sessionStore.current().id
  };
};
