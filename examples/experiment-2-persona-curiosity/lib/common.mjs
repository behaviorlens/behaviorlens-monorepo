// Shared helpers for the experiment scripts: config, compiled personas, output
// folders, and a small concurrency pool.
import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CATALOGS } from '../shop/src/catalogs.js';
import { compilePersonas, shortHash } from './persona-compiler.mjs';

export const EXPERIMENT_DIR = fileURLToPath(new URL('..', import.meta.url));
export const RESULTS_DIR = join(EXPERIMENT_DIR, 'results');

export const readJson = async path => JSON.parse(await readFile(path, 'utf8'));

export const writeJson = async (path, value) => {
  await writeFile(path, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
};

export const loadConfig = () => readJson(join(EXPERIMENT_DIR, 'experiment-config.json'));

// Compiles personas.json; product names join the configured forbidden terms.
export const loadCompiledPersonas = async config => {
  const definitions = await readJson(join(EXPERIMENT_DIR, 'personas.json'));
  return compilePersonas(definitions, {
    // Product names from every catalog version count as task-specific terms.
    forbiddenTerms: [...config.compiler.forbiddenTerms, ...Object.values(CATALOGS).flatMap(catalog => catalog.PRODUCTS.map(product => product.name))],
    maxLengthRatio: config.compiler.maxLengthRatio
  });
};

export const assertCompilerChecks = compiled => {
  if (!compiled.checks.pass) {
    throw new Error(`Persona compiler checks failed:\n- ${compiled.checks.problems.join('\n- ')}`);
  }
};

// ISO timestamp usable in a folder name: 2026-11-29T12-18-25-065Z.
export const stamp = (date = new Date()) => date.toISOString().replace(/[:.]/g, '-');

export const makeOutputDir = async (...parts) => {
  const dir = join(RESULTS_DIR, ...parts);
  await mkdir(dir, { recursive: true });
  return dir;
};

// A path given on the command line: as given, or relative to this folder;
// with none, the newest folder under results/<kind>.
export const resolveResultDir = async (given, kind) => {
  if (given) {
    const candidates = isAbsolute(given) ? [given] : [resolve(given), join(EXPERIMENT_DIR, given)];
    const found = candidates.find(candidate => existsSync(candidate));
    if (!found) throw new Error(`No such folder: ${given}`);
    return found;
  }
  const base = join(RESULTS_DIR, kind);
  if (!existsSync(base)) throw new Error(`No results under ${base} yet.`);
  const entries = [];
  for (const name of await readdir(base)) {
    const full = join(base, name);
    if ((await stat(full)).isDirectory()) entries.push(name);
  }
  if (!entries.length) throw new Error(`No results under ${base} yet.`);
  entries.sort();
  return join(base, entries[entries.length - 1]);
};

// Runs tasks with at most `limit` in flight; results keep input order.
export const runPool = async (items, limit, worker) => {
  const results = new Array(items.length);
  let next = 0;
  const lanes = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await worker(items[index], index);
    }
  });
  await Promise.all(lanes);
  return results;
};

// Deterministic 32-bit seed from any text.
export const seedFrom = text => parseInt(shortHash(text).slice(0, 8), 16);

export const pct = (value, digits = 0) => (Number.isFinite(value) ? `${(value * 100).toFixed(digits)}%` : 'n/a');
