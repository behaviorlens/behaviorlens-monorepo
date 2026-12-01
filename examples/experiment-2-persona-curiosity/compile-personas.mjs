// Prints the compiled personas and the compiler checks (stage 2), without
// calling any model. Exit code 1 when a check fails.
//
//   node compile-personas.mjs
import { loadCompiledPersonas, loadConfig } from './lib/common.mjs';

const config = await loadConfig();
const compiled = await loadCompiledPersonas(config);

for (const persona of Object.values(compiled.personas)) {
  console.log(`\n=== ${persona.label} (${persona.id}) version ${persona.version}, ${persona.instructionWords} words ===`);
  console.log(persona.instruction);
  console.log(`\nPer-step reminder: ${persona.reminder}`);
}
console.log('\nChecks:');
console.log(`  Instruction length ratio: ${compiled.checks.lengthRatio} (threshold ${compiled.checks.maxLengthRatio})`);
console.log(`  Problems: ${compiled.checks.problems.length ? compiled.checks.problems.join('; ') : 'none'}`);
console.log(`  Neutral arm: no persona block and no reminder`);
process.exitCode = compiled.checks.pass ? 0 : 1;
