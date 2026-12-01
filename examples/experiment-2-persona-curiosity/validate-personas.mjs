// Phase A: validate the personas on short decision scenarios before shopping.
// 3 arms x 8 scenarios x reps decisions. Option order is shuffled per scenario
// and repetition, identically across arms. A persona may be used in Phase B
// only after it passes the criteria in experiment-config.json.
//
//   node validate-personas.mjs --model gpt-4.1-mini --reps 10
//   node validate-personas.mjs --mock --reps 2        (dry run, no API calls)
import { join } from 'node:path';
import { writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { createRandom } from './shop/src/order.js';
import { createChatModel, createMockModel } from './lib/chat-model.mjs';
import {
  assertCompilerChecks, loadCompiledPersonas, loadConfig, makeOutputDir, pct, runPool, seedFrom, stamp, writeJson
} from './lib/common.mjs';
import { resolveArm } from './lib/persona-compiler.mjs';
import { PHASE_A_SYSTEM, SCENARIOS, choiceSchema } from './lib/scenarios.mjs';
import { analyzeValidation } from './lib/validation-analysis.mjs';
import { round } from './lib/stats.mjs';

const { values: args } = parseArgs({
  options: {
    model: { type: 'string' },
    reps: { type: 'string' },
    temperature: { type: 'string' },
    concurrency: { type: 'string', default: '4' },
    mock: { type: 'boolean', default: false }
  }
});

const config = await loadConfig();
const settings = {
  model: args.mock ? 'mock' : (args.model || config.validation.model),
  temperature: args.temperature !== undefined ? Number(args.temperature) : config.validation.temperature,
  reps: Number(args.reps || config.validation.reps),
  arms: config.validation.arms,
  criteria: config.validation.criteria
};

const compiled = await loadCompiledPersonas(config);
assertCompilerChecks(compiled);
const arms = settings.arms.map(armId => resolveArm(compiled, armId));

const LETTERS = ['A', 'B', 'C', 'D'];

const shuffledOptions = (scenario, rep) => {
  const random = createRandom(seedFrom(`${scenario.id}:${rep}`));
  const options = [...scenario.options];
  for (let i = options.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [options[i], options[j]] = [options[j], options[i]];
  }
  return options;
};

const systemPrompt = arm => (arm.instruction ? `${PHASE_A_SYSTEM}\n\n${arm.instruction}` : PHASE_A_SYSTEM);

const userMessage = (scenario, options, arm) => [
  `Situation: ${scenario.situation}`,
  '',
  'Options:',
  ...options.map((option, i) => `${LETTERS[i]}) ${option.text}`),
  ...(arm.reminder ? ['', arm.reminder] : [])
].join('\n');

// Dry-run policy: a pseudo-random but repeatable choice. Tests the plumbing only.
const mockPolicy = ({ user, schema }) => {
  const letters = schema.properties.choice.enum;
  const choice = letters[seedFrom(user) % letters.length];
  return { reason: 'mock decision', choice };
};

const model = args.mock
  ? createMockModel(mockPolicy)
  : createChatModel({ model: settings.model, temperature: settings.temperature });

const jobs = [];
for (let rep = 0; rep < settings.reps; rep += 1) {
  for (const scenario of SCENARIOS) {
    const options = shuffledOptions(scenario, rep);
    for (const arm of arms) {
      jobs.push({ rep, scenario, options, arm });
    }
  }
}

const outDir = await makeOutputDir('persona-validation', stamp());
console.log(`Phase A: ${jobs.length} decisions (${arms.length} arms x ${SCENARIOS.length} scenarios x ${settings.reps} reps), model ${settings.model}`);
console.log(`Output: ${outDir}`);

let done = 0;
const tokens = { input: 0, output: 0 };
const decisions = await runPool(jobs, Number(args.concurrency), async ({
  rep, scenario, options, arm
}) => {
  const letters = LETTERS.slice(0, options.length);
  const system = systemPrompt(arm);
  const user = userMessage(scenario, options, arm);
  const record = {
    arm: arm.id,
    personaVersion: arm.version,
    scenarioId: scenario.id,
    scenarioType: scenario.type,
    rep,
    optionOrder: options.map(option => option.kind),
    system,
    user
  };
  try {
    const result = await model({
      system, user, schema: choiceSchema(letters), schemaName: 'scenario_choice', maxTokens: 400
    });
    const index = letters.indexOf(result.parsed.choice);
    tokens.input += result.usage.input;
    tokens.output += result.usage.output;
    Object.assign(record, {
      choice: result.parsed.choice,
      kind: options[index]?.kind || null,
      reason: result.parsed.reason,
      usage: result.usage
    });
  } catch (error) {
    record.error = String(error.message || error);
    record.kind = null;
  }
  done += 1;
  if (done % 24 === 0 || done === jobs.length) {
    console.log(`  ${done}/${jobs.length} decisions`);
  }
  return record;
});

const analysis = analyzeValidation(decisions, {
  arms: settings.arms, criteria: settings.criteria
});

const summary = {
  phase: 'A',
  createdAt: new Date().toISOString(),
  settings,
  personas: Object.fromEntries(arms.map(arm => [arm.id, { label: arm.label, version: arm.version, instruction: arm.instruction, reminder: arm.reminder }])),
  compilerChecks: compiled.checks,
  tokens,
  failedCalls: decisions.filter(d => d.error).length,
  verdict: { pass: analysis.pass, checks: analysis.checks },
  byArm: analysis.byArm,
  scenarioLevel: analysis.scenarioLevel,
  perScenario: analysis.perScenario
};

const lines = [
  `# Phase A: persona validation (${settings.model})`,
  '',
  `Verdict: **${analysis.pass ? 'validated' : 'NOT validated'}**. ${jobs.length} decisions, ${summary.failedCalls} failed calls, ${tokens.input + tokens.output} tokens.`,
  '',
  '| Check | Value | Pass |',
  '| --- | --- | --- |',
  ...analysis.checks.map(check => `| ${check.name} | ${check.value} | ${check.pass ? 'yes' : 'no'} |`),
  `| Scenario-level test (conservative unit) | ${analysis.scenarioLevel.high}/${analysis.scenarioLevel.of} vs ${analysis.scenarioLevel.low}/${analysis.scenarioLevel.of}, p = ${round(analysis.scenarioLevel.p, 3)} | (reported) |`,
  '',
  '## Choices per arm',
  '',
  '| Arm | Exploratory choice (optional) | Investigates optional info | Commits immediately | Checks required info |',
  '| --- | --- | --- | --- | --- |',
  ...arms.map(arm => {
    const s = analysis.byArm[arm.id];
    return `| ${arm.label} | ${pct(s.exploratoryRate)} | ${pct(s.investigatesRate)} | ${pct(s.commitsRate)} | ${pct(s.checksRequiredRate)} |`;
  }),
  '',
  '## Per scenario',
  '',
  `| Scenario | Value / cost / relevance | ${arms.map(arm => arm.label).join(' | ')} |`,
  `| --- | --- | ${arms.map(() => '---').join(' | ')} |`,
  ...analysis.perScenario.map(row => `| ${row.title} | ${row.profile} | ${arms.map(arm => row.arms[arm.id].text).join(' | ')} |`),
  '',
  '## Personas',
  '',
  ...arms.filter(arm => arm.instruction).map(arm => `- ${arm.label}: version \`${arm.version}\``)
];

await writeJson(join(outDir, 'decisions.json'), decisions);
await writeJson(join(outDir, 'summary.json'), summary);
await writeFile(join(outDir, 'validation-report.md'), `${lines.join('\n')}\n`, 'utf8');

console.log('');
analysis.checks.forEach(check => console.log(`  ${check.pass ? 'PASS' : 'FAIL'}  ${check.name}: ${check.value}`));
console.log(`\nVerdict: ${analysis.pass ? 'validated' : 'NOT validated'} (${outDir})`);
if (settings.reps < config.validation.reps) {
  // Too few decisions for the significance check to mean much; never opens the Phase B gate.
  console.log(`This was a short trial (${settings.reps} of ${config.validation.reps} reps): it does not unlock Phase B.`);
  console.log(`Run the full Phase A with --reps ${config.validation.reps}.`);
} else if (!analysis.pass) {
  console.log('Revise personas.json and run Phase A again before Phase B.');
  process.exitCode = 1;
}
