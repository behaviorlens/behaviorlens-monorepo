import { apiFetch } from './api-session.mjs';
import { DEFAULTS } from './run-journey.mjs';

export const PROJECT = '/api/v1/projects/demo-shop';

// Check both recording paths before creating tasks or opening any recorded page.
export const checkDemoShop = async () => {
  const response = await apiFetch(DEFAULTS.api, PROJECT);
  if (!response.ok) throw new Error(`Demo Shop is unavailable (HTTP ${response.status}).`);
  const project = await response.json();
  const shop = await fetch(DEFAULTS.site);
  const snippet = (await shop.text()).match(/<script\b[^>]*\bdata-project-key=[^>]*>/i)?.[0];
  const api = new URL(DEFAULTS.api).origin;
  if (!shop.ok || project.slug !== 'demo-shop' || project.ingest_key !== DEFAULTS.key
    || !project.allowed_origins.includes(new URL(DEFAULTS.site).origin)
    || !snippet?.includes(`data-project-key="${project.ingest_key}"`)
    || !snippet.includes(`data-api="${api}"`)) {
    throw new Error('The shop snippet, API and recorder key must all point to Demo Shop.');
  }
};

// Limit simultaneous Chromium contexts on a laptop. Finish in-flight visits on failure.
export const runVisits = async visits => {
  const queue = [...visits];
  const worker = async () => {
    while (queue.length) {
      const visit = queue.shift();
      try {
        await visit();
      } catch (error) {
        queue.length = 0;
        throw error;
      }
    }
  };
  const results = await Promise.allSettled([worker(), worker(), worker()]);
  const failed = results.find(result => result.status === 'rejected');
  if (failed) throw failed.reason;
};
