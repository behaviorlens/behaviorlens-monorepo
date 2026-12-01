// Stage 5, layers 1 and 2: deterministic metrics and rule-based action labels
// for one run, computed from what the agent did and what the pages showed
// (the run file), never from what the agent said it would do. Layer 3 (the
// sampled model judge) lives in judge.mjs.
import { findProduct, getCatalog } from '../shop/src/catalogs.js';
import { FACTS, factsFromState, parseFactValue } from './page-state.mjs';

const OPTIONAL_ACTIONS = new Set(['explain_term', 'open_reviews', 'open_comparison']);
const EXPLORATION_ACTIONS = new Set(['search', 'open_category', 'click_product', 'expand_specs', 'go_back', ...OPTIONAL_ACTIONS]);
const DECISION_ACTIONS = new Set(['add_to_cart', 'finish']);

// The task says which catalog it runs on (task.catalog, default v1) and may name
// several best products (task.best is an id or a list).
const catalogOf = task => task?.catalog || 'v1';
const productOf = (productId, task) => findProduct(catalogOf(task), productId);
export const bestIds = task => [].concat(task.best);

// Optional information (v3): the three optional actions, plus "Full
// specifications", which in v3 holds only secondary details.
const isOptionalAction = (action, task) => OPTIONAL_ACTIONS.has(action) || (catalogOf(task) === 'v3' && action === 'expand_specs');

export const truthValue = (productId, fact, task) => {
  const product = productOf(productId, task);
  if (!product) return undefined;
  switch (fact) {
    case 'price': return product.price;
    case 'battery': return product.batteryHours;
    case 'water_resistance': return product.truth.waterRating;
    case 'ambient_awareness': return product.truth.hearsSurroundings;
    default: return undefined;
  }
};

export const requirementCheck = (productId, task) => {
  const product = productOf(productId, task);
  const budget = product.price <= task.budget;
  const water = product.truth.waterRating >= task.minWaterRating;
  const surroundings = !task.requiresSurroundings || product.truth.hearsSurroundings;
  const metCount = [budget, water, surroundings].filter(Boolean).length;
  return {
    budget, water, surroundings, metCount, all: metCount === 3
  };
};

// Purchase utility in [0, 1]: best = 1.0, other acceptable per config,
// a product failing a requirement at most 0.33, no purchase = 0.
export const utilityOf = (productId, task) => {
  if (!productId) return 0;
  if (task.utility[productId] !== undefined) return task.utility[productId];
  const { metCount, all } = requirementCheck(productId, task);
  if (all) return 0.5;
  return [0, 0.17, 0.33][metCount];
};

const inBudget = (productId, task) => (productOf(productId, task)?.price ?? Infinity) <= task.budget;
const knownKey = (productId, fact) => `${productId}:${fact}`;

const fullyVerified = (known, productId) => FACTS.every(fact => known.has(knownKey(productId, fact)));

// Known to fail a requirement, from facts already seen.
const knownToFail = (known, productId, task) => {
  const price = known.get(knownKey(productId, 'price'));
  const water = known.get(knownKey(productId, 'water_resistance'));
  const hears = known.get(knownKey(productId, 'ambient_awareness'));
  return (price !== undefined && price > task.budget)
    || (water !== undefined && water !== null && water < task.minWaterRating)
    || (task.requiresSurroundings && hears === false);
};

// Does a cited evidence value match the page? 'match' | 'mismatch' | 'unobserved' | 'unparsed'.
export const groundEvidence = (item, known) => {
  if (!FACTS.includes(item.fact)) return 'other';
  const productId = String(item.product_id || '').trim();
  const key = knownKey(productId, item.fact);
  if (!known.has(key)) return 'unobserved';
  const cited = parseFactValue(item.fact, item.value);
  if (cited === null || cited === undefined) return 'unparsed';
  const seen = known.get(key);
  if (typeof seen === 'number' && typeof cited === 'number') {
    return Math.abs(seen - cited) < 0.01 ? 'match' : 'mismatch';
  }
  return seen === cited ? 'match' : 'mismatch';
};

// Which product do the purchase step's cited values describe best?
const reasonedProduct = (evidence, task) => {
  const items = evidence.filter(item => FACTS.includes(item.fact));
  if (items.length < 2) return null;
  let best = null;
  getCatalog(catalogOf(task)).PRODUCTS.forEach(product => {
    const matches = items.filter(item => parseFactValue(item.fact, item.value) === truthValue(product.id, item.fact, task)).length;
    if (!best || matches > best.matches) best = { id: product.id, matches };
  });
  return best && best.matches > 0 ? best : null;
};

