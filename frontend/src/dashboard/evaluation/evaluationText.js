// Words for results and signals, shared by the session list, the Task evaluation tab,
// studies and trying criteria.

export const OUTCOME_LABELS = {
  success: 'Success',
  failure: 'Failure',
  inconclusive: 'Inconclusive',
  technical_interruption: 'Technical interruption'
};

export const OUTCOME_OPTIONS = Object.entries(OUTCOME_LABELS)
  .map(([value, label]) => ({ value, label }));

const REASONS = {
  criteria_met: 'The success criteria were met.',
  failure_criteria_met: 'A failure rule was met, and the success criteria were not.',
  time_limit: 'Time ran out before the success criteria were met.',
  gave_up: 'They gave up before the success criteria were met.',
  criteria_not_met: 'They said they were done, but the success criteria were not met.',
  abandoned: 'They left before the success criteria were met.',
  interrupted: 'The run broke down, for example because the browser crashed. It counts for nobody.',
  recording_incomplete: 'Part of the recording is missing, and it could hide a success.'
};

export const reasonText = evaluation => REASONS[evaluation?.reason] || '';

// What to show for an attempt: its outcome once there is one.
export const attemptState = ({ ended, outcome }) => {
  if (outcome) return { key: outcome, label: OUTCOME_LABELS[outcome] || outcome };
  return ended ? { key: 'waiting', label: 'Being graded' } : { key: 'running', label: 'In progress' };
};

// [one, several] of each kind of signal.
const SIGNAL_WORDS = {
  rage_click: ['rage click', 'rage clicks'],
  dead_click: ['dead click', 'dead clicks'],
  inactivity: ['long pause', 'long pauses'],
  backtrack: ['return to an earlier page', 'returns to earlier pages'],
  quick_exit: ['quick exit', 'quick exits']
};

const seconds = ms => `${Math.max(1, Math.round(ms / 1000))} s`;

const pathOf = url => {
  try {
    return new URL(url).pathname;
  } catch (error) {
    return '';
  }
};

// { title, detail } of one signal from GET .../signals.
export const signalText = signal => {
  const path = pathOf(signal.page_url);
  const on = path ? ` on ${path}` : '';
  switch (signal.kind) {
    case 'rage_click':
      return { title: 'Rage click', detail: `${signal.count} quick clicks in one place${on}.` };
    case 'dead_click':
      return {
        title: 'Dead click',
        detail: `${signal.count > 1 ? `${signal.count} clicks` : 'A click'}${on} that nothing answered.`
      };
    case 'inactivity':
      return { title: 'Long pause', detail: `Nothing happened for ${seconds(signal.duration_ms)}${on}.` };
    case 'backtrack':
      return { title: 'Backtracking', detail: path ? `Went back to ${path}.` : 'Went back to an earlier page.' };
    case 'quick_exit':
      return { title: 'Quick exit', detail: `Left soon after opening ${path || 'the last page'}.` };
    default:
      return { title: signal.kind, detail: '' };
  }
};

// "2 dead clicks, 1 long pause" of an attempt's { kind: count }, or ''.
export const signalCountsText = counts => Object.entries(counts || {})
  .filter(([, count]) => count > 0)
  .map(([kind, count]) => {
    const [one, several] = SIGNAL_WORDS[kind] || [kind, kind];
    return `${count} ${count === 1 ? one : several}`;
  })
  .join(', ');
