#!/usr/bin/env python3
"""Phase A: validate the Big Five Openness personas on 8 short, non-Reddit
decision scenarios before running Phase B.

3 arms x 8 scenarios x reps decisions. Option order is shuffled identically
across arms per (scenario, rep). Phase B refuses to start without a passing
Phase A validation for the exact compiled persona versions on the same model.

Usage:
    python validate_personas.py --model gpt-4.1-mini --reps 10
    python validate_personas.py --mock --reps 2
"""
from __future__ import annotations

import argparse
import sys
from datetime import datetime, timezone
from typing import Any

from lib.chat_model import create_chat_model, create_mock_model
from lib.common import (
    assert_compiler_checks,
    load_compiled_personas,
    load_config,
    make_output_dir,
    pct,
    run_pool,
    seed_from,
    seeded_rng,
    stamp,
    write_json,
)
from lib.persona_compiler import resolve_arm
from lib.scenarios import OPENNESS_KINDS, PHASE_A_SYSTEM, SCENARIOS, choice_schema
from lib.stats import round_num
from lib.validation_analysis import analyze_validation

LETTERS = ('A', 'B', 'C', 'D')


def shuffled_options(scenario: dict[str, Any], rep: int) -> list[dict[str, str]]:
    rng = seeded_rng(f"{scenario['id']}:{rep}")
    options = list(scenario['options'])
    rng.shuffle(options)
    return options


def system_prompt(arm: dict[str, Any]) -> str:
    return f"{PHASE_A_SYSTEM}\n\n{arm['instruction']}" if arm['instruction'] else PHASE_A_SYSTEM


def user_message(scenario: dict[str, Any], options: list[dict[str, str]], arm: dict[str, Any]) -> str:
    lines = [
        f"Situation: {scenario['situation']}",
        '',
        'Options:',
        *[f'{LETTERS[i]}) {opt["text"]}' for i, opt in enumerate(options)],
    ]
    if arm['reminder']:
        lines.extend(['', arm['reminder']])
    return '\n'.join(lines)


def _mock_policy(*, system: str, user: str, schema: dict[str, Any], schema_name: str) -> dict[str, Any]:
    """Deterministic persona-sensitive mock policy for dry runs."""
    letters = schema['properties']['choice']['enum']
    is_high = 'unfamiliar ideas' in system
    is_low = 'familiar patterns' in system
    # Parse option lines to pick according to persona in mock mode
    option_lines = [line for line in user.splitlines() if len(line) > 3 and line[1:3] == ') ']
    required_keywords = ('verify', 'confirm', 'eligibility', 'departure board')
    open_keywords = ('unfamiliar', 'unconventional', 'alternative', 'lecture', 'craft cooperative')

    for idx, line in enumerate(option_lines):
        low = line.lower()
        if any(k in low for k in required_keywords):
            return {'reason': 'mock required check', 'choice': letters[idx]}

    if is_high:
        for idx, line in enumerate(option_lines):
            if any(k in line.lower() for k in open_keywords):
                return {'reason': 'mock high openness choice', 'choice': letters[idx]}
    if is_low:
        for idx, line in enumerate(option_lines):
            if not any(k in line.lower() for k in open_keywords):
                return {'reason': 'mock low openness choice', 'choice': letters[idx]}

    choice = letters[seed_from(user) % len(letters)]
    return {'reason': 'mock neutral choice', 'choice': choice}


