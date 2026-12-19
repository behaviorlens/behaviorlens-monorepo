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
  display: flex; flex-direction: column; width: 320px; max-width: calc(100vw - 32px);
  max-height: min(420px, calc(100vh - 32px)); overflow: hidden;
  border: 1px solid #cfd8ea; border-radius: 14px; background: #fff; color: #0a1551;
  box-shadow: 0 16px 40px rgba(10, 21, 81, 0.22);
  font: 14px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; text-align: left;
}
.head { display: flex; align-items: flex-start; gap: 8px; padding: 12px 8px 12px 16px; }
h2 { flex: 1; margin: 0; padding-top: 3px; font-size: 15px; font-weight: 700; line-height: 1.4; overflow-wrap: anywhere; }
.body { padding: 0 16px; overflow-y: auto; }
p { margin: 0 0 12px; color: #3b4474; white-space: pre-line; overflow-wrap: anywhere; }
.time { padding: 0 16px 10px; color: #5a6390; font-size: 13px; font-variant-numeric: tabular-nums; }
.actions { display: flex; gap: 8px; padding: 12px 16px 16px; border-top: 1px solid #e6ebf5; }
button {
  min-height: 40px; border: 1px solid transparent; border-radius: 8px; padding: 0 14px;
  background: none; color: #0a1551; font: inherit; font-weight: 600; cursor: pointer;
}
button:focus-visible { outline: 3px solid rgba(0, 117, 227, 0.45); outline-offset: 1px; }
button:disabled { cursor: default; opacity: 0.6; }
.done { flex: 1; background: #0066c7; color: #fff; }
.done:hover:not(:disabled) { background: #0057aa; }
.give-up { border-color: #cfd8ea; }
.give-up:hover:not(:disabled), .toggle:hover { background: #f1f5fc; }
.toggle { min-height: 30px; padding: 0 8px; color: #0066c7; font-size: 13px; }
[hidden] { display: none !important; }
@media print { .panel { display: none; } }
`;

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

  const panel = element('section', 'panel');
  panel.setAttribute('aria-label', 'Study task');
  const heading = element('h2', '', title);
  const copy = element('p', '', text);
  const body = element('div', 'body');
  body.setAttribute('aria-live', 'polite');
  body.append(copy);
  const time = element('div', 'time');
  time.hidden = true;
  const actions = element('div', 'actions');
  actions.hidden = !onEnd;
  actions.append(
    button('done', 'I’m done', () => onEnd('done')),
    button('give-up', 'Give up', () => onEnd('gave_up'))
  );
  // It can cover something the task needs, so it folds down to its title.
  const toggle = button('toggle', 'Hide', () => {
    body.hidden = !body.hidden;
    actions.hidden = body.hidden || !onEnd;
    toggle.textContent = body.hidden ? 'Show' : 'Hide';
    toggle.setAttribute('aria-expanded', String(!body.hidden));
  });
  toggle.setAttribute('aria-expanded', 'true');
  toggle.hidden = !onEnd;
  const head = element('div', 'head');
  head.append(heading, toggle);
  panel.append(head, body, time, actions);
  root.append(panel);

  // Beside the body: frameworks that own the body leave it alone there. The site's own
  // handlers, such as one that closes a menu on any click, do not hear of the panel.
  ['click', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'touchstart', 'touchend', 'keydown', 'keyup']
    .forEach(name => host.addEventListener(name, event => event.stopPropagation()));
  doc.documentElement.append(host);

  return {
    showTime(milliseconds) {
      time.hidden = false;
      time.textContent = clock(milliseconds);
    },
    // Replaces the task with a message; there is nothing left to press.
    showMessage(newTitle, newText) {
      heading.textContent = newTitle;
      copy.textContent = newText;
      body.hidden = false;
      time.hidden = true;
      actions.hidden = true;
      toggle.hidden = true;
    },
    setBusy(label) {
      actions.querySelectorAll('button').forEach(node => { node.disabled = true; });
      actions.querySelector('.done').textContent = label;
      body.hidden = false;
      actions.hidden = false;
    },
    remove: () => host.remove()
  };
};
