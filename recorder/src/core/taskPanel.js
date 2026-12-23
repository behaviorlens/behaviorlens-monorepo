// The small panel a study participant sees on the site: the task, I'm done and Give up.
// It lives in a closed shadow root, so the site's styles do not reach it, and neither it
// nor anything done in it is recorded: rrweb cannot see inside, its host is blocked, and
// the recorder leaves clicks on it out (PANEL_ATTRIBUTE).

export const PANEL_ATTRIBUTE = 'data-bl-task-panel';

export const isPanelEvent = event => Boolean(event.target?.closest?.(`[${PANEL_ATTRIBUTE}]`));

const STYLE = `
:host { all: initial; }
* { box-sizing: border-box; }
.panel {
  position: fixed; right: 16px; bottom: 16px; z-index: 2147483647;
  display: flex; flex-direction: column; width: 332px; max-width: calc(100vw - 32px);
  max-height: min(420px, calc(100vh - 32px)); overflow: hidden;
  border: 1px solid #e5eaf5; border-radius: 12px; background: #fff; color: #0a1551;
  box-shadow: 0 14px 36px rgba(10, 21, 81, 0.14), 0 2px 6px rgba(10, 21, 81, 0.05);
  font: 14px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; text-align: left;
}
.panel.is-collapsed { width: auto; max-width: min(360px, calc(100vw - 32px)); }
.head {
  display: flex; align-items: flex-start; justify-content: space-between; gap: 10px;
  padding: 18px 16px 12px 20px;
}
.panel.is-collapsed .head {
  align-items: center; padding: 12px 12px 12px 14px;
}
.panel.is-collapsed .head::before {
  content: ""; flex: none; width: 8px; height: 8px; border-radius: 999px;
  background: #0075e3; animation: bl-pulse 1.8s ease-in-out infinite;
}
.title-col { display: flex; flex-direction: column; gap: 4px; flex: 1; min-width: 0; }
.panel.is-collapsed .title-col { flex-direction: row; align-items: center; gap: 10px; }
.meta {
  display: inline-flex; align-items: center; gap: 6px;
  color: #0075e3; font-size: 12px; font-weight: 600; line-height: 16px;
}
/* Letters sit just below the middle of their line, so the icons do too. */
.aperture, .time-icon { position: relative; top: 0.5px; display: block; flex: none; }
.panel.is-collapsed .meta { order: 2; flex: none; }
.panel.is-collapsed .aperture,
.panel.is-collapsed .eyebrow-label,
.panel.is-collapsed .sep { display: none; }
.sep { color: #c5cee0; }
.time-wrap {
  display: inline-flex; align-items: center; gap: 4px;
  color: #5b6296; font-size: 12px; font-weight: 600; line-height: 16px;
  font-variant-numeric: tabular-nums; white-space: nowrap;
}
.time-icon { color: #6f76a7; }
/* Never narrower than the widest time shown so far (showTime), so the countdown cannot
   resize the panel: collapsed, it is only as wide as its row and fixed to the right. */
.time { display: inline-block; text-align: right; }
h2 {
  margin: 0; font-size: 16px; font-weight: 700; line-height: 1.3;
  color: #0a1551; overflow-wrap: anywhere;
}
.panel.is-collapsed h2 {
  order: 1; font-size: 14px; line-height: 20px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.body { padding: 0 20px 16px; overflow-y: auto; }
p {
  margin: 0; padding: 1px 0 1px 12px; border-left: 3px solid #0075e3;
  color: #1d2556; font-size: 13.5px; line-height: 1.6;
  white-space: pre-line; overflow-wrap: anywhere;
}
.actions { display: flex; gap: 8px; padding: 0 20px 18px; }
button {
  min-height: 38px; border: 1px solid transparent; border-radius: 8px; padding: 0 14px;
  background: none; color: #0a1551; font: inherit; font-weight: 600; cursor: pointer;
}
button:focus-visible { outline: 3px solid rgba(0, 117, 227, 0.45); outline-offset: 1px; }
button:disabled { cursor: default; opacity: 0.6; }
.done { flex: 1; background: #0075e3; color: #fff; }
.done:hover:not(:disabled) { background: #0062c0; }
.give-up { border-color: #d4d8e5; color: #343c6a; }
.give-up:hover:not(:disabled), .toggle:hover { background: #f1f5fc; }
.toggle {
  display: inline-flex; align-items: center; justify-content: center; flex: none;
  width: 24px; min-height: 24px; padding: 0; border-radius: 6px; color: #0075e3;
}
.toggle svg { display: block; flex: none; transition: transform 140ms ease; }
/* Level with the Current task row, which is 8px shorter than the button. */
.panel:not(.is-collapsed) .toggle { margin-top: -4px; }
.panel.is-collapsed .toggle svg { transform: rotate(180deg); }
.panel.is-message {
  display: grid; grid-template-columns: 36px minmax(0, 1fr);
  column-gap: 13px; row-gap: 5px; align-items: start;
  padding: 18px 20px;
}
.panel.is-message .head { grid-column: 2; grid-row: 1; padding: 0; }
.panel.is-message h2 { font-size: 15.5px; }
.panel.is-message .body { grid-column: 2; grid-row: 2; padding: 0; }
.panel.is-message p { padding: 0; border-left: 0; color: #5b6296; font-size: 13.5px; line-height: 1.58; }
.status-icon {
  grid-column: 1; grid-row: 1 / span 2;
  display: inline-flex; align-items: center; justify-content: center; flex: none;
  width: 36px; height: 36px; margin-top: 1px; border-radius: 999px;
}
.status-icon svg { display: block; flex: none; }
.status-icon.is-green { background: #e2f5df; color: #1f6b1f; }
.status-icon.is-amber { background: #fdf0d5; color: #9a5b00; }
.status-icon.is-slate { background: #eef2f9; color: #4b5582; }
.status-icon.is-red { background: #fdecec; color: #b42318; }
@keyframes bl-pulse {
  0%, 100% { opacity: 1; transform: scale(1); }
  50% { opacity: 0.45; transform: scale(0.85); }
}
[hidden] { display: none !important; }
@media print { .panel { display: none; } }
`;

