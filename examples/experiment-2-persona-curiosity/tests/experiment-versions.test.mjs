import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PROMPT_VERSION, buildSystemPrompt, promptVersion } from '../lib/agent-prompt.mjs';
import { renderObservation } from '../lib/page-state.mjs';

const config = JSON.parse(readFileSync(new URL('../experiment-config.json', import.meta.url), 'utf8'));
const v1 = config.experiments['persona-curiosity-v1'];
const v2 = config.experiments['persona-curiosity-v2'];

describe('experiment versions', () => {
  it('keeps the v1 prompt exactly as it was run', () => {
    expect(PROMPT_VERSION).toBe('e56885194a91');
    expect(promptVersion('seen-in-listing')).toBe('e56885194a91');
  });

  it('tells the v2 agent it can only click products on the current page', () => {
    const prompt = buildSystemPrompt({ taskText: 'task', maxSteps: 25, productAccess: 'visible-only' });
    expect(prompt).toContain('it must be shown on the page you are on');
    expect(prompt).not.toContain('any product you have seen in a listing');
    expect(prompt).toContain('finish: leave the shop WITHOUT buying anything; nothing is purchased');
    expect(promptVersion('visible-only')).not.toBe(PROMPT_VERSION);
    const v1Prompt = buildSystemPrompt({ taskText: 'task', maxSteps: 25 });
    expect(v1Prompt).toContain('finish: end the task without buying anything; give the reason in "reason".');
  });

  it('adds the product-page hints only when asked (v2)', () => {
    const productPage = {
      type: 'product', productId: 'p4', name: 'Tide Echo Open Sport', category: 'Sport', priceText: '$139.00',
      batteryText: 'Battery life: Up to 18 hours', description: 'd', specsExpanded: false, specs: []
    };
    const v1 = renderObservation(productPage);
    expect(v1).not.toContain('Links to other products');
    expect(v1).toContain('Button: "Add to cart"\n');
    const v2 = renderObservation(productPage, { pageHints: true });
    expect(v2).toContain('Links to other products: none on this page');
    expect(v2).toContain('Button: "Add to cart" (adds p4)');
  });

  it('differs from v1 only in browsing, labels and description', () => {
    expect(v1).toMatchObject({ input: 'direct', productAccess: 'seen-in-listing', sessionLabelSuffix: 'Harbor & Pine Audio · v1' });
    expect(v2).toMatchObject({
      input: 'human', productAccess: 'visible-only', orderSeedKey: 'persona-curiosity-v1', sessionLabelSuffix: 'Harbor & Pine Audio · v2'
    });
    const strip = ({
      description, sessionLabelSuffix, input, productAccess, orderSeedKey, ...rest
    }) => rest;
    expect(strip(v2)).toEqual(strip(v1));
  });
});