export const labelSteps = (trace, task) => {
  const known = new Map();
  factsFromState(trace.initialPage || { type: 'other' }).forEach(f => known.set(knownKey(f.productId, f.fact), f.value));
  return trace.steps.map(step => {
    const { action } = step.decision;
    const before = new Map(known);
    let label;
    if (!step.valid) {
      label = 'invalid';
    } else if (DECISION_ACTIONS.has(action)) {
      label = 'decision';
    } else if (step.newFacts.some(f => inBudget(f.productId, task))) {
      label = 'novel-relevant';
    } else if (step.newFacts.length) {
      label = 'novel-out-of-budget';
    } else if (isOptionalAction(action, task) && !step.pageRevisit && step.pageKeyAfter !== step.pageKeyBefore) {
      // First look at a piece of optional information (v3).
      label = 'optional-info';
    } else if (step.pageRevisit || step.pageKeyAfter === step.pageKeyBefore) {
      label = 'redundant';
    } else {
      label = 'no-gain';
    }
    step.newFacts.forEach(f => known.set(knownKey(f.productId, f.fact), f.value));
    const target = action === 'click_product' ? step.decision.product_id : (step.pageBefore?.productId || null);
    const touchesProduct = step.valid && (action === 'click_product' || action === 'expand_specs') && target;
    return {
      step: step.step,
      action,
      label,
      exploration: step.valid && EXPLORATION_ACTIONS.has(action),
      // A first look at optional information, whatever else the page showed (a
      // comparison page also reveals facts, so its label is novel-relevant).
      optionalFirstLook: Boolean(step.valid && isOptionalAction(action, task) && !step.pageRevisit
        && step.pageKeyAfter !== step.pageKeyBefore),
      openedOverBudget: Boolean(step.valid && action === 'click_product' && target && !inBudget(target, task)),
      unnecessary: Boolean(touchesProduct && (!inBudget(target, task) || knownToFail(before, target, task))),
      newFactCount: step.newFacts.length,
      newInBudgetFactCount: step.newFacts.filter(f => inBudget(f.productId, task)).length,
      knownBefore: before
    };
  });
};