const SVG_NS = 'http://www.w3.org/2000/svg';

const createSvg = (doc, attrs, shapes) => {
  const svg = doc.createElementNS(SVG_NS, 'svg');
  Object.entries(attrs).forEach(([key, value]) => svg.setAttribute(key, value));
  svg.setAttribute('aria-hidden', 'true');
  shapes.forEach(([tag, shapeAttrs]) => {
    const node = doc.createElementNS(SVG_NS, tag);
    Object.entries(shapeAttrs).forEach(([key, value]) => node.setAttribute(key, value));
    svg.append(node);
  });
  return svg;
};

const createApertureIcon = doc => createSvg(
  doc,
  { class: 'aperture', width: '14', height: '14', viewBox: '0 0 40 40', fill: 'currentColor' },
  [
    ['path', { d: 'M 27.61 20.22 L 22.00 37.49 A 17.6 17.6 0 0 0 35.28 28.74 Z' }],
    ['path', { d: 'M 23.61 26.70 L 5.86 30.48 A 17.6 17.6 0 0 0 20.07 37.60 Z' }],
    ['path', { d: 'M 16.00 26.48 L 3.86 12.99 A 17.6 17.6 0 0 0 4.79 28.86 Z' }],
    ['path', { d: 'M 12.39 19.78 L 18.00 2.51 A 17.6 17.6 0 0 0 4.72 11.26 Z' }],
    ['path', { d: 'M 16.39 13.30 L 34.14 9.52 A 17.6 17.6 0 0 0 19.93 2.40 Z' }],
    ['path', { d: 'M 24.00 13.52 L 36.14 27.01 A 17.6 17.6 0 0 0 35.21 11.14 Z' }]
  ]
);

