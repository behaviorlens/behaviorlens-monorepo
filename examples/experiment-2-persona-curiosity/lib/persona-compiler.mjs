// Stage 2 of the pipeline: turns a persona definition (five behavioural
// dimensions) into one system-prompt instruction and one per-step reminder,
// with the same template for every persona. Checks that the instructions are
// of comparable length and contain no task-specific terms, and gives each a
// version hash so every run records exactly which persona text it used.
import { createHash } from 'node:crypto';

export const DIMENSIONS = ['trigger', 'tendency', 'informationPreference', 'stopping', 'tradeOff'];

// Arms that run without any persona text.
export const NO_PERSONA_ARMS = new Set(['neutral', 'no-persona']);

export const shortHash = text => createHash('sha256').update(String(text)).digest('hex').slice(0, 12);

export const wordCount = text => String(text).trim().split(/\s+/).filter(Boolean).length;

export const compileInstruction = dimensions => [
  'Behavioural profile. Apply it to every choice you make.',
  `- What draws your attention: ${dimensions.trigger}.`,
  `- What you tend to do: ${dimensions.tendency}.`,
  `- Information you prefer: ${dimensions.informationPreference}.`,
  `- When you stop gathering information: when ${dimensions.stopping}.`,
  `- Your trade-off: ${dimensions.tradeOff}.`,
  'Show this profile through what you do, not by describing it.'
].join('\n');

// One sentence, same structure for every persona: only the tendency and the
// stopping clause differ.
export const compileReminder = dimensions => (
  `Reminder of your profile: ${dimensions.tendency}; stop gathering information when ${dimensions.stopping}.`
);

const findForbidden = (text, terms) => {
  const lower = text.toLowerCase();
  return terms.filter(term => term && lower.includes(String(term).toLowerCase()));
};

export const compilePersonas = (definitions, {
  forbiddenTerms = [],
  maxLengthRatio = 1.5
} = {}) => {
  const personas = {};
  const problems = [];
  for (const persona of definitions.personas) {
    const missing = DIMENSIONS.filter(name => !String(persona.dimensions?.[name] || '').trim());
    if (missing.length) {
      problems.push(`${persona.id}: missing dimension(s) ${missing.join(', ')}`);
      continue;
    }
    const instruction = compileInstruction(persona.dimensions);
    const reminder = compileReminder(persona.dimensions);
    const forbidden = findForbidden(`${instruction}\n${reminder}`, forbiddenTerms);
    if (forbidden.length) {
      problems.push(`${persona.id}: task-specific term(s) ${forbidden.map(term => `"${term}"`).join(', ')}`);
    }
    personas[persona.id] = {
      id: persona.id,
      label: persona.label,
      dimensions: persona.dimensions,
      instruction,
      reminder,
      instructionWords: wordCount(instruction),
      reminderWords: wordCount(reminder),
      version: shortHash(`${instruction}\n---\n${reminder}`),
      forbiddenTermsFound: forbidden
    };
  }

  const lengths = Object.values(personas).map(persona => persona.instructionWords);
  const lengthRatio = lengths.length > 1 ? Math.max(...lengths) / Math.min(...lengths) : 1;
  if (lengthRatio > maxLengthRatio) {
    problems.push(`instruction length ratio ${lengthRatio.toFixed(2)} exceeds ${maxLengthRatio}`);
  }

  return {
    personas,
    neutral: { id: definitions.neutral?.id || 'neutral', label: definitions.neutral?.label || 'Neutral' },
    checks: {
      instructionWords: Object.fromEntries(Object.values(personas).map(p => [p.id, p.instructionWords])),
      lengthRatio: Number(lengthRatio.toFixed(2)),
      maxLengthRatio,
      forbiddenTermsChecked: forbiddenTerms,
      problems,
      pass: problems.length === 0
    }
  };
};

// The arm as a run sees it: persona text, or none for the no-persona arms.
export const resolveArm = (compiled, armId) => {
  if (NO_PERSONA_ARMS.has(armId)) {
    return {
      id: armId, label: armId === 'neutral' ? compiled.neutral.label : 'No persona', instruction: null, reminder: null, version: null
    };
  }
  const persona = compiled.personas[armId];
  if (!persona) {
    throw new Error(`Unknown arm "${armId}". Known: ${[...Object.keys(compiled.personas), ...NO_PERSONA_ARMS].join(', ')}`);
  }
  return {
    id: persona.id, label: persona.label, instruction: persona.instruction, reminder: persona.reminder, version: persona.version
  };
};
