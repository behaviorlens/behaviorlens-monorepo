#!/usr/bin/env python3
"""Stage 5 CLI (Layers 1 and 2): analyzes a Phase B run folder and writes
metrics-analysis.json and metrics-analysis.md.

Usage:
    python analyze.py                                  (newest llm-runs folder)
    python analyze.py results/llm-runs/<folder>
"""
from __future__ import annotations

import math
import sys
from datetime import datetime, timezone

from lib.analysis import LABELS, analyze_runs
from lib.common import pct, resolve_result_dir, write_json
from lib.run_files import load_run_folder
from lib.stats import round_num

RATE_METRICS = frozenset({'taskSuccess', 'evidenceGrounding', 'redundancyRate', 'finishedWithAnswer'})


def _fmt(value: float | None, digits: int = 2) -> str:
    if value is None or not math.isfinite(value):
        return 'n/a'
    return str(round_num(value, digits))


def _fmt_p(p: float | None) -> str:
    if p is None or not math.isfinite(p):
        return 'n/a'
    return '< 0.001' if p < 0.001 else f'{p:.3f}'


def _show(metric: str, value: float | None) -> str:
    return pct(value) if metric in RATE_METRICS else _fmt(value)


def _show_diff(metric: str, value: float | None) -> str:
    if value is None or not math.isfinite(value):
        return 'n/a'
    sign = '+' if value >= 0 else ''
    if metric in RATE_METRICS:
        return f'{sign}{_fmt(value * 100.0, 0)} pts'
    return f'{sign}{_fmt(value)}'


