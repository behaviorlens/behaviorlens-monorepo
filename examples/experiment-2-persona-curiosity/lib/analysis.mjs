// Phase B analysis across runs: per-arm metrics, contrasts against the
// baseline arm, primary metrics with Holm correction, outcomes and labels.
import {
  fisherExact, hedgesG, holm, mean, welchTTest
} from './stats.mjs';

// Default primary metrics (v1/v2). An experiment can name its own in
// experiment-config.json ("primaryMetrics"); binary ones are tested with Fisher.
export const BINARY_METRICS = new Set(['taskSuccess', 'boughtBest', 'bestProductFullyVerified', 'leftObviousCategory']);
export const PRIMARY_METRICS = [
  { key: 'relevantFactsAcquired', type: 'continuous' },
  { key: 'explorationEfficiency', type: 'continuous' },
  { key: 'decisionQuality', type: 'continuous' },
  { key: 'postSufficiencyActions', type: 'continuous' },
  { key: 'taskSuccess', type: 'binary' }
];

export const SECONDARY_METRICS = [
  ['productsOpened', 'Products opened'],
  ['hiddenSpecsChecked', 'Hidden specs checked'],
  ['productRevisits', 'Product revisits'],
  ['infoSeekingActions', 'Information-seeking actions'],
  ['informationGapsStated', 'Information gaps stated'],
  ['evidenceItemsCited', 'Evidence items cited'],
  ['stepsTaken', 'Steps taken'],
  ['acceptableCoverage', 'Coverage of acceptable products\' facts'],
  ['bestProductFullyVerified', 'Best product fully verified'],
  ['overBudgetOpened', 'Over-budget products opened'],
  ['redundancyRate', 'Redundancy rate'],
  ['explorationEfficiency', 'New facts per exploration action'],
  ['inBudgetEfficiency', 'In-budget facts per exploration action'],
  ['evidenceGrounding', 'Evidence grounding'],
  ['invalidActions', 'Invalid actions'],
  ['boughtBest', 'Bought the best product'],
  ['optionalInfoActions', 'Optional information opened (v3)'],
  ['termsExplained', 'Feature explanations read (v3)'],
  ['reviewsRead', 'Reviews read (v3)'],
  ['comparisonsOpened', 'Comparisons opened (v3)'],
  ['categoriesVisited', 'Category listings visited'],
  ['leftObviousCategory', 'Looked beyond the Sport listing']
];

export const LABELS = ['novel-relevant', 'novel-out-of-budget', 'optional-info', 'redundant', 'no-gain', 'decision', 'invalid'];

const values = (runs, key) => runs.map(run => run.metrics[key]).filter(value => value !== null && value !== undefined && Number.isFinite(Number(value))).map(Number);

const compare = (a, b, type) => {
  const diff = mean(a) - mean(b);
  const g = hedgesG(a, b);
  let p;
  if (type === 'binary') {
    const sa = a.filter(Boolean).length;
    const sb = b.filter(Boolean).length;
    p = fisherExact(sa, a.length - sa, sb, b.length - sb);
  } else {
    p = welchTTest(a, b).p;
  }
  return {
    baselineMean: mean(b), comparisonMean: mean(a), diff, g, p, nComparison: a.length, nBaseline: b.length
  };
};

