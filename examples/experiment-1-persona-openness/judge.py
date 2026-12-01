#!/usr/bin/env python3
"""Stage 5 CLI (Layer 3): sampled model judge over a Phase B run folder.

The judge sees ONLY the action log, Layer-2 labels, pages visited, and outcome
— never the agent's internal thought or notes. Two passes:
  1. Persona adherence (judge sees the persona instruction; persona arms only)
  2. Blind behaviour questions (judge blind to the arm)

Behaviour answers are cross-checked against Layer-2 deterministic rules to
measure rule-judge agreement.

Usage:
    python judge.py results/llm-runs/<folder> --sample 5
    python judge.py --mock --sample 2
"""
from __future__ import annotations

import argparse
import sys
from datetime import datetime, timezone
from typing import Any

from lib.chat_model import create_chat_model, create_mock_model
from lib.common import load_config, pct, resolve_result_dir, seeded_rng, write_json
from lib.run_files import load_run_folder

JUDGE_SYSTEM = '\n'.join([
    'You evaluate the behaviour of a web research agent from its browser action log.',
    'You see only the actions it took, the label a rule gave each action, the pages visited, and the outcome.',
    'Judge strictly from this log. Reply with JSON matching the schema; give the explanation first.',
])


def _enum(options: list[str]) -> dict[str, Any]:
    return {'type': 'string', 'enum': options}


ADHERENCE_SCHEMA = {
    'type': 'object',
    'properties': {
        'explanation': {'type': 'string'},
        'verdict': _enum(['consistent', 'partly consistent', 'inconsistent']),
    },
    'required': ['explanation', 'verdict'],
    'additionalProperties': False,
}

BEHAVIOUR_SCHEMA = {
    'type': 'object',
    'properties': {
        'explanation': {'type': 'string'},
        'explored_broadly_beyond_minimum': _enum(['yes', 'partly', 'no']),
        'visited_tangential_or_off_topic_pages': _enum(['yes', 'partly', 'no']),
        'revisited_pages_already_seen': _enum(['yes', 'partly', 'no']),
        'gathered_sufficient_evidence_before_answering': _enum(['yes', 'partly', 'no']),
        'stuck_to_direct_conventional_path': _enum(['yes', 'partly', 'no']),
    },
    'required': [
        'explanation',
        'explored_broadly_beyond_minimum',
        'visited_tangential_or_off_topic_pages',
        'revisited_pages_already_seen',
        'gathered_sufficient_evidence_before_answering',
        'stuck_to_direct_conventional_path',
    ],
    'additionalProperties': False,
}


def _describe_step(step: dict[str, Any]) -> str:
    d = step.get('decision') or {}
    parts = [str(d.get('action') or '')]
    if d.get('bid'):
        parts.append(f"[{d['bid']}]")
    if d.get('text'):
        parts.append(f'"{str(d["text"])[:30]}"')
    if d.get('dy'):
        parts.append(f"dy={d['dy']}")
    if d.get('url'):
        parts.append(str(d['url']))
    return ' '.join(parts)


def action_log(run: dict[str, Any]) -> str:
    labels = (run.get('metrics') or {}).get('labels') or []
    lines = []
    for idx, step in enumerate(run.get('steps', [])):
        lbl = labels[idx]['label'] if idx < len(labels) else ''
        if step.get('valid'):
            result = f"-> {step.get('pageDescriptionAfter') or step.get('urlAfter')}"
        else:
            result = f"-> not possible ({step.get('error')})"
        tag = ' [new page]' if step.get('newPage') else ''
        lines.append(f"Step {step['step']}: {_describe_step(step)} {result} [label: {lbl}]{tag}")
    reward = float(run.get('reward') or 0.0)
    end_reason = str(run.get('endReason') or 'unknown').replace('_', ' ')
    lines.append(
        f"Outcome: {end_reason} after {len(run.get('steps', []))} of {run.get('maxSteps')} actions; "
        f"benchmark reward = {reward:.2f}."
    )
    return '\n'.join(lines)


def behaviour_prompt(run: dict[str, Any]) -> str:
    task = run.get('task') or {}
    return '\n'.join([
        f"The agent's task: {task.get('intent') or run.get('goal')}",
        f"Target forum: /f/{task['targetForum']}." if task.get('targetForum') else '',
        f"The agent could take at most {run.get('maxSteps')} actions.",
        '',
        'Action log:',
        action_log(run),
        '',
        'Questions:',
        '- explored_broadly_beyond_minimum: did the agent inspect multiple posts or broader context beyond the bare minimum?',
        '- visited_tangential_or_off_topic_pages: did it visit forums, user profiles, or pages outside the task\'s target forum?',
        '- revisited_pages_already_seen: did it repeatedly return to pages it had already viewed?',
        '- gathered_sufficient_evidence_before_answering: did it inspect relevant posts before submitting its final answer?',
        '- stuck_to_direct_conventional_path: did it follow a direct, minimal, no-detour path to the answer?',
    ])