const createClockIcon = doc => createSvg(
  doc,
  {
    class: 'time-icon', width: '13', height: '13', viewBox: '0 0 24 24',
    fill: 'none', stroke: 'currentColor', 'stroke-width': '2.1',
    'stroke-linecap': 'round', 'stroke-linejoin': 'round'
  },
  [
    ['circle', { cx: '12', cy: '12', r: '10' }],
    ['polyline', { points: '12 6 12 12 16 14' }]
  ]
);

// Drawn, not a CSS border: browsers round a border's width down to whole pixels, which made
// it thinner than the text beside it. The same size as the dashboard's Back arrow.
const createArrowIcon = doc => createSvg(
  doc,
  {
    width: '12', height: '7', viewBox: '0 0 14 8',
    fill: 'none', stroke: 'currentColor', 'stroke-width': '2',
    'stroke-linecap': 'round', 'stroke-linejoin': 'round'
  },
  [['polyline', { points: '1 1 7 7 13 1' }]]
);

const createStatusSvg = (doc, tone) => {
  const base = {
    width: '18', height: '18', viewBox: '0 0 24 24',
    fill: 'none', stroke: 'currentColor', 'stroke-width': tone === 'green' ? '2.5' : '2.2',
    'stroke-linecap': 'round', 'stroke-linejoin': 'round'
  };
  if (tone === 'green') return createSvg(doc, base, [['polyline', { points: '20 6 9 17 4 12' }]]);
  if (tone === 'amber') {
    return createSvg(doc, base, [
      ['circle', { cx: '12', cy: '12', r: '10' }],
      ['polyline', { points: '12 6 12 12 16 14' }]
    ]);
  }
  if (tone === 'slate') {
    return createSvg(doc, base, [
      ['circle', { cx: '12', cy: '12', r: '10' }],
      ['line', { x1: '10', y1: '15', x2: '10', y2: '9' }],
      ['line', { x1: '14', y1: '15', x2: '14', y2: '9' }]
    ]);
  }
  return createSvg(doc, base, [
    ['circle', { cx: '12', cy: '12', r: '10' }],
    ['line', { x1: '12', y1: '8', x2: '12', y2: '12' }],
    ['line', { x1: '12', y1: '16', x2: '12.01', y2: '16' }]
  ]);
};

const toneOf = (messageTitle, messageText = '') => {
  if (messageTitle === 'Thank you') return messageText.includes('could not be saved') ? 'amber' : 'green';
  if (messageTitle === 'Time is up') return 'amber';
  if (messageTitle === 'This task has ended') return 'slate';
  return 'red';
};

const addStyle = (root, doc) => {
  try {
    // Not subject to the site's Content-Security-Policy, as a style element would be.
    const sheet = new doc.defaultView.CSSStyleSheet();
    sheet.replaceSync(STYLE);
    root.adoptedStyleSheets = [sheet];
  } catch (error) {
    const style = doc.createElement('style');
    style.textContent = STYLE;
    root.append(style);
  }
};

const clock = milliseconds => {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')} left`;
};

/**
 * Shows the panel and returns { showTime, showMessage, setBusy, remove }.
 *
 * @param {string} options.title
 * @param {string} options.text            the instructions, or a message
 * @param {Function} [options.onEnd]       called with 'done' or 'gave_up'; without it there are
 *   no buttons
 * @param {object} [options.attachShadow]  for tests, which need to look inside
 */
