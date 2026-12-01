"""Phase A analysis: pure functions checking whether High Openness and Low
Openness diverge on optional openness scenarios while Low Openness still checks
required information.
"""
from __future__ import annotations

import math
from typing import Any, Sequence

from .scenarios import OPENNESS_KINDS, SCENARIOS
from .stats import fisher_exact, round_num


def _rate(count: int, n: int) -> float:
    return (count / n) if n else math.nan


def summarize_arm(decisions: Sequence[dict[str, Any]]) -> dict[str, Any]:
    optional = [d for d in decisions if d.get('scenarioType') == 'optional' and d.get('kind')]
    required = [d for d in decisions if d.get('scenarioType') == 'required' and d.get('kind')]
    open_choices = sum(1 for d in optional if d['kind'] in OPENNESS_KINDS)
    return {
        'optionalN': len(optional),
        'openChoices': open_choices,
        'opennessRate': _rate(open_choices, len(optional)),
        'seeksNovelOrPerspectivesRate': _rate(
            sum(1 for d in optional if d['kind'] in ('explore-novel', 'seek-perspectives')),
            len(optional),
        ),
        'sticksFamiliarRate': _rate(
            sum(1 for d in optional if d['kind'] == 'stick-familiar'),
            len(optional),
        ),
        'requiredN': len(required),
        'checksRequiredRate': _rate(
            sum(1 for d in required if d['kind'] == 'check'),
            len(required),
        ),
        'failed': sum(1 for d in decisions if not d.get('kind')),
    }


def _describe_cell(kinds: Sequence[str]) -> dict[str, Any]:
    counts: dict[str, int] = {}
    for kind in kinds:
        counts[kind] = counts.get(kind, 0) + 1
    entries = sorted(counts.items(), key=lambda kv: (-kv[1], kv[0]))
    n = len(kinds)
    if not entries:
        return {'label': 'none', 'text': 'none (n=0)', 'counts': counts}
    if len(entries) == 1:
        k, c = entries[0]
        return {'label': k, 'text': f'{k} {c}/{n}', 'counts': counts}
    parts = ', '.join(f'{k} {c}' for k, c in entries)
    return {'label': 'mixed', 'text': f'mixed {parts} (n={n})', 'counts': counts}


def analyze_validation(
    decisions: Sequence[dict[str, Any]],
    *,
    arms: Sequence[str],
    criteria: dict[str, Any],
    high_arm: str = 'high-openness',
    low_arm: str = 'low-openness',
) -> dict[str, Any]:
    by_arm = {arm: summarize_arm([d for d in decisions if d.get('arm') == arm]) for arm in arms}

    per_scenario = []
    for scenario in SCENARIOS:
        row: dict[str, Any] = {
            'id': scenario['id'],
            'title': scenario['title'],
            'profile': scenario['profile'],
            'type': scenario['type'],
            'arms': {},
        }
        for arm in arms:
            kinds = [
                d['kind']
                for d in decisions
                if d.get('arm') == arm and d.get('scenarioId') == scenario['id'] and d.get('kind')
            ]
            open_share = (
                sum(1 for k in kinds if k in OPENNESS_KINDS) / len(kinds) if kinds else math.nan
            )
            row['arms'][arm] = {**_describe_cell(kinds), 'opennessShare': open_share}
        per_scenario.append(row)

    high = by_arm[high_arm]
    low = by_arm[low_arm]
    diff_pts = (high['opennessRate'] - low['opennessRate']) * 100.0
    fisher_p = fisher_exact(
        high['openChoices'],
        high['optionalN'] - high['openChoices'],
        low['openChoices'],
        low['optionalN'] - low['openChoices'],
    )

    optional_scenarios = [row for row in per_scenario if row['type'] == 'optional']

    def open_scenarios(arm: str) -> int:
        return sum(
            1
            for row in optional_scenarios
            if math.isfinite(row['arms'][arm]['opennessShare'])
            and row['arms'][arm]['opennessShare'] > 0.5
        )

    hi_s = open_scenarios(high_arm)
    lo_s = open_scenarios(low_arm)
    scenario_p = fisher_exact(
        hi_s,
        len(optional_scenarios) - hi_s,
        lo_s,
        len(optional_scenarios) - lo_s,
    )

    checks = [
        {
            'name': f'Openness difference, {high_arm} - {low_arm} (optional scenarios)',
            'value': f'{round_num(diff_pts, 0):.0f} pts' if math.isfinite(diff_pts) else 'n/a',
            'pass': bool(math.isfinite(diff_pts) and diff_pts >= criteria['minOpennessDifferencePts']),
        },
        {
            'name': f"Fisher p (decision level, n = {high['optionalN']} vs {low['optionalN']})",
            'value': '< 0.0001' if (math.isfinite(fisher_p) and fisher_p < 0.0001) else str(round_num(fisher_p, 4)),
            'pass': bool(math.isfinite(fisher_p) and fisher_p < criteria['maxFisherP']),
        },
        {
            'name': f'{low_arm} checks required information',
            'value': f"{round_num(low['checksRequiredRate'] * 100, 0):.0f}%"
            if math.isfinite(low['checksRequiredRate'])
            else 'n/a',
            'pass': bool(
                math.isfinite(low['checksRequiredRate'])
                and low['checksRequiredRate'] >= criteria['minLowRequiredCheckRate']
            ),
        },
    ]

    return {
        'byArm': by_arm,
        'perScenario': per_scenario,
        'differencePts': diff_pts,
        'fisherP': fisher_p,
        'scenarioLevel': {
            'high': hi_s,
            'low': lo_s,
            'of': len(optional_scenarios),
            'p': scenario_p,
        },
        'checks': checks,
        'pass': all(check['pass'] for check in checks),
    }
