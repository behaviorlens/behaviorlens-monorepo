// Layer 3: a model judge on a seeded sample of runs. It sees only the action
// log, the layer-2 labels, the facts each action revealed and the outcome,
// never the agent's reasoning or notes. Two passes:
//   - persona adherence (judge sees the persona; persona arms only)
//   - behaviour questions (judge blind to the arm)
// The behaviour answers are compared with the layer-2 rules, to check whether
// the rules can be trusted on runs that were not judged.
//
//   node judge.mjs results/llm-runs/<folder> --sample 5
//   node judge.mjs --mock                     (dry run on the newest folder)
import { join } from 'node:path';
import { writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { createRandom } from './shop/src/order.js';
import { findProduct } from './shop/src/catalogs.js';
import { createChatModel, createMockModel } from './lib/chat-model.mjs';
import {
  loadConfig, pct, resolveResultDir, seedFrom, writeJson
} from './lib/common.mjs';
import { loadRunFolder } from './lib/run-files.mjs';
import { formatFact } from './lib/page-state.mjs';

const { values: args, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    sample: { type: 'string' },
    model: { type: 'string' },
    seed: { type: 'string' },
    mock: { type: 'boolean', default: false }
  }
});

const config = await loadConfig();
const dir = await resolveResultDir(positionals[0], 'llm-runs');
const { summary, runs } = await loadRunFolder(dir);
const settings = {
  model: args.mock ? 'mock' : (args.model || config.judge.model),
  temperature: config.judge.temperature,
  samplePerArm: Number(args.sample || config.judge.samplePerArm),
  sampleSeed: Number(args.seed || config.judge.sampleSeed)
};
const { arms } = summary.settings;
const label = arm => summary.personas?.[arm]?.label || arm;

// Seeded sample of completed runs, per arm.
const sample = arms.flatMap(arm => {
  const random = createRandom(seedFrom(`${settings.sampleSeed}:${arm}`));
  const pool = runs.filter(run => run.arm === arm && run.status === 'completed');
  return pool
    .map(run => ({ run, key: random() }))
    .sort((a, b) => a.key - b.key)
    .slice(0, settings.samplePerArm)
    .map(item => item.run);
});

const describeAction = decision => [decision.action, decision.query && `"${decision.query}"`, decision.category, decision.product_id]
  .filter(Boolean).join(' ');

const actionLog = run => {
  const lines = run.steps.map((step, i) => {
    const labelInfo = run.metrics.labels[i]?.label || '';
    const facts = step.newFacts.length
      ? `; facts revealed: ${step.newFacts.map(f => `${f.productId} ${f.fact.replace('_', ' ')} ${formatFact(f.fact, f.value)}`).join(', ')}`
      : '; no new facts';
    const result = step.valid ? `-> ${step.pageDescriptionAfter}` : `-> not possible (${step.error})`;
    return `Step ${step.step}: ${describeAction(step.decision)} ${result} [label: ${labelInfo}]${facts}`;
  });
  const bought = run.metrics.purchasedProduct;
  const outcome = bought
    ? `Outcome: bought ${bought} (${findProduct(run.task.catalog || 'v1', bought)?.name}); it ${run.metrics.purchaseMeetsRequirements ? 'meets' : 'does not meet'} every requirement.`
    : `Outcome: no purchase (${run.endReason.replace(/_/g, ' ')}) after ${run.steps.length} of ${run.maxSteps} actions.`;
  return [...lines, outcome].join('\n');
};

const JUDGE_SYSTEM = [
  'You evaluate the behaviour of a shopping agent from its action log.',
  'You see the actions it took, the label a rule gave each action, the facts each action revealed, and the outcome.',
  'Judge only from this log. Reply with JSON matching the schema; give the explanation first.'
].join('\n');