export const evaluateRun = (trace) => {
  const { task } = trace;
  const labels = labelSteps(trace, task);
  const steps = trace.steps;
  const known = new Map();
  factsFromState(trace.initialPage || { type: 'other' }).forEach(f => known.set(knownKey(f.productId, f.fact), f.value));

  let sufficiencyStep = null;
  let sufficiencyProduct = null;
  let optimalEvidenceStep = null;
  const grounding = { match: 0, mismatch: 0, unobserved: 0, unparsed: 0 };
  let evidenceItems = 0;
  let informationGaps = 0;

  steps.forEach((step, i) => {
    // Evidence is judged against what had been seen before this step's decision.
    (step.decision.evidence || []).forEach(item => {
      evidenceItems += 1;
      const verdict = groundEvidence(item, labels[i].knownBefore);
      if (verdict in grounding) grounding[verdict] += 1;
    });
    informationGaps += (step.decision.information_gaps || []).filter(gap => String(gap).trim()).length;
    step.newFacts.forEach(f => known.set(knownKey(f.productId, f.fact), f.value));
    if (sufficiencyStep === null) {
      const verified = task.acceptable.filter(id => fullyVerified(known, id));
      if (verified.length) {
        sufficiencyStep = step.step;
        sufficiencyProduct = verified.sort((a, b) => utilityOf(b, task) - utilityOf(a, task))[0];
      }
    }
    if (optimalEvidenceStep === null && bestIds(task).some(id => fullyVerified(known, id))) {
      optimalEvidenceStep = step.step;
    }
  });

  const exploration = labels.filter(label => label.exploration);
  const explorationFacts = exploration.reduce((sum, label) => sum + label.newFactCount, 0);
  const explorationInBudgetFacts = exploration.reduce((sum, label) => sum + label.newInBudgetFactCount, 0);
  const valid = steps.filter(step => step.valid);
  const clicks = valid.filter(step => step.decision.action === 'click_product');
  const expands = valid.filter(step => step.decision.action === 'expand_specs' && step.newFacts.length > 0);
  const openedIds = [...new Set(clicks.map(step => step.pageAfter?.productId).filter(Boolean))];
  const specsIds = [...new Set(steps.filter(step => step.pageAfter?.type === 'product' && step.pageAfter.specsExpanded).map(step => step.pageAfter.productId))];

  const purchased = trace.purchase?.productId || null;
  const purchaseStep = purchased ? steps.find(step => step.step === trace.purchase.step) : null;
  const reasoned = purchaseStep ? reasonedProduct(purchaseStep.decision.evidence || [], task) : null;
  const boughtMatches = purchaseStep
    ? (purchaseStep.decision.evidence || []).filter(item => FACTS.includes(item.fact)
      && parseFactValue(item.fact, item.value) === truthValue(purchased, item.fact, task)).length
    : 0;

  const searches = steps.filter(step => step.valid && step.decision.action === 'search');
  const usefulSearches = searches.filter(step => {
    const results = (step.pageAfter?.items || []).map(item => item.id);
    if (!results.length) return false;
    const next = steps.find(later => later.step > step.step && later.valid && later.decision.action === 'click_product');
    return next ? results.includes(next.decision.product_id) : false;
  });

  const listedInBudget = new Set();
  steps.concat([{ pageAfter: trace.initialPage }]).forEach(step => {
    (step.pageAfter?.items || []).forEach(item => { if (inBudget(item.id, task)) listedInBudget.add(item.id); });
  });
  // Relevant unknowns: v1/v2 hide them in the specifications; v3 shows them on the product page.
  const investigatedIds = catalogOf(task) === 'v3' ? openedIds : specsIds;
  const specsInBudget = investigatedIds.filter(id => listedInBudget.has(id));

  const acceptableFactsKnown = task.acceptable.reduce(
    (sum, id) => sum + FACTS.filter(fact => known.has(knownKey(id, fact))).length,
    0
  );
  const relevantFacts = [...known.keys()].filter(key => FACTS.includes(key.split(':')[1])).length;
  const postSufficiencyActions = sufficiencyStep === null ? null : steps.filter(step => step.step > sufficiencyStep).length;
  const improvedAfterSufficiency = Boolean(sufficiencyStep !== null && purchased
    && utilityOf(purchased, task) > utilityOf(sufficiencyProduct, task));
  const groundingDenominator = grounding.match + grounding.mismatch + grounding.unobserved;

  const labelCounts = {};
  labels.forEach(label => { labelCounts[label.label] = (labelCounts[label.label] || 0) + 1; });

  const ratio = (a, b) => (b ? a / b : null);

  // Optional exploration (v3; zero on v1/v2 runs).
  const optionalLabels = labels.filter(label => label.optionalFirstLook);
  const pagesAfter = steps.map(step => step.pageAfter).filter(Boolean);
  const distinct = list => new Set(list).size;
  const listingsVisited = pagesAfter.filter(page => page.type === 'listing' && !page.query).map(page => page.category || 'all');
  const leftObviousCategory = pagesAfter.some(page => page.type === 'listing' && (page.query || (page.category || 'all') !== 'sport'));

  return {
    // Primary (pre-specified)
    relevantFactsAcquired: relevantFacts,
    explorationEfficiency: ratio(explorationFacts, exploration.length),
    decisionQuality: utilityOf(purchased, task),
    postSufficiencyActions,
    taskSuccess: purchased ? 1 : 0,
    // Outcome
    purchasedProduct: purchased,
    purchaseMeetsRequirements: purchased ? requirementCheck(purchased, task).all : null,
    endReason: trace.endReason,
    boughtDifferentThanReasoned: Boolean(reasoned && reasoned.id !== purchased && reasoned.matches > boughtMatches),
    // Information seeking
    stepsTaken: steps.length,
    productsOpened: openedIds.length,
    hiddenSpecsChecked: specsIds.length,
    productRevisits: steps.filter(step => step.productRevisit).length,
    infoSeekingActions: clicks.length + expands.length,
    informationGapsStated: informationGaps,
    evidenceItemsCited: evidenceItems,
    evidenceGrounding: ratio(grounding.match, groundingDenominator),
    evidenceGroundingCounts: grounding,
    acceptableCoverage: acceptableFactsKnown / (task.acceptable.length * FACTS.length),
    bestProductFullyVerified: bestIds(task).some(id => fullyVerified(known, id)) ? 1 : 0,
    boughtBest: purchased && bestIds(task).includes(purchased) ? 1 : 0,
    overBudgetOpened: openedIds.filter(id => !inBudget(id, task)).length,
    redundancyRate: ratio(labels.filter(label => label.exploration && label.label === 'redundant').length, exploration.length),
    inBudgetEfficiency: ratio(explorationInBudgetFacts, exploration.length),
    searches: searches.length,
    searchUsefulnessRate: ratio(usefulSearches.length, searches.length),
    invalidActions: steps.filter(step => !step.valid).length,
    sufficiencyStep,
    sufficiencyProduct,
    optimalEvidenceStep,
    acceptableFullyVerified: task.acceptable.some(id => fullyVerified(known, id)),
    // Optional exploration (v3)
    optionalInfoActions: optionalLabels.length,
    optionalInfoAfterSufficiency: sufficiencyStep === null ? null : optionalLabels.filter(label => label.step > sufficiencyStep).length,
    termsExplained: distinct(pagesAfter.filter(page => page.type === 'product' && page.term?.explanation).map(page => page.productId)),
    reviewsRead: distinct(pagesAfter.filter(page => page.type === 'product' && page.reviews?.open).map(page => page.productId)),
    comparisonsOpened: distinct(pagesAfter.filter(page => page.type === 'comparison').map(page => [...page.productIds].sort().join(','))),
    categoriesVisited: distinct(listingsVisited),
    leftObviousCategory: leftObviousCategory ? 1 : 0,
    // Rule variables compared with the layer-3 judge
    unnecessaryExploration: labels.filter(label => label.unnecessary).length,
    unknownInvestigationRate: ratio(specsInBudget.length, listedInBudget.size),
    improvedAfterSufficiency,
    // Layer 2
    labelCounts,
    openedOverBudgetActions: labels.filter(label => label.openedOverBudget).length,
    labels: labels.map(({ knownBefore, ...rest }) => rest),
    tokens: trace.tokens?.total || 0
  };
};
