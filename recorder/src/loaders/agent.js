// Init-script loader for agent (persona) sessions. The runner registers two
// Playwright init scripts: first `window.__BL_AGENT__ = { ... }`, then this
// bundle. Events travel over the bridge transport to the runner process.
import { record } from 'rrweb';
import { createRecorder } from '../core/recorder';
import { createFixedSessionStore } from '../core/session';
import { createBridgeTransport } from '../transports/bridge';

(() => {
  if (window.top !== window || window.location.protocol === 'about:' || window.BehaviorLens?.version) {
    return;
  }
  const config = window.__BL_AGENT__ || {};
  const recorder = createRecorder({
    record,
    transport: createBridgeTransport(),
    // A runner that names the session keeps the whole run in it, on every site.
    ...(config.sessionId ? { sessionStore: createFixedSessionStore(config.sessionId) } : {}),
    // Bridge calls made while a page unloads can be dropped by the runner (Node
    // Playwright drops them), so nothing waits for unload: each page's events go
    // out within a second, and right after any click that may navigate away.
    batchOptions: { intervalMs: 1000 },
    flushOnInteraction: true,
    meta: {
      source: 'persona',
      personaRunId: config.runId || undefined,
      taskId: config.taskId || undefined,
      studyId: config.studyId || undefined,
      username: config.label || undefined
    }
  });
  window.BehaviorLens = {
    version: '0.1.0',
    // The site's own call, so agents leave the same evidence as people.
    track: (name, properties) => recorder.track(name, properties),
    flush: () => recorder.flush(),
    stop: () => recorder.stop(),
    getSessionId: () => recorder.getSessionId()
  };
  recorder.start();
})();
