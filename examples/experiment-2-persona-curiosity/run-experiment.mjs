// Phase B: the shopping experiment. Each run is one LLM agent with one arm's
// persona, shopping in the experiment shop in its own browser context, recorded
// into BehaviorLens. Runs are interleaved across arms; every run file stores the
// exact system prompt and each step's user message.
//
//   node run-experiment.mjs --experiment persona-curiosity-v1 --concurrency 4
//   node run-experiment.mjs --mock --runs 1 --no-record          (dry run)
import { join } from 'node:path';
import { existsSync } from 'node:fs';
import { readdir, rm } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createChatModel, createMockModel } from './lib/chat-model.mjs';
import {
  RESULTS_DIR, assertCompilerChecks, loadCompiledPersonas, loadConfig, makeOutputDir, readJson, runPool, seedFrom, stamp, writeJson
} from './lib/common.mjs';
import { resolveArm } from './lib/persona-compiler.mjs';
import {
  actionSchemaFor, buildSystemPrompt, buildUserMessage, promptVersion
} from './lib/agent-prompt.mjs';
import { createInput } from './lib/browser-input.mjs';
import { getCatalog } from './shop/src/catalogs.js';
import {
  buildInspectedRecord, buildNotes, buildStateSummary, createKnowledge, observe, recordOpen, recordSearch
} from './lib/knowledge.mjs';
import { describePage, pageKey, readPageState, renderObservation } from './lib/page-state.mjs';
import { executeAction } from './lib/browser-actions.mjs';
import { mockAgentPolicy } from './lib/mock-agent.mjs';
import { evaluateRun } from './lib/behaviour-evaluator.mjs';

const { values: args } = parseArgs({
  options: {
    experiment: { type: 'string', default: 'persona-curiosity-v1' },
    concurrency: { type: 'string', default: '4' },
    runs: { type: 'string' },
    steps: { type: 'string' },
    model: { type: 'string' },
    arms: { type: 'string' },
    'shop-url': { type: 'string' },
    'api-url': { type: 'string' },
    'no-record': { type: 'boolean', default: false },
    headed: { type: 'boolean', default: false },
    mock: { type: 'boolean', default: false },
    'skip-validation-gate': { type: 'boolean', default: false }
  }
});

const config = await loadConfig();
const definition = config.experiments[args.experiment];
if (!definition) {
  throw new Error(`Unknown experiment "${args.experiment}". Defined in experiment-config.json: ${Object.keys(config.experiments).join(', ')}`);
}

const settings = {
  experiment: args.experiment,
  arms: args.arms ? args.arms.split(',').map(arm => arm.trim()) : definition.arms,
  baselineArm: definition.baselineArm,
  runsPerArm: Number(args.runs || definition.runsPerArm),
  model: args.mock ? 'mock' : (args.model || definition.model),
  temperature: definition.temperature,
  maxSteps: Number(args.steps || definition.maxSteps),
  maxConsecutiveInvalid: definition.maxConsecutiveInvalid,
  stateSummary: definition.stateSummary,
  shopUrl: (args['shop-url'] || config.shopUrl).replace(/\/$/, ''),
  record: !args['no-record'],
  recording: { ...config.recording, apiUrl: (args['api-url'] || config.recording.apiUrl).replace(/\/$/, '') },
  concurrency: Number(args.concurrency),
  // How the browser is driven and which products click_product may open
  // (see lib/browser-actions.mjs). Defaults are the v1 behaviour.
  input: definition.input || 'direct',
  productAccess: definition.productAccess || 'seen-in-listing',
  // Experiments with the same key share product orders per repetition.
  orderSeedKey: definition.orderSeedKey || args.experiment,
  promptVersion: promptVersion(definition.productAccess || 'seen-in-listing', definition.task?.catalog || 'v1'),
  // Appended to each BehaviorLens session label: "High curiosity · run 3 · <suffix>".
  sessionLabelSuffix: definition.sessionLabelSuffix || `Harbor & Pine Audio · ${args.experiment}`,
  // An experiment may override parts of the task (v3: its catalog, acceptable and best products).
  task: { ...config.task, ...(definition.task || {}) }
};

