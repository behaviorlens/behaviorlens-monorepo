const pathOf = url => {
  try {
    return new URL(url).pathname;
  } catch (error) {
    return '';
  }
};

// The rows of the signals that are no event of their own in the log.
const ROWS = {
  backtrack: path => `Went back to ${path || 'an earlier page'}`,
  quick_exit: path => `Left soon after opening ${path || 'the last page'}`
};

const toRow = ({ events, kind, page_url: pageUrl }) => {
  const timestamp = events[events.length - 1].timestamp_ms;
  return {
    detail: null,
    id: `${kind}-${timestamp}`,
    isRageClick: false,
    kind,
    label: ROWS[kind](pathOf(pageUrl)),
    timestamp
  };
};

// The icon of a log row. A rage click that is also a dead click keeps the rage click's.
export const activityIconKind = item => {
  if (item.isRageClick) return 'rage';
  return item.isDeadClick ? 'dead' : item.kind;
};

const asDeadClick = item => ({
  ...item,
  isDeadClick: true,
  label: item.isRageClick
    ? `${item.label} · Dead click`
    : item.label.replace(/^Clicked /, 'Dead clicked ')
});

// The Activity Log's items with what the API found in the recording: dead clicks are marked
// on their own rows, and going back to a page and leaving soon get a row each. Rage clicks
// are in the log already, and long pauses are on the timeline.
export const addSignalsToActivity = (insights, signals) => {
  if (signals.length === 0) return insights;
  const dead = new Set(signals
    .filter(({ kind }) => kind === 'dead_click')
    .flatMap(({ events }) => events.map(event => event.timestamp_ms)));
  const rows = signals.filter(({ events, kind }) => ROWS[kind] && events.length > 0).map(toRow);
  const marked = insights.map(item => (
    item.kind === 'click' && dead.has(item.timestamp) ? asDeadClick(item) : item
  ));
  return [...marked, ...rows].sort((a, b) => a.timestamp - b.timestamp);
};
