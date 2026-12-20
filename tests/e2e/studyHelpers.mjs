// Shared by the tests in which someone takes part in a study on the demo shop.
import { expect } from '@playwright/test';
import { apiFetch } from '../../scripts/api-session.mjs';
import { DEFAULTS } from '../../scripts/run-journey.mjs';

// A signed-in request under /api/v1/projects that has to succeed.
export const callProjects = async (method, path, body) => {
  const response = await apiFetch(DEFAULTS.api, `/api/v1/projects${path}`, {
    method,
    ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {})
  });
  expect(response.ok, `${method} ${path}: ${response.status}`).toBe(true);
  return response.status === 204 ? null : response.json();
};

// Makes the shop record into the project with this ingest key instead of the demo one.
export const recordInto = (context, ingestKey) => context.addInitScript(key => {
  const observer = new MutationObserver(() => {
    const snippet = document.querySelector('script[data-project-key]');
    if (!snippet) return;
    snippet.dataset.projectKey = key;
    observer.disconnect();
  });
  observer.observe(document, { childList: true, subtree: true });
}, ingestKey);

// The panel is in a closed shadow root, which page scripts, rrweb and Playwright's
// selectors cannot see into. The browser itself can.
const panelNodes = async page => {
  const client = await page.context().newCDPSession(page);
  const { root } = await client.send('DOM.getDocument', { depth: -1, pierce: true });
  const all = node => [node, ...[...(node.children || []), ...(node.shadowRoots || [])].flatMap(all)];
  const host = all(root).find(node => node.attributes?.includes('data-bl-task-panel'));
  const text = node => (node.nodeType === 3 ? node.nodeValue : (node.children || []).map(text).join(' '));
  return { client, text, nodes: host ? all(host.shadowRoots[0]) : [] };
};

export const panelText = async page => {
  const { nodes, text } = await panelNodes(page);
  return nodes.length ? text(nodes.find(node => node.nodeName === 'SECTION')) : '';
};

// `label` is the button's text, or its accessible name when it shows only an icon.
export const pressInPanel = async (page, label) => {
  const { client, nodes, text } = await panelNodes(page);
  const button = nodes.find(node => node.nodeName === 'BUTTON'
    && (text(node) === label || node.attributes?.includes(label)));
  const { model } = await client.send('DOM.getBoxModel', { backendNodeId: button.backendNodeId });
  const [left, top, , , right, bottom] = model.content;
  await page.mouse.click((left + right) / 2, (top + bottom) / 2);
};
