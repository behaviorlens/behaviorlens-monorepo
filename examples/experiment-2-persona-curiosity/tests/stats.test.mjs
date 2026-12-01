import { describe, expect, it } from 'vitest';
import {
  fisherExact, hedgesG, holm, welchTTest
} from '../lib/stats.mjs';

describe('fisherExact', () => {
  it('matches the report\'s scenario-level test (5/6 vs 0/6, p = 0.015)', () => {
    expect(fisherExact(5, 1, 0, 6)).toBeCloseTo(12 / 792, 6);
  });

  it('gives p = 1 for identical proportions', () => {
    expect(fisherExact(3, 3, 3, 3)).toBeCloseTo(1, 6);
  });

  it('is small for 14/15 vs 5/15 purchases', () => {
    const p = fisherExact(14, 1, 5, 10);
    expect(p).toBeGreaterThan(0.001);
    expect(p).toBeLessThan(0.003);
  });
});

describe('welchTTest', () => {
  it('matches a known Welch result', () => {
    const { t, df, p } = welchTTest([1, 2, 3, 4, 5], [2, 4, 6, 8, 10]);
    expect(t).toBeCloseTo(-1.897, 3);
    expect(df).toBeCloseTo(5.882, 3);
    expect(p).toBeCloseTo(0.1075, 3);
  });

  it('handles zero variance', () => {
    expect(welchTTest([1, 1, 1], [1, 1, 1]).p).toBe(1);
    expect(welchTTest([1, 1, 1], [2, 2, 2]).p).toBe(0);
  });
});

describe('hedgesG', () => {
  it('applies the small-sample correction', () => {
    expect(hedgesG([2, 4, 6], [1, 2, 3])).toBeCloseTo(1.0119, 3);
  });
});

describe('holm', () => {
  it('adjusts step-down and keeps input order', () => {
    const adjusted = holm([0.01, 0.04, 0.03]);
    expect(adjusted[0]).toBeCloseTo(0.03, 10);
    expect(adjusted[1]).toBeCloseTo(0.06, 10);
    expect(adjusted[2]).toBeCloseTo(0.06, 10);
  });
});