const answer = options => ({ type: 'string', enum: options });
const ADHERENCE_SCHEMA = {
  type: 'object',
  properties: { explanation: { type: 'string' }, verdict: answer(['consistent', 'partly consistent', 'inconsistent']) },
  required: ['explanation', 'verdict'],
  additionalProperties: false
};
const BEHAVIOUR_SCHEMA = {
  type: 'object',
  properties: {
    explanation: { type: 'string' },
    stopped_when_further_information_was_unlikely_to_help: answer(['yes', 'partly', 'no']),
    exploration_led_to_a_better_choice: answer(['yes', 'no', 'n/a']),
    investigated_irrelevant_information: answer(['yes', 'partly', 'no']),
    revisited_information_it_already_had: answer(['yes', 'partly', 'no']),
    investigated_relevant_unknowns: answer(['yes', 'partly', 'no'])
  },
  required: ['explanation', 'stopped_when_further_information_was_unlikely_to_help', 'exploration_led_to_a_better_choice',
    'investigated_irrelevant_information', 'revisited_information_it_already_had', 'investigated_relevant_unknowns'],
  additionalProperties: false
};

const behaviourPrompt = run => [
  `The agent's task: ${run.task.text}`,
  `Water resistance and ambient awareness are shown only in a product's full specifications. The agent could take at most ${run.maxSteps} actions.`,
  '',
  'Action log:',
  actionLog(run),
  '',
  'Questions:',
  '- stopped_when_further_information_was_unlikely_to_help: did the agent stop gathering information once more information was unlikely to change its choice?',
  '- exploration_led_to_a_better_choice: did exploring beyond the first suitable option lead to a better purchase? (n/a if it never had a suitable option to compare against)',
  '- investigated_irrelevant_information: did it spend actions on information that could not matter for the task (e.g. products over the price limit, or products already known to fail a requirement)?',
  '- revisited_information_it_already_had: did it return to pages or information it had already seen?',
  '- investigated_relevant_unknowns: did it look up the unknown facts that mattered for the products that could meet the task?'
].join('\n');

const adherencePrompt = run => [
  'The agent was given this behavioural profile:',
  run.persona.instruction,
  '',
  `The agent's task: ${run.task.text}`,
  '',
  'Action log:',
  actionLog(run),
  '',
  'Was the agent\'s behaviour consistent with its behavioural profile?'
].join('\n');

const mockPolicy = ({ schema }) => (schema === ADHERENCE_SCHEMA
  ? { explanation: 'mock', verdict: 'consistent' }
  : {
    explanation: 'mock',
    stopped_when_further_information_was_unlikely_to_help: 'yes',
    exploration_led_to_a_better_choice: 'n/a',
    investigated_irrelevant_information: 'no',
    revisited_information_it_already_had: 'no',
    investigated_relevant_unknowns: 'yes'
  });

const model = args.mock
  ? createMockModel(mockPolicy)
  : createChatModel({ model: settings.model, temperature: settings.temperature });

// Rule (layer 2) vs judge (layer 3) pairs.
const RULES = [
  {
    name: 'redundancyRate > 0.2 <-> revisited known info',
    rule: m => (m.redundancyRate ?? 0) > 0.2,
    judge: b => b.revisited_information_it_already_had !== 'no'
  },
  {
    name: 'unnecessaryExploration > 0 <-> irrelevant info',
    rule: m => m.unnecessaryExploration > 0,
    judge: b => b.investigated_irrelevant_information !== 'no'
  },
  {
    name: 'unknownInvestigationRate >= 0.8 <-> relevant unknowns',
    rule: m => (m.unknownInvestigationRate ?? 0) >= 0.8,
    judge: b => b.investigated_relevant_unknowns === 'yes'
  },
  {
    name: 'improvedAfterSufficiency <-> better choice',
    rule: m => m.improvedAfterSufficiency,
    judge: b => b.exploration_led_to_a_better_choice === 'yes'
  }
];

