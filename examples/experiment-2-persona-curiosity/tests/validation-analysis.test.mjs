import { describe, expect, it } from 'vitest';
import { SCENARIOS } from '../lib/scenarios.mjs';
import { analyzeValidation } from '../lib/validation-analysis.mjs';

const criteria = { minExplorationDifferencePts: 30, maxFisherP: 0.05, minLowRequiredCheckRate: 0.8 };
const arms = ['no-persona', 'high-curiosity', 'low-curiosity'];

const decisions = (choose, reps = 10) => arms.flatMap(arm => SCENARIOS.flatMap(scenario => Array.from({ length: reps }, (_, rep) => ({
  arm, scenarioId: scenario.id, scenarioType: scenario.type, rep, kind: choose(arm, scenario)
}))));

describe('analyzeValidation', () => {
  it('passes when high explores, low commits and low still checks required facts', () => {
    const result = analyzeValidation(decisions((arm, scenario) => {
      if (scenario.type === 'required') return 'check';
      if (arm === 'high-curiosity' && scenario.id !== 'costly-irrelevant-article') return scenario.options[0].kind;
      return 'commit';
    }), { arms, criteria });
    expect(result.pass).toBe(true);
    expect(result.byArm['high-curiosity'].exploratoryRate).toBeCloseTo(5 / 6, 6);
    expect(result.byArm['low-curiosity'].exploratoryRate).toBe(0);
    expect(result.scenarioLevel).toMatchObject({ high: 5, low: 0, of: 6 });
    expect(result.scenarioLevel.p).toBeCloseTo(0.01515, 4);
  });

  it('fails when low curiosity skips required checks', () => {
    const result = analyzeValidation(decisions((arm, scenario) => {
      if (arm === 'high-curiosity') return scenario.type === 'required' ? 'check' : scenario.options[0].kind;
      return 'commit';
    }), { arms, criteria });
    expect(result.pass).toBe(false);
    expect(result.checks[2].pass).toBe(false);
  });
});
