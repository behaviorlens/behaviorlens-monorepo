import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { compilePersonas, resolveArm } from '../lib/persona-compiler.mjs';

const definitions = JSON.parse(readFileSync(new URL('../personas.json', import.meta.url), 'utf8'));
const config = JSON.parse(readFileSync(new URL('../experiment-config.json', import.meta.url), 'utf8'));

describe('persona compiler', () => {
  it('compiles the shipped personas with every check passing', () => {
    const compiled = compilePersonas(definitions, {
      forbiddenTerms: config.compiler.forbiddenTerms, maxLengthRatio: config.compiler.maxLengthRatio
    });
    expect(compiled.checks.problems).toEqual([]);
    expect(compiled.checks.lengthRatio).toBeLessThanOrEqual(1.5);
    const high = compiled.personas['high-curiosity'];
    expect(high.instruction).toContain(definitions.personas[0].dimensions.tendency);
    expect(high.version).toMatch(/^[0-9a-f]{12}$/);
  });

  it('rejects task-specific terms', () => {
    const tainted = structuredClone(definitions);
    tainted.personas[0].dimensions.trigger = 'products with an IPX rating';
    const compiled = compilePersonas(tainted, { forbiddenTerms: ['IPX'] });
    expect(compiled.checks.pass).toBe(false);
    expect(compiled.checks.problems.join(' ')).toContain('"IPX"');
  });

  it('rejects instructions of very different length', () => {
    const uneven = structuredClone(definitions);
    uneven.personas[1].dimensions = Object.fromEntries(Object.keys(uneven.personas[1].dimensions).map(key => [key, 'x']));
    const compiled = compilePersonas(uneven, { maxLengthRatio: 1.5 });
    expect(compiled.checks.pass).toBe(false);
  });

  it('changes the version when the text changes, and keeps it otherwise', () => {
    const a = compilePersonas(definitions).personas['low-curiosity'].version;
    const b = compilePersonas(structuredClone(definitions)).personas['low-curiosity'].version;
    const edited = structuredClone(definitions);
    edited.personas[1].dimensions.stopping = 'a suitable option is confirmed';
    expect(a).toBe(b);
    expect(compilePersonas(edited).personas['low-curiosity'].version).not.toBe(a);
  });

  it('gives the neutral arm no persona text', () => {
    const compiled = compilePersonas(definitions);
    expect(resolveArm(compiled, 'neutral')).toMatchObject({ instruction: null, reminder: null, version: null });
    expect(() => resolveArm(compiled, 'unknown-arm')).toThrow();
  });
});
