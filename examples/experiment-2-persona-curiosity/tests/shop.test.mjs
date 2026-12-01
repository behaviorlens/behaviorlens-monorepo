import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PRODUCTS } from '../shop/src/catalog.js';
import { orderedProducts, searchProducts } from '../shop/src/order.js';
import { requirementCheck, utilityOf } from '../lib/behaviour-evaluator.mjs';

const { task } = JSON.parse(readFileSync(new URL('../experiment-config.json', import.meta.url), 'utf8'));

describe('catalog', () => {
  it('has 11 headphones, and only p4 and p11 meet every requirement', () => {
    expect(PRODUCTS).toHaveLength(11);
    const acceptable = PRODUCTS.filter(product => requirementCheck(product.id, task).all).map(product => product.id);
    expect(acceptable.sort()).toEqual([...task.acceptable].sort());
  });

  it('makes p4 the best acceptable product by battery life', () => {
    const [best] = task.acceptable.map(id => PRODUCTS.find(product => product.id === id))
      .sort((a, b) => b.batteryHours - a.batteryHours);
    expect(best.id).toBe(task.best);
    expect(utilityOf('p4', task)).toBe(1);
    expect(utilityOf('p11', task)).toBe(0.5);
    expect(utilityOf('p7', task)).toBeLessThanOrEqual(0.33);
    expect(utilityOf(null, task)).toBe(0);
  });

  it('keeps hidden facts out of visible text', () => {
    PRODUCTS.forEach(product => {
      expect(product.description).not.toMatch(/IPX|water|open-ear|bone conduction|ambient/i);
    });
  });
});

describe('listing order', () => {
  it('is a repeatable permutation for a seed', () => {
    const a = orderedProducts(1234).map(product => product.id);
    expect(orderedProducts(1234).map(product => product.id)).toEqual(a);
    expect([...a].sort()).toEqual(PRODUCTS.map(product => product.id).sort());
    expect(orderedProducts(99).map(product => product.id)).not.toEqual(a);
  });
});

describe('search', () => {
  it('matches words in visible text, with simple stemming', () => {
    const ids = searchProducts('running', 1).map(product => product.id);
    expect(ids).toContain('p11');
    expect(ids).toContain('p3');
  });

  it('does not search hidden specifications', () => {
    expect(searchProducts('IPX4', 1)).toEqual([]);
  });

  it('returns nothing for an empty query', () => {
    expect(searchProducts('  ', 1)).toEqual([]);
  });
});