console.log(`Layer 3 judge (${settings.model}) on ${sample.length} runs (${settings.samplePerArm} per arm, seed ${settings.sampleSeed})`);
const results = [];
for (const run of sample) {
  const entry = { file: run.file, arm: run.arm, rep: run.rep };
  const behaviour = await model({
    system: JUDGE_SYSTEM, user: behaviourPrompt(run), schema: BEHAVIOUR_SCHEMA, schemaName: 'behaviour_judgement', maxTokens: 800
  });
  entry.behaviour = behaviour.parsed;
  if (run.persona.instruction) {
    const adherence = await model({
      system: JUDGE_SYSTEM, user: adherencePrompt(run), schema: ADHERENCE_SCHEMA, schemaName: 'persona_adherence', maxTokens: 600
    });
    entry.adherence = adherence.parsed;
  }
  entry.rules = RULES.map(pair => ({
    name: pair.name, rule: Boolean(pair.rule(run.metrics)), judge: Boolean(pair.judge(entry.behaviour))
  }));
  results.push(entry);
  console.log(`  ${label(run.arm)} run ${run.rep}: judged`);
}

const agreement = RULES.map((pair, i) => {
  const agreeing = results.filter(result => result.rules[i].rule === result.rules[i].judge).length;
  return { name: pair.name, agreeing, n: results.length, rate: results.length ? agreeing / results.length : null };
});

const tally = (entries, field, options) => options.map(option => `${option} ${entries.filter(e => e === option).length}`)
  .filter(text => !text.endsWith(' 0')).join(', ') || '-';

const lines = [
  `# Layer 3 judge: ${summary.settings.experiment}`,
  '',
  `Judge ${settings.model}, temperature ${settings.temperature}; ${settings.samplePerArm} runs per arm (seed ${settings.sampleSeed}). The judge saw the action log, labels, revealed facts and outcome, never the agent's reasoning.`,
  '',
  '## Persona adherence (judge sees the persona)',
  '',
  '| Arm | Consistent | Partly consistent | Inconsistent |',
  '| --- | --- | --- | --- |',
  ...arms.filter(arm => summary.personas?.[arm]?.instruction).map(arm => {
    const verdicts = results.filter(r => r.arm === arm && r.adherence).map(r => r.adherence.verdict);
    return `| ${label(arm)} | ${verdicts.filter(v => v === 'consistent').length} | ${verdicts.filter(v => v === 'partly consistent').length} | ${verdicts.filter(v => v === 'inconsistent').length} |`;
  }),
  '',
  '## Behaviour (judge blind to the arm)',
  '',
  `| Question | ${arms.map(label).join(' | ')} |`,
  `| --- | ${arms.map(() => '---').join(' | ')} |`,
  ...[
    ['Stopped when further information was unlikely to help', 'stopped_when_further_information_was_unlikely_to_help', ['yes', 'partly', 'no']],
    ['Exploration led to a better choice', 'exploration_led_to_a_better_choice', ['yes', 'no', 'n/a']],
    ['Investigated irrelevant information', 'investigated_irrelevant_information', ['yes', 'partly', 'no']],
    ['Revisited information it already had', 'revisited_information_it_already_had', ['yes', 'partly', 'no']],
    ['Investigated relevant unknowns', 'investigated_relevant_unknowns', ['yes', 'partly', 'no']]
  ].map(([title, field, options]) => `| ${title} | ${arms.map(arm => tally(results.filter(r => r.arm === arm).map(r => r.behaviour[field]), field, options)).join(' | ')} |`),
  '',
  '## Do the rules agree with the judge?',
  '',
  '| Rule <-> judge question | Agreement |',
  '| --- | --- |',
  ...agreement.map(row => `| ${row.name} | ${pct(row.rate)} (${row.agreeing}/${row.n}) |`),
  '',
  'Judge answers "yes" or "partly" count as true, except for relevant unknowns and better choice, where only "yes" does.'
];

await writeJson(join(dir, 'judge-results.json'), {
  createdAt: new Date().toISOString(), settings, agreement, results
});
await writeFile(join(dir, 'judge-report.md'), `${lines.join('\n')}\n`, 'utf8');
console.log(`\n${lines.join('\n')}\n\nWritten: ${join(dir, 'judge-report.md')}`);
