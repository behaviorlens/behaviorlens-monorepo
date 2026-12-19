// The human recorder for golden recordings: the same core and transport as the
// snippet (recorder/src/loaders/snippet.js), with the attempt controls within reach of
// the script that drives the page.
import { record } from 'rrweb';
import { createRecorder } from '../recorder/src/core/recorder';
import { createHttpTransport } from '../recorder/src/transports/http';

const recorder = createRecorder({
  record,
  transport: createHttpTransport({ api: window.__GOLDEN_API__, key: 'pk_golden' }),
  meta: { source: 'human' }
});
window.BehaviorLens = {
  version: 'golden',
  track: (name, properties) => recorder.track(name, properties)
};
window.__GOLDEN__ = recorder;
recorder.start();
