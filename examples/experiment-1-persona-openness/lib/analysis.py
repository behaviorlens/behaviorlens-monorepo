"""Phase B statistical analysis across runs: per-arm metrics, contrasts against
the baseline arm, primary metrics with Holm-Bonferroni correction, outcomes,
and Layer 2 action label totals.
"""
from __future__ import annotations

import math
from typing import Any, Sequence

from .stats import fisher_exact, hedges_g, holm, mean, welch_t_test

PRIMARY_METRICS: list[dict[str, str]] = [
    {'key': 'uniquePagesVisited', 'type': 'continuous'},
    {'key': 'postsInspected', 'type': 'continuous'},
    {'key': 'explorationEfficiency', 'type': 'continuous'},
    {'key': 'taskReward', 'type': 'continuous'},
    {'key': 'taskSuccess', 'type': 'binary'},
]

SECONDARY_METRICS: list[tuple[str, str]] = [
    ('stepsTaken', 'Steps taken'),
    ('forumsVisited', 'Distinct forums visited'),
    ('tangentialVisits', 'Tangential pages visited'),
    ('pageRevisits', 'Page revisits'),
    ('postRevisits', 'Post revisits'),
    ('scrollActions', 'Scroll actions'),
    ('navigationActions', 'Navigation actions'),
    ('informationGapsStated', 'Information gaps stated'),
    ('evidenceItemsCited', 'Evidence items cited'),
    ('evidenceGrounding', 'Evidence grounding'),
    ('redundancyRate', 'Redundancy rate'),
    ('targetNovelEfficiency', 'Novel target actions per exploration step'),
    ('invalidActions', 'Invalid actions'),
    ('finishedWithAnswer', 'Submitted final answer'),
]

LABELS = ('novel-target', 'novel-tangential', 'redundant', 'no-gain', 'decision', 'invalid')


def _values(runs: Sequence[dict[str, Any]], key: str) -> list[float]:
    out: list[float] = []
    for run in runs:
        val = (run.get('metrics') or {}).get(key)
        if val is None or isinstance(val, bool):
            if isinstance(val, bool):
                out.append(1.0 if val else 0.0)
            continue
        try:
            num = float(val)
        except (TypeError, ValueError):
            continue
        if math.isfinite(num):
            out.append(num)
    return out


def _compare(a: Sequence[float], b: Sequence[float], metric_type: str) -> dict[str, Any]:
    ma = mean(a)
    mb = mean(b)
    diff = ma - mb if (math.isfinite(ma) and math.isfinite(mb)) else math.nan
    g = hedges_g(a, b)
    if metric_type == 'binary':
        sa = sum(1 for x in a if x)
        sb = sum(1 for x in b if x)
        p = fisher_exact(sa, len(a) - sa, sb, len(b) - sb)
    else:
        p = welch_t_test(a, b)['p']
    return {
        'baselineMean': mb,
        'comparisonMean': ma,
        'diff': diff,
        'g': g,
        'p': p,
        'nComparison': len(a),
        'nBaseline': len(b),
    }


def analyze_runs(
    runs: Sequence[dict[str, Any]],
    *,
    arms: Sequence[str],
    baseline_arm: str,
) -> dict[str, Any]:
    valid = [run for run in runs if run.get('status') == 'completed']
    by_arm = {arm: [run for run in valid if run.get('arm') == arm] for arm in arms}

    metric_keys = [m['key'] for m in PRIMARY_METRICS] + [k for k, _ in SECONDARY_METRICS]
    per_arm: dict[str, Any] = {}
    for arm in arms:
        arm_runs = by_arm[arm]
        metrics = {}
        for key in metric_keys:
            vals = _values(arm_runs, key)
            metrics[key] = {'mean': mean(vals), 'n': len(vals)}
        succeeded = [r for r in arm_runs if (r.get('metrics') or {}).get('taskSuccess')]
        finished = [r for r in arm_runs if r.get('endReason') == 'finish']
        incomplete = [r for r in arm_runs if r.get('endReason') != 'finish']
        label_totals = {
            lbl: sum((r.get('metrics') or {}).get('labelCounts', {}).get(lbl, 0) for r in arm_runs)
            for lbl in LABELS
        }
        tokens = sum(int((r.get('metrics') or {}).get('tokens') or 0) for r in arm_runs)
        per_arm[arm] = {
            'runs': len(arm_runs),
            'metrics': metrics,
            'outcomes': {
                'succeeded': len(succeeded),
                'finished': len(finished),
                'meanRewardOfFinished': mean([float((r.get('metrics') or {}).get('taskReward') or 0.0) for r in finished]),
                'tokensPerSuccessfulRun': (tokens / len(succeeded)) if succeeded else None,
            },
            'incomplete': {
                'runs': len(incomplete),
                'budgetExhausted': sum(1 for r in incomplete if r.get('endReason') == 'budget_exhausted'),
                'invalidOrRepeated': sum(1 for r in incomplete if r.get('endReason') == 'invalid_or_repeated'),
                'environmentStopped': sum(1 for r in incomplete if r.get('endReason') == 'environment_stopped'),
            },
            'labels': label_totals,
            'tokens': tokens,
        }

    contrasts = []
    for arm in arms:
        if arm == baseline_arm:
            continue
        primary = [
            {
                'metric': m['key'],
                'type': m['type'],
                **_compare(_values(by_arm[arm], m['key']), _values(by_arm[baseline_arm], m['key']), m['type']),
            }
            for m in PRIMARY_METRICS
        ]
        adjusted = holm([row['p'] for row in primary])
        for row, p_holm in zip(primary, adjusted):
            row['pHolm'] = p_holm
            row['significant'] = bool(math.isfinite(p_holm) and p_holm < 0.05)

        secondary = [
            {
                'metric': key,
                'label': label,
                **_compare(_values(by_arm[arm], key), _values(by_arm[baseline_arm], key), 'continuous'),
            }
            for key, label in SECONDARY_METRICS
        ]
        contrasts.append({
            'arm': arm,
            'baseline': baseline_arm,
            'primary': primary,
            'secondary': secondary,
        })

    success_rate_tests = []
    for i in range(len(arms)):
        for j in range(i + 1, len(arms)):
            a = per_arm[arms[i]]
            b = per_arm[arms[j]]
            success_rate_tests.append({
                'a': arms[i],
                'b': arms[j],
                'p': fisher_exact(
                    a['outcomes']['succeeded'],
                    a['runs'] - a['outcomes']['succeeded'],
                    b['outcomes']['succeeded'],
                    b['runs'] - b['outcomes']['succeeded'],
                ),
            })

    path_signatures = {
        '>'.join(str(step.get('pageKeyAfter') or '') for step in run.get('steps', []))
        for run in valid
    }

    return {
        'overview': {
            'runs': len(runs),
            'validRuns': len(valid),
            'errors': len(runs) - len(valid),
            'distinctPagePaths': len(path_signatures),
            'totalTokens': sum(int((r.get('tokens') or {}).get('total') or 0) for r in runs),
        },
        'perArm': per_arm,
        'contrasts': contrasts,
        'successRateTests': success_rate_tests,
    }