const compiled = await loadCompiledPersonas(config);
assertCompilerChecks(compiled);
const arms = settings.arms.map(armId => resolveArm(compiled, armId));

// Phase A gate: a passing validation of these exact persona versions on this model.
const findValidation = async () => {
  const base = join(RESULTS_DIR, 'persona-validation');
  if (!existsSync(base)) return null;
  const folders = (await readdir(base)).sort().reverse();
  for (const folder of folders) {
    const path = join(base, folder, 'summary.json');
    if (!existsSync(path)) continue;
    const summary = await readJson(path);
    const versionsMatch = arms.filter(arm => arm.version)
      .every(arm => summary.personas?.[arm.id]?.version === arm.version);
    // A short smoke test (fewer reps than configured) does not open the gate.
    const fullRun = (summary.settings?.reps || 0) >= config.validation.reps;
    if (summary.verdict?.pass && summary.settings?.model === settings.model && versionsMatch && fullRun) {
      return { folder, path };
    }
  }
  return null;
};

let validation = null;
if (!args.mock && !args['skip-validation-gate']) {
  validation = await findValidation();
  if (!validation) {
    console.error(`No passing Phase A validation (${config.validation.reps}+ reps) for these persona versions on ${settings.model}.`);
    console.error(`Run first:  node validate-personas.mjs --model ${settings.model}`);
    console.error('(or pass --skip-validation-gate to run anyway, and say so when reporting).');
    process.exit(1);
  }
}

// Fail early, with a clear message, when the shop or BehaviorLens is not up.
const reachable = async url => {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
    return response.ok;
  } catch (error) {
    return false;
  }
};
if (!(await reachable(settings.shopUrl))) {
  console.error(`The experiment shop is not reachable at ${settings.shopUrl}. Start it with: npm run experiment:shop`);
  process.exit(1);
}
let attachRecorder = null;
if (settings.record) {
  const bundle = fileURLToPath(new URL('../../recorder/dist/bl-agent.js', import.meta.url));
  if (!existsSync(bundle)) {
    console.error('recorder/dist/bl-agent.js is missing. Run `npm run build --workspace recorder` (or start docker compose, which builds it).');
    process.exit(1);
  }
  if (!(await reachable(`${settings.recording.apiUrl}/health`))) {
    console.error(`BehaviorLens API is not reachable at ${settings.recording.apiUrl}. Start the stack (docker compose up --build) or pass --no-record.`);
    process.exit(1);
  }
  ({ attachRecorder } = await import('@behaviorlens/recorder/node'));
}

const model = args.mock
  ? createMockModel(mockAgentPolicy)
  : createChatModel({ model: settings.model, temperature: settings.temperature });

const runStamp = stamp();
const outDir = await makeOutputDir('llm-runs', `${runStamp}-llm-${settings.experiment}`);

const jobs = [];
for (let rep = 0; rep < settings.runsPerArm; rep += 1) {
  // The same product-order seed for repetition `rep` in every arm.
  const seed = seedFrom(`${settings.orderSeedKey}:order:${rep}`);
  arms.forEach(arm => jobs.push({ arm, rep, seed }));
}

const describeDecision = decision => {
  const parts = [decision.action];
  if (decision.query) parts.push(`"${decision.query}"`);
  if (decision.category) parts.push(decision.category);
  if (decision.product_id) parts.push(decision.product_id);
  return parts.join(' ');
};

