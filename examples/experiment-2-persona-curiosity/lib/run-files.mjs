// Loads a Phase B run folder: summary.json plus one llm-*.json per run.
// Metrics are recomputed with the current evaluator, so evaluator fixes apply
// to old runs too.
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { readJson } from './common.mjs';
import { evaluateRun } from './behaviour-evaluator.mjs';

export const loadRunFolder = async dir => {
  const summary = await readJson(join(dir, 'summary.json'));
  const files = (await readdir(dir)).filter(name => /^llm-.*\.json$/.test(name)).sort();
  const runs = [];
  for (const name of files) {
    const trace = await readJson(join(dir, name));
    trace.file = name;
    trace.metrics = evaluateRun(trace);
    runs.push(trace);
  }
  return { summary, runs };
};
