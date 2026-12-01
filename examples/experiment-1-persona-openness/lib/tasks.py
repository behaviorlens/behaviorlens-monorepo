"""WebArena-Verified Reddit task loader and BrowserGym environment resolver.

Reads tasks/reddit_tasks.json (106 Reddit benchmark tasks) and enriches tasks
with overrides from experiment_config.json (envId, targetForum, guidance).
"""
from __future__ import annotations

import re
from typing import Any

from .common import EXPERIMENT_ROOT, read_json

TASKS_FILE = EXPERIMENT_ROOT / 'tasks' / 'reddit_tasks.json'

_FORUM_PATTERNS = [
    re.compile(r'\/f\/([A-Za-z0-9_]+)'),
    re.compile(r'in the ["\']?([A-Za-z0-9 _-]+?)["\']? forum', re.IGNORECASE),
    re.compile(r'in ([A-Za-z0-9 _-]+?) forum', re.IGNORECASE),
    re.compile(r'forum ["\']?([A-Za-z0-9 _-]+?)["\']?(?:[.,]|$)', re.IGNORECASE),
]


def load_reddit_tasks() -> list[dict[str, Any]]:
    return read_json(TASKS_FILE)


def infer_target_forum(task: dict[str, Any]) -> str | None:
    for url in task.get('start_urls') or []:
        match = re.search(r'/f/([A-Za-z0-9_]+)', url)
        if match:
            return match.group(1).lower()
    intent = str(task.get('intent') or '')
    for pattern in _FORUM_PATTERNS:
        match = pattern.search(intent)
        if match:
            candidate = re.sub(r'\s+', '', match.group(1).strip().lower())
            if candidate and candidate not in {'a', 'the', 'this', 'that', 'relevant', 'mostappropriate'}:
                return candidate
    return None


def resolve_task(
    task_id: int,
    config: dict[str, Any],
    *,
    env_id_override: str | None = None,
) -> dict[str, Any]:
    tasks = load_reddit_tasks()
    raw = next((t for t in tasks if int(t['task_id']) == int(task_id)), None)
    if raw is None:
        raise ValueError(f'Task {task_id} not found in {TASKS_FILE.name}.')

    override = (config.get('taskOverrides') or {}).get(str(task_id), {})
    template_id = int(raw['intent_template_id'])
    env_id = env_id_override or override.get('envId') or f'browsergym/webarena_verified.{template_id}.{task_id}.2'
    target_forum = override.get('targetForum') or infer_target_forum(raw)
    target_prefixes = override.get('targetPathPrefixes')
    if target_prefixes is None:
        target_prefixes = [f'/f/{target_forum}'] if target_forum else []

    return {
        'id': int(task_id),
        'intentTemplateId': template_id,
        'envId': env_id,
        'intent': raw['intent'],
        'startUrls': raw.get('start_urls') or [],
        'targetForum': target_forum,
        'targetPathPrefixes': list(target_prefixes),
        'guidance': override.get('guidance') or '',
    }


def resolve_registered_env_id(task: dict[str, Any], registry_keys: Any) -> str:
    """Finds the exact BrowserGym env id for a task in gym.envs.registry."""
    preferred = task['envId']
    keys = set(registry_keys)
    if preferred in keys:
        return preferred
    pattern = re.compile(rf'^browsergym/webarena_verified\.[^.]+\.{task["id"]}\.\d+$')
    matches = sorted(k for k in keys if pattern.match(k))
    if matches:
        return matches[0]
    return preferred
