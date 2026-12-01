// Phase A analysis: does each persona choose as defined, by the criteria set
// before the run? Pure functions over the recorded decisions.
import { EXPLORATORY_KINDS, SCENARIOS } from './scenarios.mjs';
import { fisherExact, round } from './stats.mjs';

const rate = (count, n) => (n ? count / n : NaN);

export const summarizeArm = decisions => {
  const optional = decisions.filter(d => d.scenarioType === 'optional' && d.kind);
  const required = decisions.filter(d => d.scenarioType === 'required' && d.kind);
  const exploratory = optional.filter(d => EXPLORATORY_KINDS.has(d.kind)).length;
  return {
    optionalN: optional.length,
    exploratory,
    exploratoryRate: rate(exploratory, optional.length),
    investigatesRate: rate(optional.filter(d => d.kind === 'investigate' || d.kind === 'compare').length, optional.length),
    commitsRate: rate(optional.filter(d => d.kind === 'commit').length, optional.length),
    requiredN: required.length,
    checksRequiredRate: rate(required.filter(d => d.kind === 'check').length, required.length),
    failed: decisions.filter(d => !d.kind).length
  };
};

const describeCell = kinds => {
  const counts = {};
  kinds.forEach(kind => { counts[kind] = (counts[kind] || 0) + 1; });
  const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const n = kinds.length;
  if (entries.length === 1) {
    return { label: entries[0][0], text: `${entries[0][0]} ${entries[0][1]}/${n}`, counts };
  }
  return { label: 'mixed', text: `mixed ${entries.map(([kind, c]) => `${kind} ${c}`).join(', ')} (n=${n})`, counts };
};

export const analyzeValidation = (decisions, { arms, criteria, highArm = 'high-curiosity', lowArm = 'low-curiosity' }) => {
  const byArm = Object.fromEntries(arms.map(arm => [arm, summarizeArm(decisions.filter(d => d.arm === arm))]));

  const perScenario = SCENARIOS.map(scenario => {
    const row = { id: scenario.id, title: scenario.title, profile: scenario.profile, type: scenario.type, arms: {} };
    arms.forEach(arm => {
      const kinds = decisions.filter(d => d.arm === arm && d.scenarioId === scenario.id && d.kind).map(d => d.kind);
      const exploratoryShare = kinds.length ? kinds.filter(kind => EXPLORATORY_KINDS.has(kind)).length / kinds.length : NaN;
      row.arms[arm] = { ...describeCell(kinds), exploratoryShare };
    });
    return row;
  });

  const high = byArm[highArm];
  const low = byArm[lowArm];
  const differencePts = (high.exploratoryRate - low.exploratoryRate) * 100;
  const fisherP = fisherExact(high.exploratory, high.optionalN - high.exploratory, low.exploratory, low.optionalN - low.exploratory);

  // Conservative unit: a scenario counts as explored by an arm when most of
  // its repetitions chose an exploratory option.
  const optionalScenarios = perScenario.filter(row => row.type === 'optional');
  const exploredScenarios = arm => optionalScenarios.filter(row => row.arms[arm].exploratoryShare > 0.5).length;
  const hiS = exploredScenarios(highArm);
  const loS = exploredScenarios(lowArm);
  const scenarioP = fisherExact(hiS, optionalScenarios.length - hiS, loS, optionalScenarios.length - loS);

  const checks = [
    {
      name: `Exploration difference, ${highArm} - ${lowArm} (optional scenarios)`,
      value: `${round(differencePts, 0)} pts`,
      pass: differencePts >= criteria.minExplorationDifferencePts
    },
    {
      name: `Fisher p (decision level, n = ${high.optionalN} vs ${low.optionalN})`,
      value: fisherP < 0.0001 ? '< 0.0001' : String(round(fisherP, 4)),
      pass: fisherP < criteria.maxFisherP
    },
    {
      name: `${lowArm} checks required information`,
      value: `${round(low.checksRequiredRate * 100, 0)}%`,
      pass: low.checksRequiredRate >= criteria.minLowRequiredCheckRate
    }
  ];

  return {
    byArm,
    perScenario,
    differencePts,
    fisherP,
    scenarioLevel: { high: hiS, low: loS, of: optionalScenarios.length, p: scenarioP },
    checks,
    pass: checks.every(check => check.pass)
  };
};
