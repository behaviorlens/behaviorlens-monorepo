#!/usr/bin/env python3
"""Phase B: the WebArena-Verified Reddit persona experiment.

Each run is one LLM agent with one arm's Big Five Openness persona executing a
Reddit task in BrowserGym (Playwright), recorded into BehaviorLens via
behaviorlens_recorder.py. Runs are interleaved across arms; every run file
stores the exact system prompt, each step's user message, page states, reward,
Layer 1 metrics, and Layer 2 action labels.

Usage:
    python run_experiment.py --experiment persona-openness-v1 --runs 15
    python run_experiment.py --experiment persona-openness-v2 --runs 1
    python run_experiment.py --task 67 --runs 3
    python run_experiment.py --mock --runs 2 --no-record
"""
from __future__ import annotations

import argparse
import os
import sys
import traceback
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from behaviorlens_recorder import BehaviorLensRecorder
from lib.agent_prompt import action_schema, build_system_prompt, build_user_message, prompt_version
from lib.behaviour_evaluator import evaluate_run
from lib.browser_actions import maybe_pause, validate_decision
from lib.chat_model import create_chat_model, create_mock_model
from lib.common import (
    RESULTS_DIR,
    assert_compiler_checks,
    load_compiled_personas,
    load_config,
    make_output_dir,
    read_json,
    seed_from,
    stamp,
    write_json,
)
from lib.knowledge import build_notes, build_state_summary, create_knowledge, observe, record_scroll
from lib.mock_env import MockRedditEnv, mock_agent_policy
from lib.page_state import classify_url, describe_page, extract_visible_bids, page_key, render_observation
from lib.persona_compiler import resolve_arm
from lib.tasks import resolve_registered_env_id, resolve_task

WEBARENA_PLACEHOLDERS = {
    'WA_SHOPPING': 'http://localhost:7770',
    'WA_SHOPPING_ADMIN': 'http://localhost:7780/admin',
    'WA_GITLAB': 'http://localhost:8023',
    'WA_WIKIPEDIA': 'http://localhost:8888',
    'WA_MAP': 'http://localhost:3000',
    'WA_HOMEPAGE': 'http://localhost:4399',
}


def _reachable(url: str, timeout: float = 5.0) -> bool:
    try:
        with urllib.request.urlopen(url, timeout=timeout) as resp:
            return 200 <= resp.status < 400
    except (urllib.error.URLError, OSError):
        return False


def find_passing_validation(
    arms: list[dict[str, Any]],
    *,
    model_name: str,
    required_reps: int,
) -> dict[str, Any] | None:
    """Phase A gate: a passing full-rep validation of these exact persona versions on this model."""
    base = RESULTS_DIR / 'persona-validation'
    if not base.exists():
        return None
    for folder in sorted([p for p in base.iterdir() if p.is_dir()], key=lambda p: p.name, reverse=True):
        summary_path = folder / 'summary.json'
        if not summary_path.exists():
            continue
        summary = read_json(summary_path)
        persona_arms = [arm for arm in arms if arm.get('version')]
        versions_match = all(
            (summary.get('personas') or {}).get(arm['id'], {}).get('version') == arm['version']
            for arm in persona_arms
        )
        full_run = int((summary.get('settings') or {}).get('reps') or 0) >= required_reps
        if (
            (summary.get('verdict') or {}).get('pass')
            and (summary.get('settings') or {}).get('model') == model_name
            and versions_match
            and full_run
        ):
            return {'folder': folder.name, 'path': str(summary_path)}
    return None


def _extract_axtree(obs: dict[str, Any], limit: int) -> str:
    if 'axtree_text' in obs:
        return str(obs['axtree_text'])[:limit]
    from browsergym.utils.obs import flatten_axtree_to_str

    return flatten_axtree_to_str(obs['axtree_object'])[:limit]


def _refresh_observation(env: Any, obs: dict[str, Any]) -> dict[str, Any]:
    get_obs = getattr(env.unwrapped, '_get_obs', None)
    if get_obs is None:
        print('Warning: could not refresh observation after attaching recorder.', flush=True)
        return obs
    return get_obs()


