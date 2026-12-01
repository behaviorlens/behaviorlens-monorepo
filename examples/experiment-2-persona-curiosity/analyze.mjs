// Layers 1 and 2 for a Phase B run folder: all metrics per arm, contrasts
// against the baseline arm, primary metrics with Holm correction, outcomes and
// action labels. Writes metrics-analysis.json and metrics-analysis.md.
//
//   node analyze.mjs results/llm-runs/<folder>      (default: the newest folder)
import { join } from 'node:path';
import { writeFile } from 'node:fs/promises';
import { resolveResultDir, writeJson, pct } from './lib/common.mjs';
import { loadRunFolder } from './lib/run-files.mjs';
import { BINARY_METRICS, LABELS, analyzeRuns } from './lib/analysis.mjs';
import { round } from './lib/stats.mjs';

const dir = await resolveResultDir(process.argv[2], 'llm-runs');
const { summary, runs } = await loadRunFolder(dir);
const { arms, baselineArm } = summary.settings;
const label = arm => summary.personas?.[arm]?.label || arm;
// An experiment may set its own contrasts and primary metrics (v3 does).
const definition = summary.experimentDefinition || {};
const analysis = analyzeRuns(runs, {
  arms, baselineArm, contrasts: definition.contrasts, primaryMetrics: definition.primaryMetrics
});

const fmt = (value, digits = 2) => (Number.isFinite(value) ? String(round(value, digits)) : 'n/a');
const fmtP = p => (Number.isFinite(p) ? (p < 0.001 ? '< 0.001' : p.toFixed(3)) : 'n/a');
const RATE_METRICS = new Set([...BINARY_METRICS, 'acceptableCoverage', 'redundancyRate', 'evidenceGrounding']);
const show = (metric, value) => (RATE_METRICS.has(metric) ? pct(value) : fmt(value));
const showDiff = (metric, value) => (RATE_METRICS.has(metric)
  ? `${value >= 0 ? '+' : ''}${fmt(value * 100, 0)} pts`
  : `${value >= 0 ? '+' : ''}${fmt(value)}`);

const lines = [
  `# Phase B metrics: ${summary.settings.experiment}`,
  '',
  `Folder: \`${dir.split(/[\\/]/).slice(-2).join('/')}\`. Model ${summary.settings.model}, temperature ${summary.settings.temperature}, max ${summary.settings.maxSteps} actions, prompt version \`${summary.settings.promptVersion}\`.`,
  `Phase A validation used: ${typeof summary.validation === 'string' ? summary.validation : summary.validation?.folder}.`,
  '',
  '## Overview',
  '',
  `| Valid runs | ${analysis.overview.validRuns} of ${analysis.overview.runs} (${analysis.overview.errors} errors) |`,
  '| --- | --- |',
  `| Distinct page paths | ${analysis.overview.distinctPagePaths} of ${analysis.overview.validRuns} |`,
  `| Total tokens | ${analysis.overview.totalTokens.toLocaleString('en-US')} |`,
  `| Searches | ${analysis.overview.searches} (${analysis.overview.searchesWithResults} returned results) |`,
  ''
];

analysis.contrasts.forEach(contrast => {
  lines.push(`## Primary metrics: ${label(contrast.arm)} - ${label(contrast.baseline)} (Holm-corrected)`, '');
  lines.push(`| Metric | ${label(contrast.baseline)} | ${label(contrast.arm)} | Diff. | Hedges' g | p | p (Holm) | Sig. |`);
  lines.push('| --- | --- | --- | --- | --- | --- | --- | --- |');
  contrast.primary.forEach(row => {
    const n = ['postSufficiencyActions', 'optionalInfoAfterSufficiency'].includes(row.metric) ? ` (n = ${row.nComparison} vs ${row.nBaseline})` : '';
    lines.push(`| ${row.metric}${n} | ${show(row.metric, row.baselineMean)} | ${show(row.metric, row.comparisonMean)} | ${showDiff(row.metric, row.diff)} | ${fmt(row.g)} | ${fmtP(row.p)} | ${fmtP(row.pHolm)} | ${row.significant ? '**yes**' : 'no'} |`);
  });
  lines.push('', 'Yes/no metrics (taskSuccess, boughtBest, ...) use Fisher\'s exact test; the others use Welch\'s t-test. Measures counted after sufficiency use only runs that fully verified an acceptable product.', '');
});