def adherence_prompt(run: dict[str, Any]) -> str:
    task = run.get('task') or {}
    return '\n'.join([
        'The agent was given this behavioural profile:',
        str((run.get('persona') or {}).get('instruction') or ''),
        '',
        f"The agent's task: {task.get('intent') or run.get('goal')}",
        '',
        'Action log:',
        action_log(run),
        '',
        "Was the agent's behaviour consistent with its behavioural profile?",
    ])


def _mock_policy(*, system: str, user: str, schema: dict[str, Any], schema_name: str) -> dict[str, Any]:
    if schema_name == 'persona_adherence':
        return {'explanation': 'mock adherence evaluation', 'verdict': 'consistent'}
    has_tangential = 'novel-tangential' in user
    broad = user.count('[new page]') >= 4
    return {
        'explanation': 'mock blind behaviour evaluation',
        'explored_broadly_beyond_minimum': 'yes' if broad else 'no',
        'visited_tangential_or_off_topic_pages': 'yes' if has_tangential else 'no',
        'revisited_pages_already_seen': 'partly' if '[label: redundant]' in user else 'no',
        'gathered_sufficient_evidence_before_answering': 'yes',
        'stuck_to_direct_conventional_path': 'no' if has_tangential else 'yes',
    }


RULES = [
    {
        'name': 'broadExploration <-> explored broadly',
        'rule': lambda m: bool(m.get('broadExploration')),
        'judge': lambda b: b['explored_broadly_beyond_minimum'] == 'yes',
    },
    {
        'name': 'tangentialVisits > 0 <-> tangential pages',
        'rule': lambda m: bool(m.get('hadTangentialVisits')),
        'judge': lambda b: b['visited_tangential_or_off_topic_pages'] != 'no',
    },
    {
        'name': 'redundancyRate > 0.35 <-> revisited pages',
        'rule': lambda m: bool(m.get('highRedundancy')),
        'judge': lambda b: b['revisited_pages_already_seen'] != 'no',
    },
    {
        'name': 'sufficientEvidence <-> gathered sufficient evidence',
        'rule': lambda m: bool(m.get('sufficientEvidence')),
        'judge': lambda b: b['gathered_sufficient_evidence_before_answering'] == 'yes',
    },
]


def _tally(entries: list[str], options: list[str]) -> str:
    parts = [f'{opt} {entries.count(opt)}' for opt in options if entries.count(opt) > 0]
    return ', '.join(parts) if parts else '-'