def main() -> int:
    explicit = sys.argv[1] if len(sys.argv) > 1 else None
    run_dir = resolve_result_dir(explicit, 'llm-runs')
    loaded = load_run_folder(run_dir)
    summary = loaded['summary']
    runs = loaded['runs']
    settings = summary['settings']
    arms = settings['arms']
    baseline_arm = settings['baselineArm']

    def label(arm_id: str) -> str:
        return (summary.get('personas') or {}).get(arm_id, {}).get('label') or arm_id

    analysis = analyze_runs(runs, arms=arms, baseline_arm=baseline_arm)
    validation = summary.get('validation')
    validation_text = validation if isinstance(validation, str) else (validation or {}).get('folder', 'none')
    rel_folder = '/'.join(run_dir.parts[-2:])

    lines = [
        f"# Phase B metrics: {settings['experiment']}",
        '',
        (
            f"Folder: `{rel_folder}`. Model {settings['model']}, temperature {settings['temperature']}, "
            f"max {settings['maxSteps']} actions, navigation `{settings.get('navigationMode', 'full')}`, "
            f"prompt version `{settings['promptVersion']}`."
        ),
        f'Phase A validation used: {validation_text}.',
        '',
        '## Overview',
        '',
        f"| Valid runs | {analysis['overview']['validRuns']} of {analysis['overview']['runs']} ({analysis['overview']['errors']} errors) |",
        '| --- | --- |',
        f"| Distinct page paths | {analysis['overview']['distinctPagePaths']} of {analysis['overview']['validRuns']} |",
        f"| Total tokens | {analysis['overview']['totalTokens']:,} |",
        '',
    ]

    for contrast in analysis['contrasts']:
        lines.extend([
            f"## Primary metrics: {label(contrast['arm'])} - {label(contrast['baseline'])} (Holm-corrected)",
            '',
            f"| Metric | {label(contrast['baseline'])} | {label(contrast['arm'])} | Diff. | Hedges' g | p | p (Holm) | Sig. |",
            '| --- | --- | --- | --- | --- | --- | --- | --- |',
        ])
        for row in contrast['primary']:
            sig = '**yes**' if row['significant'] else 'no'
            lines.append(
                f"| {row['metric']} | {_show(row['metric'], row['baselineMean'])} | "
                f"{_show(row['metric'], row['comparisonMean'])} | {_show_diff(row['metric'], row['diff'])} | "
                f"{_fmt(row['g'])} | {_fmt_p(row['p'])} | {_fmt_p(row['pHolm'])} | {sig} |"
            )
        lines.extend([
            '',
            "taskSuccess uses Fisher's exact test; continuous metrics use Welch's t-test.",
            '',
        ])

    if analysis['contrasts']:
        first = analysis['contrasts'][0]
        lines.extend([
            f"## Secondary metrics ({label(first['arm'])} - {label(first['baseline'])}, uncorrected)",
            '',
            f"| Metric | {' | '.join(label(a) for a in arms)} | Diff. | g | p |",
            f"| --- | {' | '.join('---' for _ in arms)} | --- | --- | --- |",
        ])
        for row in first['secondary']:
            means = [_show(row['metric'], analysis['perArm'][a]['metrics'][row['metric']]['mean']) for a in arms]
            lines.append(
                f"| {row['label']} | {' | '.join(means)} | {_show_diff(row['metric'], row['diff'])} | "
                f"{_fmt(row['g'])} | {_fmt_p(row['p'])} |"
            )
        lines.append('')

    def add_row(title: str, fn) -> None:
        lines.append(f"| {title} | {' | '.join(str(fn(analysis['perArm'][a])) for a in arms)} |")

    lines.extend([
        '## Outcomes',
        '',
        f"| | {' | '.join(label(a) for a in arms)} |",
        f"| --- | {' | '.join('---' for _ in arms)} |",
    ])
    add_row('Succeeded (reward = 1.0)', lambda a: f"{a['outcomes']['succeeded']} / {a['runs']}")
    add_row('Submitted final answer', lambda a: f"{a['outcomes']['finished']} / {a['runs']}")
    add_row('Mean reward (finished runs)', lambda a: _fmt(a['outcomes']['meanRewardOfFinished']))
    add_row(
        'Tokens per successful run',
        lambda a: f"{round(a['outcomes']['tokensPerSuccessfulRun']):,}" if a['outcomes']['tokensPerSuccessfulRun'] else 'n/a',
    )
    lines.append('')
    sr_text = '; '.join(
        f"{label(t['a'])} vs {label(t['b'])} p = {_fmt_p(t['p'])}" for t in analysis['successRateTests']
    )
    lines.extend([f'Success rate, Fisher exact: {sr_text}.', ''])

    lines.extend([
        '## Incomplete runs (no final answer)',
        '',
        f"| | {' | '.join(label(a) for a in arms)} |",
        f"| --- | {' | '.join('---' for _ in arms)} |",
    ])
    add_row('Incomplete runs', lambda a: a['incomplete']['runs'])
    add_row('Ran out of action budget', lambda a: a['incomplete']['budgetExhausted'])
    add_row('Invalid / repeated actions', lambda a: a['incomplete']['invalidOrRepeated'])
    add_row('Environment stopped early', lambda a: a['incomplete']['environmentStopped'])
    lines.append('')

    lines.extend([
        '## Action labels (layer 2, totals)',
        '',
        f"| Label | {' | '.join(label(a) for a in arms)} |",
        f"| --- | {' | '.join('---' for _ in arms)} |",
    ])
    for lbl in LABELS:
        add_row(f'`{lbl}`', lambda a, name=lbl: a['labels'][name])
    lines.append('')

    json_runs = [
        {
            'file': r.get('file'),
            'arm': r.get('arm'),
            'taskId': (r.get('task') or {}).get('id'),
            'rep': r.get('rep'),
            'status': r.get('status'),
            'metrics': {k: v for k, v in (r.get('metrics') or {}).items() if k != 'labels'},
        }
        for r in runs
    ]
    write_json(
        run_dir / 'metrics-analysis.json',
        {'createdAt': datetime.now(timezone.utc).isoformat(), **analysis, 'runs': json_runs},
    )
    report = '\n'.join(lines) + '\n'
    (run_dir / 'metrics-analysis.md').write_text(report, encoding='utf-8')
    print(report)
    print(f'Written: {run_dir / "metrics-analysis.md"}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