const first = analysis.contrasts[0];
if (first) {
  lines.push(`## Secondary metrics (${label(first.arm)} - ${label(first.baseline)}, uncorrected)`, '');
  lines.push(`| Metric | ${arms.map(label).join(' | ')} | Diff. | g | p |`);
  lines.push(`| --- | ${arms.map(() => '---').join(' | ')} | --- | --- | --- |`);
  // Rows that are zero in every arm (e.g. v3-only measures on a v1/v2 run) are left out.
  first.secondary.filter(row => arms.some(arm => analysis.perArm[arm].metrics[row.metric].mean)).forEach(row => {
    const means = arms.map(arm => show(row.metric, analysis.perArm[arm].metrics[row.metric].mean));
    lines.push(`| ${row.label} | ${means.join(' | ')} | ${showDiff(row.metric, row.diff)} | ${fmt(row.g)} | ${fmtP(row.p)} |`);
  });
  lines.push('');
}

lines.push('## Decisions', '');
lines.push(`| | ${arms.map(label).join(' | ')} |`);
lines.push(`| --- | ${arms.map(() => '---').join(' | ')} |`);
const row = (name, fn) => lines.push(`| ${name} | ${arms.map(arm => fn(analysis.perArm[arm])).join(' | ')} |`);
row('Bought a product', a => `${a.decisions.bought} / ${a.runs}`);
row('Products bought', a => Object.entries(a.decisions.boughtCounts).map(([id, count]) => `${id} x${count}`).join(', ') || '-');
row('Bought a product failing a requirement', a => (a.decisions.failingPurchases.length ? `${a.decisions.failingPurchases.length} (${a.decisions.failingPurchases.join(', ')})` : '0'));
row('Mean quality of purchases made', a => fmt(a.decisions.meanQualityOfPurchases));
row('Bought a different product than reasoned', a => a.decisions.boughtDifferentThanReasoned);
row('Tokens per successful run', a => (a.decisions.tokensPerSuccessfulRun ? Math.round(a.decisions.tokensPerSuccessfulRun).toLocaleString('en-US') : 'n/a'));
lines.push('');
lines.push(`Purchase rate, Fisher exact: ${analysis.purchaseRateTests.map(test => `${label(test.a)} vs ${label(test.b)} p = ${fmtP(test.p)}`).join('; ')}.`, '');

lines.push('## Runs without a purchase', '');
lines.push(`| | ${arms.map(label).join(' | ')} |`);
lines.push(`| --- | ${arms.map(() => '---').join(' | ')} |`);
row('Runs without a purchase', a => a.nonPurchase.runs);
row('Ran out of the action budget', a => a.nonPurchase.budgetExhausted);
row('Chose finish', a => a.nonPurchase.finish);
row('Invalid / repeated actions', a => a.nonPurchase.invalidOrRepeated);
row('Had fully verified an acceptable product', a => `${a.nonPurchase.hadAcceptableVerified} of ${a.nonPurchase.runs}`);
row('Had fully verified the best product', a => `${a.nonPurchase.hadBestVerified} of ${a.nonPurchase.runs}`);
lines.push('');

lines.push('## Action labels (layer 2, totals)', '');
lines.push(`| Label | ${arms.map(label).join(' | ')} |`);
lines.push(`| --- | ${arms.map(() => '---').join(' | ')} |`);
LABELS.filter(name => name !== 'optional-info' || arms.some(arm => analysis.perArm[arm].labels[name]))
  .forEach(name => row(`\`${name}\``, a => a.labels[name]));
row('... opened an over-budget product', a => a.labels.openedOverBudget);
lines.push('');

const jsonRuns = runs.map(run => ({
  file: run.file, arm: run.arm, rep: run.rep, status: run.status, metrics: { ...run.metrics, labels: undefined }
}));
await writeJson(join(dir, 'metrics-analysis.json'), { createdAt: new Date().toISOString(), ...analysis, runs: jsonRuns });
await writeFile(join(dir, 'metrics-analysis.md'), `${lines.join('\n')}\n`, 'utf8');
console.log(lines.join('\n'));
console.log(`\nWritten: ${join(dir, 'metrics-analysis.md')}`);