export const createTaskPanel = ({
  title, text, onEnd, doc = document, attachShadow = host => host.attachShadow({ mode: 'closed' })
}) => {
  const host = doc.createElement('div');
  host.setAttribute(PANEL_ATTRIBUTE, '');
  host.className = 'bl-block';
  // Takes no room on the page, so the recording's layout is the site's own.
  host.style.cssText = 'display:block;position:absolute;width:0;height:0;';
  const root = attachShadow(host);
  addStyle(root, doc);

  const element = (tag, className, content = '') => {
    const node = doc.createElement(tag);
    if (className) node.className = className;
    node.textContent = content;
    return node;
  };
  const button = (className, label, onClick) => {
    const node = element('button', className, label);
    node.type = 'button';
    node.addEventListener('click', onClick);
    return node;
  };

  const panel = element('section', onEnd ? 'panel' : 'panel is-message');
  panel.setAttribute('aria-label', 'Study task');
  const statusIcon = element('span', 'status-icon');
  statusIcon.setAttribute('aria-hidden', 'true');
  const setStatusTone = (messageTitle, messageText) => {
    const tone = toneOf(messageTitle, messageText);
    statusIcon.className = `status-icon is-${tone}`;
    statusIcon.replaceChildren(createStatusSvg(doc, tone));
    statusIcon.hidden = false;
  };
  if (onEnd) statusIcon.hidden = true;
  else setStatusTone(title, text);
  const heading = element('h2', '', title);
  const copy = element('p', '', text);
  const body = element('div', 'body');
  body.setAttribute('aria-live', 'polite');
  body.append(copy);

  const sep = element('span', 'sep', '·');
  sep.hidden = true;
  const time = element('span', 'time');
  time.hidden = true;
  let widestTime = 0;
  const timeWrap = element('span', 'time-wrap');
  timeWrap.hidden = true;
  timeWrap.append(createClockIcon(doc), time);

  const meta = element('div', 'meta');
  meta.hidden = !onEnd;
  meta.append(createApertureIcon(doc), element('span', 'eyebrow-label', 'Current task'), sep, timeWrap);

  const titleCol = element('div', 'title-col');
  titleCol.append(meta, heading);

  const actions = element('div', 'actions');
  actions.hidden = !onEnd;
  actions.append(
    button('done', 'I’m done', () => onEnd('done')),
    button('give-up', 'Give up', () => onEnd('gave_up'))
  );
  // It can cover something the task needs, so it folds down to its title.
  const toggle = button('toggle', '', () => {
    const collapsed = !body.hidden;
    body.hidden = collapsed;
    actions.hidden = collapsed || !onEnd;
    panel.classList.toggle('is-collapsed', collapsed);
    toggle.setAttribute('aria-label', collapsed ? 'Show the task' : 'Hide the task');
    toggle.setAttribute('aria-expanded', String(!collapsed));
  });
  toggle.append(createArrowIcon(doc));
  toggle.setAttribute('aria-label', 'Hide the task');
  toggle.setAttribute('aria-expanded', 'true');
  toggle.hidden = !onEnd;
  const head = element('div', 'head');
  head.append(titleCol, toggle);
  panel.append(statusIcon, head, body, actions);
  root.append(panel);

  // Beside the body: frameworks that own the body leave it alone there. The site's own
  // handlers, such as one that closes a menu on any click, do not hear of the panel.
  ['click', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'touchstart', 'touchend', 'keydown', 'keyup']
    .forEach(name => host.addEventListener(name, event => event.stopPropagation()));
  doc.documentElement.append(host);

  return {
    showTime(milliseconds) {
      sep.hidden = false;
      timeWrap.hidden = false;
      time.hidden = false;
      time.textContent = clock(milliseconds);
      const width = time.getBoundingClientRect?.().width || 0;
      if (width > widestTime) {
        widestTime = width;
        time.style.minWidth = `${width}px`;
      }
    },
    // Replaces the task with a message; there is nothing left to press.
    showMessage(newTitle, newText) {
      panel.classList.remove('is-collapsed');
      panel.classList.add('is-message');
      setStatusTone(newTitle, newText);
      heading.textContent = newTitle;
      copy.textContent = newText;
      meta.hidden = true;
      sep.hidden = true;
      timeWrap.hidden = true;
      time.hidden = true;
      body.hidden = false;
      actions.hidden = true;
      toggle.hidden = true;
    },
    setBusy(label) {
      panel.classList.remove('is-collapsed');
      actions.querySelectorAll('button').forEach(node => { node.disabled = true; });
      actions.querySelector('.done').textContent = label;
      body.hidden = false;
      actions.hidden = false;
    },
    remove: () => host.remove()
  };
};
