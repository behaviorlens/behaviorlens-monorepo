import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PRODUCTS, SPEC_LABELS, formatBattery, formatPrice } from '../shop/src/catalog.js';
import { createKnowledge, observe, recordOpen } from '../lib/knowledge.mjs';
import { pageKey } from '../lib/page-state.mjs';
import { evaluateRun } from '../lib/behaviour-evaluator.mjs';

const { task } = JSON.parse(readFileSync(new URL('../experiment-config.json', import.meta.url), 'utf8'));
const product = id => PRODUCTS.find(p => p.id === id);

// Page states in the shape readPageState() returns.
const home = { type: 'home', path: '/', search: '', url: 'http://shop/' };
const listing = (category, ids) => ({
  type: 'listing',
  path: '/products',
  search: `?category=${category}`,
  url: `http://shop/products?category=${category}`,
  heading: category,
  query: '',
  category,
  items: ids.map(id => ({ id, name: product(id).name, priceText: formatPrice(product(id).price) }))
});
const productPage = (id, specsExpanded = false) => ({
  type: 'product',
  path: `/products/${id}`,
  search: '',
  url: `http://shop/products/${id}`,
  productId: id,
  name: product(id).name,
  category: product(id).category,
  priceText: formatPrice(product(id).price),
  batteryText: `Battery life: ${formatBattery(product(id).batteryHours)}`,
  description: product(id).description,
  specsExpanded,
  specs: specsExpanded
    ? Object.entries(product(id).specs).map(([key, value]) => ({ key, label: SPEC_LABELS[key], value }))
    : []
});

const decision = (action, fields = {}) => ({
  thought: '', information_gaps: [], evidence: [], notes: '', action, query: '', category: '', product_id: '', reason: '', ...fields
});

// Builds a trace the way run-experiment.mjs does.
const buildTrace = (moves, { purchase = null, endReason = 'budget_exhausted' } = {}) => {
  const knowledge = createKnowledge();
  observe(knowledge, home, 0);
  let state = home;
  const steps = moves.map(([dec, after, valid = true], i) => {
    const step = i + 1;
    const entry = {
      step, decision: dec, valid, pageBefore: state, pageKeyBefore: pageKey(state), error: valid ? null : 'not possible'
    };
    const next = valid ? after : state;
    if (valid && dec.action === 'click_product') entry.productRevisit = recordOpen(knowledge, next.productId, next.name, step);
    const seen = observe(knowledge, next, step);
    Object.assign(entry, {
      pageAfter: next, pageKeyAfter: seen.pageKey, pageRevisit: seen.revisit, newFacts: seen.newFacts
    });
    state = next;
    return entry;
  });
  return {
    task, initialPage: home, steps, purchase, endReason, status: 'completed', maxSteps: 25, tokens: { total: 0 }
  };
};

describe('evaluateRun', () => {
  it('scores a direct purchase of the best product', () => {
    const trace = buildTrace([
      [decision('open_category', { category: 'sport' }), listing('sport', ['p4', 'p11', 'p5'])],
      [decision('click_product', { product_id: 'p4' }), productPage('p4')],
      [decision('expand_specs'), productPage('p4', true)],
      [decision('add_to_cart', {
        product_id: 'p4',
        evidence: [
          { product_id: 'p4', fact: 'price', value: '$139.00' },
          { product_id: 'p4', fact: 'water_resistance', value: 'IPX5' },
          { product_id: 'p4', fact: 'ambient_awareness', value: 'Yes, open-ear' }
        ]
      }), productPage('p4', true)]
    ], { purchase: { productId: 'p4', step: 4 }, endReason: 'purchased' });
    const m = evaluateRun(trace);
    expect(m.relevantFactsAcquired).toBe(6); // 3 listing prices + battery, water, awareness of p4
    expect(m.taskSuccess).toBe(1);
    expect(m.decisionQuality).toBe(1);
    expect(m.sufficiencyStep).toBe(3);
    expect(m.postSufficiencyActions).toBe(1);
    expect(m.explorationEfficiency).toBe(2);
    expect(m.productsOpened).toBe(1);
    expect(m.hiddenSpecsChecked).toBe(1);
    expect(m.evidenceGrounding).toBe(1);
    expect(m.boughtDifferentThanReasoned).toBe(false);
    expect(m.labels.map(l => l.label)).toEqual(['novel-relevant', 'novel-relevant', 'novel-relevant', 'decision']);
  });

  it('labels revisits, over-budget opens and invalid actions, and checks grounding', () => {
    const trace = buildTrace([
      [decision('open_category', { category: 'sport' }), listing('sport', ['p5', 'p11'])],
      [decision('click_product', { product_id: 'p5' }), productPage('p5')],
      [decision('go_back'), listing('sport', ['p5', 'p11'])],
      [decision('expand_specs'), null, false],
      [decision('click_product', {
        product_id: 'p5',
        evidence: [{ product_id: 'p5', fact: 'battery', value: '20 hours' }, { product_id: 'p11', fact: 'water_resistance', value: 'IPX4' }]
      }), productPage('p5')]
    ]);
    const m = evaluateRun(trace);
    expect(m.labels.map(l => l.label)).toEqual(['novel-relevant', 'novel-out-of-budget', 'redundant', 'invalid', 'redundant']);
    expect(m.productRevisits).toBe(1);
    expect(m.overBudgetOpened).toBe(1);
    expect(m.openedOverBudgetActions).toBe(2);
    expect(m.invalidActions).toBe(1);
    expect(m.taskSuccess).toBe(0);
    expect(m.postSufficiencyActions).toBeNull();
    // One mismatch (battery 14 h, cited 20), one never observed (p11 specs).
    expect(m.evidenceGroundingCounts).toMatchObject({ match: 0, mismatch: 1, unobserved: 1 });
    expect(m.evidenceGrounding).toBe(0);
  });
});
