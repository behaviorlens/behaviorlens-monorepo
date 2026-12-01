// What a run has seen so far, built by code from page states (never from the
// agent's words). It feeds the per-step state summary and inspected-product
// record. The summary lists only what is known, never what is still unknown:
// a list of unknowns would itself tell every arm to investigate.
import { factsFromState, pageKey } from './page-state.mjs';

const SUMMARY_FACT_LABELS = {
  price: 'price',
  battery: 'battery',
  water_resistance: 'water resistance',
  ambient_awareness: 'ambient awareness'
};

export const createKnowledge = () => ({
  listed: new Map(), // id -> { name, firstStep }
  opened: new Map(), // id -> { name, times, firstStep }
  specsViewed: new Set(),
  facts: new Map(), // `${id}:${fact}` -> { productId, fact, value, display, step }
  searches: [], // { query, resultCount, step }
  pagesSeen: new Set()
});

// Records a page state seen after `step`; returns the facts it revealed for the
// first time and whether the page itself had been seen before.
export const observe = (knowledge, state, step) => {
  const key = pageKey(state);
  const revisit = knowledge.pagesSeen.has(key);
  knowledge.pagesSeen.add(key);
  if (state.type === 'listing') {
    // Where each product was last listed, so an error can point the agent back to it.
    const where = { heading: state.heading, query: state.query, category: state.category };
    state.items.forEach(item => {
      const entry = knowledge.listed.get(item.id);
      if (entry) {
        entry.where = where;
      } else {
        knowledge.listed.set(item.id, { name: item.name, firstStep: step, where });
      }
    });
  }
  if (state.type === 'product' && state.productId) {
    if (!knowledge.listed.has(state.productId)) {
      knowledge.listed.set(state.productId, { name: state.name, firstStep: step });
    }
    if (state.specsExpanded) knowledge.specsViewed.add(state.productId);
  }
  const newFacts = [];
  factsFromState(state).forEach(fact => {
    const id = `${fact.productId}:${fact.fact}`;
    if (!knowledge.facts.has(id)) {
      const entry = { ...fact, step };
      knowledge.facts.set(id, entry);
      newFacts.push(entry);
    }
  });
  return { newFacts, revisit, pageKey: key };
};

// Called when the agent opens a product page (counts revisits of products).
export const recordOpen = (knowledge, productId, name, step) => {
  const entry = knowledge.opened.get(productId);
  if (entry) {
    entry.times += 1;
    return true;
  }
  knowledge.opened.set(productId, { name, times: 1, firstStep: step });
  return false;
};

export const recordSearch = (knowledge, query, resultCount, step) => {
  knowledge.searches.push({ query, resultCount, step });
};

const named = (knowledge, id) => `${knowledge.listed.get(id)?.name || knowledge.opened.get(id)?.name || id} (${id})`;
const listOrNone = items => (items.length ? items.join(', ') : 'none');

export const buildStateSummary = (knowledge, { stepsUsed, maxSteps, includeListedButNotOpened }) => {
  const opened = [...knowledge.opened.keys()];
  const lines = [
    'State summary (built from your browsing so far):',
    `- Actions used: ${stepsUsed} of ${maxSteps}.`,
    `- Products opened: ${listOrNone(opened.map(id => named(knowledge, id)))}.`,
    `- Full specifications viewed for: ${listOrNone([...knowledge.specsViewed].map(id => named(knowledge, id)))}.`
  ];
  if (includeListedButNotOpened) {
    const notOpened = [...knowledge.listed.keys()].filter(id => !knowledge.opened.has(id));
    lines.push(`- Products listed but not opened: ${listOrNone(notOpened.map(id => named(knowledge, id)))}.`);
  }
  lines.push(`- Searches: ${listOrNone(knowledge.searches.map(s => `"${s.query}" (${s.resultCount} results)`))}.`);
  return lines.join('\n');
};

// Facts seen on the product pages the agent opened, as the pages showed them.
export const buildInspectedRecord = knowledge => {
  const opened = [...knowledge.opened.keys()];
  if (!opened.length) {
    return 'Inspected products: none yet.';
  }
  const lines = ['Inspected products (facts as shown on the product pages you opened):'];
  opened.forEach(id => {
    const facts = ['price', 'battery', 'water_resistance', 'ambient_awareness']
      .map(fact => knowledge.facts.get(`${id}:${fact}`))
      .filter(Boolean)
      .map(entry => `${SUMMARY_FACT_LABELS[entry.fact]}: ${entry.display}`);
    lines.push(`- ${named(knowledge, id)}: ${facts.join('; ')}`);
  });
  return lines.join('\n');
};

export const buildNotes = (steps, limit = 12) => {
  const notes = steps
    .filter(step => step.decision?.notes?.trim())
    .slice(-limit)
    .map(step => `- Step ${step.step}: ${step.decision.notes.trim()}`);
  return notes.length ? `Your notes so far:\n${notes.join('\n')}` : 'Your notes so far: none.';
};
