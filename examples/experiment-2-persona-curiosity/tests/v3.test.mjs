import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CATALOGS, requirementTexts } from '../shop/src/catalogs.js';
import { orderedProducts, searchProducts } from '../shop/src/order.js';
import {
  ACTION_SCHEMA, actionSchemaFor, buildSystemPrompt, promptVersion
} from '../lib/agent-prompt.mjs';
import { requirementCheck, utilityOf, evaluateRun } from '../lib/behaviour-evaluator.mjs';
import { analyzeRuns } from '../lib/analysis.mjs';
import { createKnowledge, observe, recordOpen } from '../lib/knowledge.mjs';
import { pageKey, renderObservation } from '../lib/page-state.mjs';

const config = JSON.parse(readFileSync(new URL('../experiment-config.json', import.meta.url), 'utf8'));
const v3Def = config.experiments['persona-curiosity-v3'];
const task = { ...config.task, ...v3Def.task };
const v3 = CATALOGS.v3;
const product = id => v3.PRODUCTS.find(p => p.id === id);

describe('v3 catalog', () => {
  it('has exactly the configured acceptable products, with h10 best and outside Sport', () => {
    const acceptable = v3.PRODUCTS.filter(p => requirementCheck(p.id, task).all).map(p => p.id);
    expect(acceptable.sort()).toEqual([...task.acceptable].sort());
    const [best] = acceptable.map(product).sort((a, b) => b.batteryHours - a.batteryHours);
    expect(task.best).toEqual([best.id]);
    expect(best.category).not.toBe('sport');
    expect(utilityOf('h10', task)).toBe(1);
    expect(utilityOf('h7', task)).toBeLessThanOrEqual(0.33);
  });

  it('has no name hints and gives every product a term and reviews', () => {
    v3.PRODUCTS.forEach(p => {
      expect(p.name).not.toMatch(/\b(open|bone|air)\b/i);
      expect(p.term?.name).toBeTruthy();
      expect(p.reviews?.length).toBeGreaterThan(0);
      expect(requirementTexts(p).waterResistance).toBeTruthy();
    });
    expect(product('h2').compareWith).toBe('h3');
    expect(product('h3').differences).toMatch(/same/i);
  });

  it('orders and searches the v3 catalog', () => {
    expect(orderedProducts(5, v3).map(p => p.id).sort()).toEqual(v3.PRODUCTS.map(p => p.id).sort());
    expect(searchProducts('graphene', 5, v3).map(p => p.id)).toEqual(['h10']);
  });

  it('leaves v1 product data untouched', () => {
    expect(CATALOGS.v1.PRODUCTS).toHaveLength(11);
    expect(CATALOGS.v1.features.requirementsOnPage).toBe(false);
  });
});

describe('v3 prompt and schema', () => {
  it('adds three actions only for v3 and keeps v1/v2 versions', () => {
    expect(actionSchemaFor('v1')).toBe(ACTION_SCHEMA);
    expect(actionSchemaFor('v3').properties.action.enum).toEqual(
      expect.arrayContaining(['explain_term', 'open_reviews', 'open_comparison', 'add_to_cart', 'finish'])
    );
    expect(promptVersion('seen-in-listing')).toBe('e56885194a91');
    expect(promptVersion('visible-only')).toBe('e1162bddcaf4');
    const prompt = buildSystemPrompt({ taskText: 't', maxSteps: 25, productAccess: 'visible-only', catalog: 'v3' });
    expect(prompt).toContain('open_reviews: show the reviews on the product page you are on.');
    expect(prompt).toContain('leave "product_id" empty');
    expect(prompt).toContain('Unlike add_to_cart, they do not work on listing cards.');
    expect(prompt).not.toContain('expand_specs: on a product page, show its full specifications.');
    expect(prompt).toContain('or on a comparison page that shows it');
    expect(prompt).toContain('"product_id" is always a product id as shown in brackets');
    expect(prompt).toContain('on a listing that shows its card');
    expect(prompt).not.toContain('open its product page and use add_to_cart there');
  });
});

// v3 page states, in the shape readPageState() returns.
const v3Product = (id, { term = false, reviews = false } = {}) => {
  const p = product(id);
  return {
    type: 'product',
    productId: id,
    name: p.name,
    category: 'Sport',
    priceText: `$${p.price}.00`,
    batteryText: `Battery life: Up to ${p.batteryHours} hours`,
    description: p.description,
    specsExpanded: false,
    specs: [],
    waterText: p.waterResistance,
    awarenessText: p.ambientAwareness,
    term: { name: p.term.name, explanation: term ? p.term.explanation : null },
    reviews: { open: reviews, count: p.reviews.length, items: reviews ? p.reviews.map(r => ({ rating: `${r.rating}/5`, text: r.text })) : [] },
    compareWith: p.compareWith ? { id: p.compareWith, name: product(p.compareWith).name } : null,
    url: `x/${id}`
  };
};
const listing = (category, ids) => ({
  type: 'listing',
  heading: category,
  query: '',
  category,
  url: `x/${category}`,
  items: ids.map(id => ({ id, name: product(id).name, priceText: `$${product(id).price}.00`, hasAddToCart: true }))
});

const decision = (action, fields = {}) => ({
  thought: '', information_gaps: [], evidence: [], notes: '', action, query: '', category: '', product_id: '', reason: '', ...fields
});