const runOne = async (browser, { arm, rep, seed }, index) => {
  const runId = `${settings.experiment}-${arm.id}-${runStamp}-${rep + 1}`;
  const file = join(outDir, `llm-${arm.id}-persona-${runStamp}-${rep + 1}.json`);
  const systemPrompt = buildSystemPrompt({
    taskText: settings.task.text, maxSteps: settings.maxSteps, personaInstruction: arm.instruction, productAccess: settings.productAccess, catalog: settings.task.catalog || 'v1'
  });
  const trace = {
    experiment: settings.experiment,
    runId,
    runIndex: index,
    arm: arm.id,
    armLabel: arm.label,
    rep: rep + 1,
    persona: { id: arm.id, version: arm.version, instruction: arm.instruction, reminder: arm.reminder },
    model: settings.model,
    temperature: settings.temperature,
    maxSteps: settings.maxSteps,
    seed,
    promptVersion: settings.promptVersion,
    input: settings.input,
    productAccess: settings.productAccess,
    stateSummarySettings: settings.stateSummary,
    task: settings.task,
    systemPrompt,
    startedAt: new Date().toISOString(),
    status: 'running',
    endReason: null,
    purchase: null,
    finishReason: null,
    initialPage: null,
    steps: [],
    tokens: { input: 0, output: 0, total: 0 },
    behaviorlensSessionIds: []
  };

  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  let recording = null;
  const page = await context.newPage();
  const input = createInput(page, settings.input);
  try {
    if (attachRecorder) {
      recording = await attachRecorder(context, {
        apiUrl: settings.recording.apiUrl,
        projectKey: settings.recording.projectKey,
        runId,
        taskId: settings.task.id,
        studyId: settings.experiment,
        label: `${arm.label} · run ${rep + 1} · ${settings.sessionLabelSuffix}`
      });
    }
    await page.goto(`${settings.shopUrl}/?seed=${seed}${settings.task.catalog ? `&catalog=${settings.task.catalog}` : ''}`);
    const knowledge = createKnowledge();
    let state = await readPageState(page);
    observe(knowledge, state, 0);
    trace.initialPage = state;

    let consecutiveBad = 0;
    let lastSignature = null;
    let lastActionNote = '';
    for (let step = 1; step <= settings.maxSteps; step += 1) {
      const userMessage = buildUserMessage({
        lastActionNote,
        observation: renderObservation(state, { pageHints: settings.productAccess === 'visible-only' }),
        stateSummary: buildStateSummary(knowledge, {
          stepsUsed: step - 1,
          maxSteps: settings.maxSteps,
          includeListedButNotOpened: settings.stateSummary.includeListedButNotOpened
        }),
        inspectedRecord: buildInspectedRecord(knowledge),
        notes: buildNotes(trace.steps),
        reminder: arm.reminder
      });
      const response = await model({
        system: systemPrompt, user: userMessage, schema: actionSchemaFor(settings.task.catalog || 'v1'), schemaName: 'shop_action', maxTokens: 1500
      });
      trace.tokens.input += response.usage.input;
      trace.tokens.output += response.usage.output;
      trace.tokens.total += response.usage.total;
      const decision = response.parsed;
      const pageBefore = state;

      const entry = {
        step,
        url: pageBefore.url,
        pageBefore,
        pageKeyBefore: pageKey(pageBefore),
        userMessage,
        raw: response.raw,
        decision,
        usage: response.usage
      };

      let result;
      try {
        result = await executeAction({
          page, decision, state: pageBefore, knowledge, shopUrl: settings.shopUrl, input, productAccess: settings.productAccess,
          cardBuying: getCatalog(settings.task.catalog).features.cardAddToCart,
          catalog: settings.task.catalog || 'v1'
        });
      } catch (error) {
        result = { valid: false, error: `The action could not be completed: ${String(error.message || error).split('\n')[0]}` };
      }
      state = await readPageState(page);
      if (result.valid && decision.action === 'click_product' && state.type === 'product') {
        entry.productRevisit = recordOpen(knowledge, state.productId, state.name, step);
      }
      if (result.valid && decision.action === 'search' && state.type === 'listing') {
        recordSearch(knowledge, state.query, state.items.length, step);
      }
      const seen = observe(knowledge, state, step);
      Object.assign(entry, {
        valid: result.valid,
        error: result.error || null,
        note: result.note || null,
        pageAfter: state,
        pageKeyAfter: seen.pageKey,
        pageDescriptionAfter: describePage(state),
        pageRevisit: seen.revisit,
        newFacts: seen.newFacts
      });
      trace.steps.push(entry);
      lastActionNote = result.valid
        ? `Last action: ${describeDecision(decision)} (${result.note}).`
        : `Last action was not possible: ${result.error}`;

      if (result.purchase) {
        trace.purchase = { productId: result.purchase, step };
        trace.endReason = 'purchased';
        break;
      }
      if (result.ends) {
        trace.endReason = 'finish';
        trace.finishReason = result.finishReason;
        break;
      }
      const signature = `${describeDecision(decision)}@${entry.pageKeyBefore}`;
      const repeated = result.valid && signature === lastSignature && seen.newFacts.length === 0
        && entry.pageKeyBefore === seen.pageKey;
      consecutiveBad = (!result.valid || repeated) ? consecutiveBad + 1 : 0;
      lastSignature = signature;
      if (consecutiveBad >= settings.maxConsecutiveInvalid) {
        trace.endReason = 'invalid_or_repeated';
        break;
      }
    }
    if (!trace.endReason) trace.endReason = 'budget_exhausted';
    trace.status = 'completed';
  } catch (error) {
    trace.status = 'error';
    trace.endReason = 'error';
    trace.error = String(error.stack || error);
  } finally {
    if (recording) {
      await recording.stop(page).catch(() => {});
      trace.behaviorlensSessionIds = recording.sessionIds();
    }
    await context.close().catch(() => {});
    trace.finishedAt = new Date().toISOString();
    trace.metrics = evaluateRun(trace);
    await writeJson(file, trace);
  }
  const outcome = trace.purchase ? `bought ${trace.purchase.productId}` : trace.endReason;
  console.log(`  [${index + 1}/${jobs.length}] ${arm.label} run ${rep + 1}: ${outcome} after ${trace.steps.length} actions${trace.error ? ` (error: ${trace.error.split('\n')[0]})` : ''}`);
  return {
    file: file.split(/[\\/]/).pop(), arm: arm.id, rep: rep + 1, status: trace.status, endReason: trace.endReason, purchase: trace.purchase?.productId || null, steps: trace.steps.length, tokens: trace.tokens.total, sessions: trace.behaviorlensSessionIds
  };
};