def main() -> int:
    parser = argparse.ArgumentParser(description='Phase A: validate Openness personas on decision scenarios.')
    parser.add_argument('--model', type=str, default=None)
    parser.add_argument('--reps', type=int, default=None)
    parser.add_argument('--temperature', type=float, default=None)
    parser.add_argument('--concurrency', type=int, default=4)
    parser.add_argument('--mock', action='store_true', help='dry run with no API calls')
    args = parser.parse_args()

    config = load_config()
    val_cfg = config['validation']
    settings = {
        'model': 'mock' if args.mock else (args.model or val_cfg['model']),
        'temperature': val_cfg['temperature'] if args.temperature is None else args.temperature,
        'reps': args.reps if args.reps is not None else int(val_cfg['reps']),
        'arms': list(val_cfg['arms']),
        'criteria': dict(val_cfg['criteria']),
    }

    compiled = load_compiled_personas(config)
    assert_compiler_checks(compiled)
    arms = [resolve_arm(compiled, arm_id) for arm_id in settings['arms']]

    model = (
        create_mock_model(_mock_policy)
        if args.mock
        else create_chat_model(model=settings['model'], temperature=settings['temperature'])
    )

    jobs = []
    for rep in range(settings['reps']):
        for scenario in SCENARIOS:
            options = shuffled_options(scenario, rep)
            for arm in arms:
                jobs.append({'rep': rep, 'scenario': scenario, 'options': options, 'arm': arm})

    out_dir = make_output_dir('persona-validation', stamp())
    print(
        f"Phase A: {len(jobs)} decisions ({len(arms)} arms x {len(SCENARIOS)} scenarios x {settings['reps']} reps), "
        f"model {settings['model']}"
    )
    print(f'Output: {out_dir}')

    tokens = {'input': 0, 'output': 0}

    def run_job(job: dict[str, Any], index: int) -> dict[str, Any]:
        scenario = job['scenario']
        options = job['options']
        arm = job['arm']
        letters = LETTERS[:len(options)]
        sys_text = system_prompt(arm)
        usr_text = user_message(scenario, options, arm)
        record: dict[str, Any] = {
            'arm': arm['id'],
            'personaVersion': arm['version'],
            'scenarioId': scenario['id'],
            'scenarioType': scenario['type'],
            'rep': job['rep'],
            'optionOrder': [opt['kind'] for opt in options],
            'system': sys_text,
            'user': usr_text,
        }
        try:
            result = model(
                system=sys_text,
                user=usr_text,
                schema=choice_schema(letters),
                schema_name='scenario_choice',
                max_tokens=400,
            )
            chosen_letter = result['parsed']['choice']
            idx = letters.index(chosen_letter)
            tokens['input'] += result['usage']['input']
            tokens['output'] += result['usage']['output']
            record.update({
                'choice': chosen_letter,
                'kind': options[idx]['kind'],
                'reason': result['parsed']['reason'],
                'usage': result['usage'],
            })
        except Exception as exc:
            record['error'] = str(exc)
            record['kind'] = None
        if (index + 1) % 24 == 0 or (index + 1) == len(jobs):
            print(f'  {index + 1}/{len(jobs)} decisions')
        return record

    decisions = run_pool(jobs, args.concurrency, run_job)
    analysis = analyze_validation(decisions, arms=settings['arms'], criteria=settings['criteria'])

    summary = {
        'phase': 'A',
        'createdAt': datetime.now(timezone.utc).isoformat(),
        'settings': settings,
        'personas': {
            arm['id']: {
                'label': arm['label'],
                'version': arm['version'],
                'instruction': arm['instruction'],
                'reminder': arm['reminder'],
            }
            for arm in arms
        },
        'compilerChecks': compiled['checks'],
        'tokens': tokens,
        'failedCalls': sum(1 for d in decisions if d.get('error')),
        'verdict': {'pass': analysis['pass'], 'checks': analysis['checks']},
        'byArm': analysis['byArm'],
        'scenarioLevel': analysis['scenarioLevel'],
        'perScenario': analysis['perScenario'],
    }

    report_lines = [
        f"# Phase A: persona validation ({settings['model']})",
        '',
        f"Verdict: **{'validated' if analysis['pass'] else 'NOT validated'}**. "
        f"{len(jobs)} decisions, {summary['failedCalls']} failed calls, {tokens['input'] + tokens['output']} tokens.",
        '',
        '| Check | Value | Pass |',
        '| --- | --- | --- |',
        *[f"| {c['name']} | {c['value']} | {'yes' if c['pass'] else 'no'} |" for c in analysis['checks']],
        (
            f"| Scenario-level test (conservative unit) | "
            f"{analysis['scenarioLevel']['high']}/{analysis['scenarioLevel']['of']} vs "
            f"{analysis['scenarioLevel']['low']}/{analysis['scenarioLevel']['of']}, "
            f"p = {round_num(analysis['scenarioLevel']['p'], 3)} | (reported) |"
        ),
        '',
        '## Choices per arm',
        '',
        '| Arm | Openness choice (optional) | Novel / alternative perspective | Sticks to familiar | Checks required info |',
        '| --- | --- | --- | --- | --- |',
        *[
            f"| {arm['label']} | {pct(analysis['byArm'][arm['id']]['opennessRate'])} | "
            f"{pct(analysis['byArm'][arm['id']]['seeksNovelOrPerspectivesRate'])} | "
            f"{pct(analysis['byArm'][arm['id']]['sticksFamiliarRate'])} | "
            f"{pct(analysis['byArm'][arm['id']]['checksRequiredRate'])} |"
            for arm in arms
        ],
        '',
        '## Per scenario',
        '',
        f"| Scenario | Value / cost / relevance | {' | '.join(arm['label'] for arm in arms)} |",
        f"| --- | --- | {' | '.join('---' for _ in arms)} |",
        *[
            f"| {row['title']} | {row['profile']} | "
            f"{' | '.join(row['arms'][arm['id']]['text'] for arm in arms)} |"
            for row in analysis['perScenario']
        ],
        '',
        '## Personas',
        '',
        *[f"- {arm['label']}: version `{arm['version']}`" for arm in arms if arm['instruction']],
    ]

    write_json(out_dir / 'decisions.json', decisions)
    write_json(out_dir / 'summary.json', summary)
    (out_dir / 'validation-report.md').write_text('\n'.join(report_lines) + '\n', encoding='utf-8')

    print()
    for check in analysis['checks']:
        tag = 'PASS' if check['pass'] else 'FAIL'
        print(f"  {tag}  {check['name']}: {check['value']}")
    print(f"\nVerdict: {'validated' if analysis['pass'] else 'NOT validated'} ({out_dir})")
    if settings['reps'] < int(val_cfg['reps']):
        print(f"This was a short trial ({settings['reps']} of {val_cfg['reps']} reps): it does not unlock Phase B.")
        print(f"Run the full Phase A with --reps {val_cfg['reps']}.")
        return 0
    if not analysis['pass']:
        print('Revise personas.json and run Phase A again before Phase B.')
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