// contrasts: [[comparison, baseline], ...]; default: every arm against baselineArm.
export const analyzeRuns = (runs, {
  arms, baselineArm, contrasts: contrastPairs, primaryMetrics
}) => {
  const primarySet = primaryMetrics
    ? primaryMetrics.map(key => ({ key, type: BINARY_METRICS.has(key) ? 'binary' : 'continuous' }))
    : PRIMARY_METRICS;
  const pairs = contrastPairs || arms.filter(arm => arm !== baselineArm).map(arm => [arm, baselineArm]);
  const valid = runs.filter(run => run.status === 'completed');
  const byArm = Object.fromEntries(arms.map(arm => [arm, valid.filter(run => run.arm === arm)]));

  const perArm = Object.fromEntries(arms.map(arm => {
    const armRuns = byArm[arm];
    const metrics = {};
    [...new Set([...primarySet.map(m => m.key), ...SECONDARY_METRICS.map(([key]) => key)])].forEach(key => {
      const v = values(armRuns, key);
      metrics[key] = { mean: mean(v), n: v.length };
    });
    const purchases = armRuns.filter(run => run.metrics.purchasedProduct);
    const nonPurchases = armRuns.filter(run => !run.metrics.purchasedProduct);
    const labelTotals = Object.fromEntries(LABELS.map(label => [
      label, armRuns.reduce((sum, run) => sum + (run.metrics.labelCounts[label] || 0), 0)
    ]));
    const tokens = armRuns.reduce((sum, run) => sum + (run.metrics.tokens || 0), 0);
    const boughtCounts = {};
    purchases.forEach(run => { boughtCounts[run.metrics.purchasedProduct] = (boughtCounts[run.metrics.purchasedProduct] || 0) + 1; });
    return [arm, {
      runs: armRuns.length,
      metrics,
      decisions: {
        bought: purchases.length,
        boughtCounts,
        failingPurchases: purchases.filter(run => !run.metrics.purchaseMeetsRequirements).map(run => run.metrics.purchasedProduct),
        meanQualityOfPurchases: mean(purchases.map(run => run.metrics.decisionQuality)),
        boughtDifferentThanReasoned: purchases.filter(run => run.metrics.boughtDifferentThanReasoned).length,
        tokensPerSuccessfulRun: purchases.length ? tokens / purchases.length : null
      },
      nonPurchase: {
        runs: nonPurchases.length,
        budgetExhausted: nonPurchases.filter(run => run.endReason === 'budget_exhausted').length,
        finish: nonPurchases.filter(run => run.endReason === 'finish').length,
        invalidOrRepeated: nonPurchases.filter(run => run.endReason === 'invalid_or_repeated').length,
        hadAcceptableVerified: nonPurchases.filter(run => run.metrics.acceptableFullyVerified).length,
        hadBestVerified: nonPurchases.filter(run => run.metrics.bestProductFullyVerified).length
      },
      labels: {
        ...labelTotals,
        openedOverBudget: armRuns.reduce((sum, run) => sum + run.metrics.openedOverBudgetActions, 0)
      },
      tokens,
      searches: armRuns.reduce((sum, run) => sum + run.metrics.searches, 0)
    }];
  }));

  const contrasts = pairs.map(([arm, baseline]) => {
    const primary = primarySet.map(metric => ({
      metric: metric.key,
      type: metric.type,
      ...compare(values(byArm[arm], metric.key), values(byArm[baseline], metric.key), metric.type)
    }));
    const adjusted = holm(primary.map(row => row.p));
    primary.forEach((row, i) => {
      row.pHolm = adjusted[i];
      row.significant = adjusted[i] < 0.05;
    });
    const secondary = SECONDARY_METRICS.map(([key, label]) => ({
      metric: key,
      label,
      ...compare(values(byArm[arm], key), values(byArm[baseline], key), BINARY_METRICS.has(key) ? 'binary' : 'continuous')
    }));
    return {
      arm, baseline, primary, secondary
    };
  });

  const purchaseRateTests = [];
  for (let i = 0; i < arms.length; i += 1) {
    for (let j = i + 1; j < arms.length; j += 1) {
      const a = perArm[arms[i]];
      const b = perArm[arms[j]];
      purchaseRateTests.push({
        a: arms[i],
        b: arms[j],
        p: fisherExact(a.decisions.bought, a.runs - a.decisions.bought, b.decisions.bought, b.runs - b.decisions.bought)
      });
    }
  }

  const pathSignatures = new Set(valid.map(run => run.steps.map(step => step.pageKeyAfter).join('>')));
  const allSearches = valid.flatMap(run => run.steps.filter(step => step.valid && step.decision.action === 'search'));

  return {
    overview: {
      runs: runs.length,
      validRuns: valid.length,
      errors: runs.length - valid.length,
      distinctPagePaths: pathSignatures.size,
      totalTokens: runs.reduce((sum, run) => sum + (run.tokens?.total || 0), 0),
      searches: allSearches.length,
      searchesWithResults: allSearches.filter(step => (step.pageAfter?.items || []).length > 0).length
    },
    perArm,
    contrasts,
    purchaseRateTests
  };
};