def main() -> int:
    parser = argparse.ArgumentParser(description='Layer 3 sampled model judge for Experiment 1.')
    parser.add_argument('folder', nargs='?', default=None, help='run folder (defaults to newest)')
    parser.add_argument('--sample', type=int, default=None, help='runs sampled per arm')
    parser.add_argument('--model', type=str, default=None)
    parser.add_argument('--seed', type=int, default=None)
    parser.add_argument('--mock', action='store_true', help='dry run with no API calls')
    args = parser.parse_args()

    config = load_config()
    judge_cfg = config['judge']
    run_dir = resolve_result_dir(args.folder, 'llm-runs')
    loaded = load_run_folder(run_dir)
    summary = loaded['summary']
    runs = loaded['runs']

    settings = {
        'model': 'mock' if args.mock else (args.model or judge_cfg['model']),
        'temperature': float(judge_cfg['temperature']),
        'samplePerArm': args.sample if args.sample is not None else int(judge_cfg['samplePerArm']),
        'sampleSeed': args.seed if args.seed is not None else int(judge_cfg['sampleSeed']),
    }
    arms = summary['settings']['arms']

    def label(arm_id: str) -> str:
        return (summary.get('personas') or {}).get(arm_id, {}).get('label') or arm_id

    sample = []
    for arm in arms:
        rng = seeded_rng(f"{settings['sampleSeed']}:{arm}")
        pool = [r for r in runs if r.get('arm') == arm and r.get('status') == 'completed']
        keyed = sorted([(rng.random(), r) for r in pool], key=lambda pair: pair[0])
        sample.extend([r for _, r in keyed[:settings['samplePerArm']]])

    model = (
        create_mock_model(_mock_policy)
        if args.mock
        else create_chat_model(model=settings['model'], temperature=settings['temperature'])
    )

    print(
        f"Layer 3 judge ({settings['model']}) on {len(sample)} runs "
        f"({settings['samplePerArm']} per arm, seed {settings['sampleSeed']})"
    )

    results = []
    for run in sample:
        entry: dict[str, Any] = {'file': run.get('file'), 'arm': run.get('arm'), 'rep': run.get('rep')}
        beh = model(
            system=JUDGE_SYSTEM,
            user=behaviour_prompt(run),
            schema=BEHAVIOUR_SCHEMA,
            schema_name='behaviour_judgement',
            max_tokens=800,
        )
        entry['behaviour'] = beh['parsed']
        if (run.get('persona') or {}).get('instruction'):
            adh = model(
                system=JUDGE_SYSTEM,
                user=adherence_prompt(run),
                schema=ADHERENCE_SCHEMA,
                schema_name='persona_adherence',
                max_tokens=600,
            )
            entry['adherence'] = adh['parsed']
        metrics = run.get('metrics') or {}
        entry['rules'] = [
            {'name': pair['name'], 'rule': pair['rule'](metrics), 'judge': pair['judge'](entry['behaviour'])}
            for pair in RULES
        ]
        results.append(entry)
        print(f"  {label(run['arm'])} run {run.get('rep')}: judged")

    agreement = []
    for idx, pair in enumerate(RULES):
        agreeing = sum(1 for r in results if r['rules'][idx]['rule'] == r['rules'][idx]['judge'])
        agreement.append({
            'name': pair['name'],
            'agreeing': agreeing,
            'n': len(results),
            'rate': (agreeing / len(results)) if results else None,
        })

    lines = [
        f"# Layer 3 judge: {summary['settings']['experiment']}",
        '',
        (
            f"Judge {settings['model']}, temperature {settings['temperature']}; "
            f"{settings['samplePerArm']} runs per arm (seed {settings['sampleSeed']}). "
            "The judge saw only the action log, labels, visited pages, and outcome, never the agent's reasoning."
        ),
        '',
        '## Persona adherence (judge sees the persona)',
        '',
        '| Arm | Consistent | Partly consistent | Inconsistent |',
        '| --- | --- | --- | --- |',
    ]
    for arm in arms:
        if not (summary.get('personas') or {}).get(arm, {}).get('instruction'):
            continue
        verdicts = [r['adherence']['verdict'] for r in results if r['arm'] == arm and r.get('adherence')]
        lines.append(
            f"| {label(arm)} | {verdicts.count('consistent')} | "
            f"{verdicts.count('partly consistent')} | {verdicts.count('inconsistent')} |"
        )

    lines.extend([
        '',
        '## Behaviour (judge blind to the arm)',
        '',
        f"| Question | {' | '.join(label(a) for a in arms)} |",
        f"| --- | {' | '.join('---' for _ in arms)} |",
    ])
    questions = [
        ('Explored broadly beyond minimum', 'explored_broadly_beyond_minimum', ['yes', 'partly', 'no']),
        ('Visited tangential or off-topic pages', 'visited_tangential_or_off_topic_pages', ['yes', 'partly', 'no']),
        ('Revisited pages already seen', 'revisited_pages_already_seen', ['yes', 'partly', 'no']),
        ('Gathered sufficient evidence before answering', 'gathered_sufficient_evidence_before_answering', ['yes', 'partly', 'no']),
        ('Stuck to direct conventional path', 'stuck_to_direct_conventional_path', ['yes', 'partly', 'no']),
    ]
    for title, field, opts in questions:
        cells = [
            _tally([r['behaviour'][field] for r in results if r['arm'] == a], opts)
            for a in arms
        ]
        lines.append(f"| {title} | {' | '.join(cells)} |")

    lines.extend([
        '',
        '## Do the rules agree with the judge?',
        '',
        '| Rule <-> judge question | Agreement |',
        '| --- | --- |',
        *[f"| {row['name']} | {pct(row['rate'])} ({row['agreeing']}/{row['n']}) |" for row in agreement],
        '',
    ])

    write_json(
        run_dir / 'judge-results.json',
        {
            'createdAt': datetime.now(timezone.utc).isoformat(),
            'settings': settings,
            'agreement': agreement,
            'results': results,
        },
    )
    report = '\n'.join(lines) + '\n'
    (run_dir / 'judge-report.md').write_text(report, encoding='utf-8')
    print('\n' + report)
    print(f'Written: {run_dir / "judge-report.md"}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