def _describe_decision(decision: dict[str, Any]) -> str:
    action = str(decision.get('action') or '')
    parts = [action]
    if decision.get('bid'):
        parts.append(f"[{decision['bid']}]")
    if decision.get('text'):
        parts.append(f"\"{str(decision['text'])[:30]}\"")
    if decision.get('dy'):
        parts.append(f"dy={decision['dy']}")
    if decision.get('url'):
        parts.append(str(decision['url']))
    return ' '.join(parts)


def run_one(
    *,
    job: dict[str, Any],
    index: int,
    total_jobs: int,
    settings: dict[str, Any],
    model: Any,
    out_dir: Path,
    run_stamp: str,
    mock: bool,
    headed: bool,
) -> dict[str, Any]:
    arm = job['arm']
    task = job['task']
    rep = job['rep']
    seed = job['seed']
    run_id = f"{settings['experiment']}-t{task['id']}-{arm['id']}-{run_stamp}-{rep + 1}"
    filename = f"llm-{arm['id']}-t{task['id']}-{run_stamp}-{rep + 1}.json"
    out_file = out_dir / filename

    schema = action_schema(settings['navigationMode'])
    trace: dict[str, Any] = {
        'experiment': settings['experiment'],
        'runId': run_id,
        'runIndex': index,
        'arm': arm['id'],
        'armLabel': arm['label'],
        'rep': rep + 1,
        'persona': {
            'id': arm['id'],
            'version': arm['version'],
            'instruction': arm['instruction'],
            'reminder': arm['reminder'],
        },
        'model': settings['model'],
        'temperature': settings['temperature'],
        'maxSteps': settings['maxSteps'],
        'seed': seed,
        'promptVersion': settings['promptVersion'],
        'navigationMode': settings['navigationMode'],
        'pacing': settings['pacing'],
        'stateSummarySettings': settings['stateSummary'],
        'task': task,
        'goal': '',
        'systemPrompt': '',
        'startedAt': datetime.now(timezone.utc).isoformat(),
        'status': 'running',
        'endReason': None,
        'reward': 0.0,
        'finalAnswer': None,
        'initialPage': None,
        'steps': [],
        'tokens': {'input': 0, 'output': 0, 'total': 0},
        'behaviorlensSessionIds': [],
    }

    env: Any = None
    recorder: BehaviorLensRecorder | None = None
    try:
        if mock:
            env = MockRedditEnv(task=task, reddit_url=settings['redditUrl'])
        else:
            import gymnasium as gym
            import browsergym.webarena_verified  # noqa: F401

            os.environ['WA_REDDIT'] = settings['redditUrl']
            for k, v in WEBARENA_PLACEHOLDERS.items():
                os.environ.setdefault(k, v)
            env_id = resolve_registered_env_id(task, gym.envs.registry.keys())
            trace['task'] = {**task, 'envId': env_id}
            env = gym.make(env_id, headless=not headed)

        obs, _ = env.reset(seed=seed)

        if settings['record'] and not mock:
            recorder = BehaviorLensRecorder(
                run_id=run_id,
                label=f"{arm['label']} · t{task['id']} · run {rep + 1} · {settings['sessionLabelSuffix']}",
                task_id=str(task['id']),
                study_id=settings['experiment'],
                api=settings['recording']['apiUrl'],
                project_key=settings['recording']['projectKey'],
            )
            if recorder.attach(env.unwrapped.context):
                env.unwrapped.page.reload()
                obs = _refresh_observation(env, obs)

        goal = str(obs.get('goal') or task['intent'])
        trace['goal'] = goal
        system_prompt = build_system_prompt(
            task_text=goal,
            max_steps=settings['maxSteps'],
            persona_instruction=arm['instruction'],
            guidance=task.get('guidance', ''),
            navigation_mode=settings['navigationMode'],
        )
        trace['systemPrompt'] = system_prompt

        knowledge = create_knowledge()
        state = classify_url(str(obs.get('url') or ''))
        axtree = _extract_axtree(obs, settings['treeLimit'])
        observe(knowledge, state, 0)
        trace['initialPage'] = state

        consecutive_bad = 0
        last_signature: str | None = None
        last_action_note = ''

        for step_num in range(1, settings['maxSteps'] + 1):
            visible_bids = extract_visible_bids(axtree)
            user_message = build_user_message(
                last_action_note=last_action_note,
                observation=render_observation(state, axtree, navigation_mode=settings['navigationMode']),
                state_summary=build_state_summary(
                    knowledge,
                    steps_used=step_num - 1,
                    max_steps=settings['maxSteps'],
                    include_visited_summary=bool(settings['stateSummary'].get('includeVisitedSummary', True)),
                ),
                notes=build_notes(trace['steps']),
                reminder=arm['reminder'],
            )

            response = model(
                system=system_prompt,
                user=user_message,
                schema=schema,
                schema_name='reddit_action',
                max_tokens=1500,
            )
            trace['tokens']['input'] += response['usage']['input']
            trace['tokens']['output'] += response['usage']['output']
            trace['tokens']['total'] += response['usage']['total']
            decision = response['parsed']
            page_before = state
            key_before = page_key(page_before)

            entry: dict[str, Any] = {
                'step': step_num,
                'urlBefore': page_before['url'],
                'pageBefore': page_before,
                'pageKeyBefore': key_before,
                'userMessage': user_message,
                'raw': response['raw'],
                'decision': decision,
                'usage': response['usage'],
            }

            check = validate_decision(
                decision,
                visible_bids=visible_bids,
                reddit_url=settings['redditUrl'],
                navigation_mode=settings['navigationMode'],
            )
            action_error = ''
            reward = 0.0
            terminated = False
            truncated = False

            if check['valid']:
                maybe_pause(settings['pacing'], mock=mock)
                new_obs, step_reward, terminated, truncated, _info = env.step(check['browserAction'])
                obs = new_obs
                reward = float(step_reward)
                action_error = str(obs.get('last_action_error') or '')
                state = classify_url(str(obs.get('url') or ''))
                axtree = _extract_axtree(obs, settings['treeLimit'])
                if decision.get('action') == 'scroll':
                    record_scroll(knowledge, page_key(state))
                seen = observe(knowledge, state, step_num)
            else:
                seen = {
                    'pageKey': key_before,
                    'revisit': True,
                    'newPage': False,
                    'newPost': False,
                    'postRevisit': False,
                }

            step_valid = bool(check['valid']) and not bool(action_error)
            step_error = check.get('error') or (action_error if action_error else None)

            entry.update({
                'valid': step_valid,
                'error': step_error,
                'actionError': action_error,
                'browserAction': check.get('browserAction'),
                'note': check.get('note'),
                'urlAfter': state['url'],
                'pageAfter': state,
                'pageKeyAfter': seen['pageKey'],
                'pageDescriptionAfter': describe_page(state),
                'pageRevisit': seen['revisit'],
                'newPage': seen['newPage'],
                'newPost': seen['newPost'],
                'postRevisit': seen['postRevisit'],
                'reward': reward,
                'terminated': bool(terminated),
                'truncated': bool(truncated),
            })
            trace['steps'].append(entry)
            trace['reward'] = reward

            if step_valid:
                last_action_note = f"Last action: {_describe_decision(decision)} ({check.get('note')})."
            else:
                last_action_note = f"Last action was not possible: {step_error}"

            if check.get('ends') and step_valid:
                trace['endReason'] = 'finish'
                trace['finalAnswer'] = check.get('answer')
                break
            if terminated or truncated:
                trace['endReason'] = 'environment_stopped'
                break

            signature = f"{_describe_decision(decision)}@{key_before}"
            repeated = (
                step_valid
                and signature == last_signature
                and not seen['newPage']
                and key_before == seen['pageKey']
                and decision.get('action') != 'scroll'
            )
            consecutive_bad = (consecutive_bad + 1) if (not step_valid or repeated) else 0
            last_signature = signature
            if consecutive_bad >= settings['maxConsecutiveInvalid']:
                trace['endReason'] = 'invalid_or_repeated'
                break

        if not trace['endReason']:
            trace['endReason'] = 'budget_exhausted'
        trace['status'] = 'completed'
    except KeyboardInterrupt:
        trace['status'] = 'interrupted'
        trace['endReason'] = 'interrupted'
    except Exception as exc:
        trace['status'] = 'error'
        trace['endReason'] = 'error'
        trace['error'] = traceback.format_exc()
        print(f"  Error in {run_id}: {exc}", flush=True)
    finally:
        if recorder is not None and env is not None:
            recorder.stop(env.unwrapped.page)
            trace['behaviorlensSessionIds'] = recorder.session_ids
        if env is not None:
            try:
                env.close()
            except Exception:
                pass
        trace['finishedAt'] = datetime.now(timezone.utc).isoformat()
        trace['metrics'] = evaluate_run(trace)
        write_json(out_file, trace)

    outcome = f"reward={trace['reward']:.2f} ({trace['endReason']})"
    print(
        f"  [{index + 1}/{total_jobs}] {arm['label']} t{task['id']} run {rep + 1}: "
        f"{outcome} after {len(trace['steps'])} actions",
        flush=True,
    )
    return {
        'file': filename,
        'arm': arm['id'],
        'taskId': task['id'],
        'rep': rep + 1,
        'status': trace['status'],
        'endReason': trace['endReason'],
        'reward': trace['reward'],
        'steps': len(trace['steps']),
        'tokens': trace['tokens']['total'],
        'sessions': trace['behaviorlensSessionIds'],
    }