console.log(`Phase B: ${settings.experiment}, ${jobs.length} runs (${arms.length} arms x ${settings.runsPerArm}), model ${settings.model}, max ${settings.maxSteps} actions`);
console.log(`Recording into BehaviorLens: ${settings.record ? settings.recording.apiUrl : 'off'}`);
console.log(`Browsing: ${settings.input} input, click_product opens ${settings.productAccess === 'visible-only' ? 'only products shown on the current page' : 'any product seen in a listing'}; prompt version ${settings.promptVersion}`);
console.log(`Output: ${outDir}`);

let browser;
try {
  browser = await chromium.launch({ headless: !args.headed });
} catch (error) {
  await rm(outDir, { recursive: true, force: true });
  console.error(`Could not start Chromium: ${String(error.message || error).split('\n')[0]}`);
  console.error('Install the browser with `npx playwright install chromium` (from the repository root), then run again.');
  process.exit(1);
}
let runs;
try {
  runs = await runPool(jobs, settings.concurrency, (job, index) => runOne(browser, job, index));
} finally {
  await browser.close();
}

await writeJson(join(outDir, 'summary.json'), {
  phase: 'B',
  createdAt: new Date().toISOString(),
  settings,
  experimentDefinition: definition,
  personas: Object.fromEntries(arms.map(arm => [arm.id, arm])),
  compilerChecks: compiled.checks,
  validation: validation ? { folder: validation.folder } : (args.mock ? 'skipped (mock run)' : 'skipped (--skip-validation-gate)'),
  runs
});

const errors = runs.filter(run => run.status === 'error').length;
console.log(`\nDone: ${runs.length} runs, ${errors} errors. Next: node analyze.mjs "${outDir}"`);