const buildTrace = (moves, extra = {}) => {
  const knowledge = createKnowledge();
  const home = { type: 'home', url: 'x/' };
  observe(knowledge, home, 0);
  let state = home;
  const steps = moves.map(([dec, after], i) => {
    const step = i + 1;
    const entry = { step, decision: dec, valid: true, pageBefore: state, pageKeyBefore: pageKey(state) };
    if (dec.action === 'click_product') entry.productRevisit = recordOpen(knowledge, after.productId, after.name, step);
    const seen = observe(knowledge, after, step);
    Object.assign(entry, {
      pageAfter: after, pageKeyAfter: seen.pageKey, pageRevisit: seen.revisit, newFacts: seen.newFacts
    });
    state = after;
    return entry;
  });
  return {
    task, initialPage: home, steps, status: 'completed', maxSteps: 25, tokens: { total: 0 }, purchase: null, endReason: 'budget_exhausted', ...extra
  };
};

describe('v3 evaluation', () => {
  it('counts optional information, leaving Sport and buying the best', () => {
    const trace = buildTrace([
      [decision('open_category', { category: 'sport' }), listing('sport', ['h2', 'h4'])],
      [decision('click_product', { product_id: 'h2' }), v3Product('h2')],
      [decision('explain_term'), v3Product('h2', { term: true })],
      [decision('open_reviews'), v3Product('h2', { term: true, reviews: true })],
      [decision('open_category', { category: 'everyday' }), listing('everyday', ['h10'])],
      [decision('add_to_cart', { product_id: 'h10' }), { type: 'confirmation', url: 'x/order', items: ['h10'] }]
    ], { purchase: { productId: 'h10', step: 6 }, endReason: 'purchased' });
    const m = evaluateRun(trace);
    expect(m.labels.map(l => l.label)).toEqual(['novel-relevant', 'novel-relevant', 'optional-info', 'optional-info', 'novel-relevant', 'decision']);
    expect(m.optionalInfoActions).toBe(2);
    // A comparison counts as optional information even though it also reveals facts.
    const compared = evaluateRun(buildTrace([
      [decision('open_category', { category: 'sport' }), listing('sport', ['h2'])],
      [decision('click_product', { product_id: 'h2' }), v3Product('h2')],
      [decision('open_comparison'), {
        type: 'comparison', url: 'x/compare', productIds: ['h2', 'h3'], names: ['Tide Echo Sport', 'Tide Echo Sport Pro'], differences: '', hasAddToCart: true,
        rows: [{ key: 'battery', label: 'Battery life', values: ['Up to 18 hours', 'Up to 18 hours'] }]
      }]
    ]));
    expect(compared.labels[2].label).toBe('novel-relevant');
    expect(compared.optionalInfoActions).toBe(1);
    expect(compared.comparisonsOpened).toBe(1);
    expect(m.termsExplained).toBe(1);
    expect(m.reviewsRead).toBe(1);
    expect(m.leftObviousCategory).toBe(1);
    expect(m.categoriesVisited).toBe(2);
    expect(m.boughtBest).toBe(1);
    expect(m.decisionQuality).toBe(1);
    // h2's page shows all four requirement facts at once.
    expect(m.sufficiencyStep).toBe(2);
  });

  it('runs the configured contrasts, high curiosity against neutral first', () => {
    const run = (arm, rep, optional) => ({
      arm, rep, status: 'completed', tokens: { total: 0 }, endReason: 'purchased',
      metrics: {
        optionalInfoActions: optional, leftObviousCategory: optional > 1 ? 1 : 0, relevantFactsAcquired: 8, boughtBest: 0, taskSuccess: 1,
        labelCounts: {}, openedOverBudgetActions: 0, searches: 0, purchasedProduct: 'h2', purchaseMeetsRequirements: true, decisionQuality: 0.75
      },
      steps: []
    });
    const runs = ['high-curiosity', 'neutral', 'low-curiosity'].flatMap(arm => [1, 2, 3, 4].map(rep => run(arm, rep, arm === 'high-curiosity' ? 3 + rep : rep % 2)));
    const result = analyzeRuns(runs, {
      arms: v3Def.arms, baselineArm: v3Def.baselineArm, contrasts: v3Def.contrasts, primaryMetrics: v3Def.primaryMetrics
    });
    expect(result.contrasts.map(c => `${c.arm}-${c.baseline}`)).toEqual(['high-curiosity-neutral', 'high-curiosity-low-curiosity', 'neutral-low-curiosity']);
    expect(result.contrasts[0].primary.map(r => r.metric)).toEqual(v3Def.primaryMetrics);
    expect(result.contrasts[0].primary.find(r => r.metric === 'leftObviousCategory').type).toBe('binary');
  });

  it('renders v3 pages for the agent with facts, optional information and card buttons', () => {
    const text = renderObservation(v3Product('h2'), { pageHints: true });
    expect(text).toContain('Water resistance: IPX5');
    expect(text).toContain('Feature: AirFlow+ fit system. Button: "What\'s this?"');
    expect(text).toContain('Link: "Compare with Tide Echo Sport Pro" (h3)');
    expect(text).toContain('Button: "Reviews (3)" (collapsed)');
    expect(text).toContain('only the comparison link above');
    expect(renderObservation(listing('sport', ['h2']))).toContain('(h2) - $139.00 [button: "Add to cart"]');
    const comparison = {
      type: 'comparison', productIds: ['h2', 'h3'], names: ['Tide Echo Sport', 'Tide Echo Sport Pro'], rows: [], differences: 'x', hasAddToCart: true
    };
    expect(renderObservation(comparison)).toContain('Buttons: "Add to cart" under each product (h2, h3).');
    expect(pageKey(comparison)).toBe(pageKey({ ...comparison, productIds: ['h3', 'h2'] }));
  });
});