def main() -> int:
    parser = argparse.ArgumentParser(description='Phase B: run Big Five Openness experiment on WebArena Reddit.')
    parser.add_argument('--experiment', type=str, default='persona-openness-v1')
    parser.add_argument('--runs', type=int, default=None, help='runs per arm per task')
    parser.add_argument('--steps', type=int, default=None, help='max actions per run')
    parser.add_argument('--model', type=str, default=None)
    parser.add_argument('--arms', type=str, default=None, help='comma-separated arm ids')
    parser.add_argument('--task', type=int, default=None, help='single task id from tasks/reddit_tasks.json')
    parser.add_argument('--tasks', type=str, default=None, help='comma-separated task ids')
    parser.add_argument('--env-id', type=str, default=None, help='explicit BrowserGym env id override')
    parser.add_argument('--reddit-url', type=str, default=None)
    parser.add_argument('--api-url', type=str, default=None)
    parser.add_argument('--no-record', action='store_true', help='disable BehaviorLens recording')
    parser.add_argument('--headed', action='store_true', help='show the browser window')
    parser.add_argument('--mock', action='store_true', help='offline dry run with simulated Reddit & mock agent')
    parser.add_argument('--skip-validation-gate', action='store_true', help='bypass Phase A gate (note when reporting)')
    args = parser.parse_args()

    config = load_config()
    experiments = config['experiments']
    if args.experiment not in experiments:
        known = ', '.join(experiments.keys())
        print(f'Unknown experiment "{args.experiment}". Defined in experiment_config.json: {known}', file=sys.stderr)
        return 1
    definition = experiments[args.experiment]

    if args.tasks:
        task_ids = [int(x.strip()) for x in args.tasks.split(',') if x.strip()]
    elif args.task is not None:
        task_ids = [args.task]
    else:
        task_ids = [int(x) for x in definition.get('taskIds', [config.get('defaultTaskId', 66)])]

    tasks = [resolve_task(tid, config, env_id_override=args.env_id if len(task_ids) == 1 else None) for tid in task_ids]
    navigation_mode = definition.get('navigationMode', 'full')
    settings = {
        'experiment': args.experiment,
        'arms': [a.strip() for a in args.arms.split(',') if a.strip()] if args.arms else list(definition['arms']),
        'baselineArm': definition['baselineArm'],
        'runsPerArm': args.runs if args.runs is not None else int(definition['runsPerArm']),
        'model': 'mock' if args.mock else (args.model or definition['model']),
        'temperature': float(definition['temperature']),
        'maxSteps': args.steps if args.steps is not None else int(definition['maxSteps']),
        'maxConsecutiveInvalid': int(definition['maxConsecutiveInvalid']),
        'treeLimit': int(definition.get('treeLimit', 25000)),
        'stateSummary': dict(definition.get('stateSummary', {'includeVisitedSummary': True})),
        'redditUrl': (args.reddit_url or config['redditUrl']).rstrip('/'),
        'record': (not args.no_record) and (not args.mock),
        'recording': {
            **config['recording'],
            'apiUrl': (args.api_url or config['recording']['apiUrl']).rstrip('/'),
        },
        'navigationMode': navigation_mode,
        'pacing': definition.get('pacing', 'direct'),
        'seedKey': definition.get('seedKey') or args.experiment,
        'promptVersion': prompt_version(navigation_mode),
        'sessionLabelSuffix': definition.get('sessionLabelSuffix') or f"WebArena Reddit · {args.experiment}",
        'taskIds': task_ids,
    }

    compiled = load_compiled_personas(config)
    assert_compiler_checks(compiled)
    arms = [resolve_arm(compiled, arm_id) for arm_id in settings['arms']]

    validation = None
    if not args.mock and not args.skip_validation_gate:
        validation = find_passing_validation(
            arms,
            model_name=settings['model'],
            required_reps=int(config['validation']['reps']),
        )
        if not validation:
            print(
                f"No passing Phase A validation ({config['validation']['reps']}+ reps) "
                f"for these persona versions on {settings['model']}.",
                file=sys.stderr,
            )
            print(f"Run first:  python validate_personas.py --model {settings['model']}", file=sys.stderr)
            print('(or pass --skip-validation-gate to run anyway, and say so when reporting).', file=sys.stderr)
            return 1

    if not args.mock:
        if not _reachable(settings['redditUrl']):
            print(
                f"WebArena-Verified Reddit is not reachable at {settings['redditUrl']}.\n"
                'Start it with:\n'
                '  docker run -d --name webarena-verified-reddit -p 9999:80 -p 9998:8877 am1n3e/webarena-verified-reddit:latest',
                file=sys.stderr,
            )
            return 1
        if settings['record'] and not _reachable(f"{settings['recording']['apiUrl']}/health"):
            print(
                f"BehaviorLens API is not reachable at {settings['recording']['apiUrl']}. "
                'Start the stack (`docker compose up --build`) or pass --no-record.',
                file=sys.stderr,
            )
            return 1

    model = (
        create_mock_model(mock_agent_policy)
        if args.mock
        else create_chat_model(model=settings['model'], temperature=settings['temperature'])
    )

    run_stamp = stamp()
    out_dir = make_output_dir('llm-runs', f"{run_stamp}-llm-{settings['experiment']}")

    # Interleave arms per (task, rep) so temporal/environment variance is balanced.
    jobs = []
    for task in tasks:
        for rep in range(settings['runsPerArm']):
            seed = seed_from(f"{settings['seedKey']}:t{task['id']}:rep:{rep}") % 1_000_000
            for arm in arms:
                jobs.append({'arm': arm, 'task': task, 'rep': rep, 'seed': seed})

    print(
        f"Phase B: {settings['experiment']}, {len(jobs)} runs "
        f"({len(arms)} arms x {len(tasks)} task(s) x {settings['runsPerArm']} reps), "
        f"model {settings['model']}, max {settings['maxSteps']} actions"
    )
    task_list = ', '.join(f"#{t['id']}" for t in tasks)
    print(f'Tasks: {task_list}')
    print(
        f"Browsing: {settings['navigationMode']} navigation, {settings['pacing']} pacing; "
        f"prompt version {settings['promptVersion']}"
    )
    print(f"Recording into BehaviorLens: {settings['recording']['apiUrl'] if settings['record'] else 'off'}")
    print(f'Output: {out_dir}')

    # BrowserGym sync Playwright runs sequentially to keep each browser loop clean.
    runs = [
        run_one(
            job=job,
            index=idx,
            total_jobs=len(jobs),
            settings=settings,
            model=model,
            out_dir=out_dir,
            run_stamp=run_stamp,
            mock=args.mock,
            headed=args.headed,
        )
        for idx, job in enumerate(jobs)
    ]

    write_json(
        out_dir / 'summary.json',
        {
            'phase': 'B',
            'createdAt': datetime.now(timezone.utc).isoformat(),
            'settings': settings,
            'experimentDefinition': definition,
            'tasks': tasks,
            'personas': {arm['id']: arm for arm in arms},
            'compilerChecks': compiled['checks'],
            'validation': (
                {'folder': validation['folder']}
                if validation
                else ('skipped (mock run)' if args.mock else 'skipped (--skip-validation-gate)')
            ),
            'runs': runs,
        },
    )

    errors = sum(1 for r in runs if r['status'] == 'error')
    print(f'\nDone: {len(runs)} runs, {errors} errors. Next: python analyze.py "{out_dir}"')
    return 0


if __name__ == '__main__':
    sys.exit(main())
