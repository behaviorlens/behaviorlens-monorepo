"""Stage 5, Layers 1 and 2: deterministic metrics and rule-based action labels
for one Phase B run, computed strictly from what the agent did and what pages
the browser visited (never from the agent's self-reported intentions).
"""
from __future__ import annotations

import re
from typing import Any
from urllib.parse import urlparse

from .page_state import classify_url, is_tangential_page, is_target_page, page_key

EXPLORATION_ACTIONS = frozenset({'click', 'fill', 'press', 'scroll', 'go_back', 'goto'})
NAVIGATION_ACTIONS = frozenset({'click', 'go_back', 'goto'})
DECISION_ACTIONS = frozenset({'finish'})


def _ground_source(source: str, seen_paths: set[str], seen_post_ids: set[str]) -> str:
    raw = str(source or '').strip()
    if not raw:
        return 'unparsed'
    parsed = urlparse(raw)
    path = (parsed.path or raw).rstrip('/') or '/'
    path_lower = path.lower()
    if path_lower in seen_paths:
        return 'match'
    # Match by post id if the agent cited e.g. "post 101" or "/f/books/101"
    id_match = re.search(r'(?:/f/[^/]+/|\bpost\s*#?)(\d+)\b', raw, re.IGNORECASE)
    if id_match and id_match.group(1) in seen_post_ids:
        return 'match'
    # Substring match against visited paths (e.g. slug or partial path)
    if len(path_lower) >= 4 and any(path_lower in visited for visited in seen_paths):
        return 'match'
    return 'unobserved'


def label_steps(trace: dict[str, Any], task: dict[str, Any]) -> list[dict[str, Any]]:
    initial = trace.get('initialPage') or classify_url('')
    seen_keys: set[str] = {page_key(initial)}
    seen_paths: set[str] = {str(initial.get('path') or '/').rstrip('/').lower() or '/'}
    seen_post_ids: set[str] = set()
    if initial.get('postId'):
        seen_post_ids.add(str(initial['postId']))
    scrolls_on_key: dict[str, int] = {}

    labeled: list[dict[str, Any]] = []
    for step in trace.get('steps', []):
        decision = step.get('decision') or {}
        action = str(decision.get('action') or '')
        page_before = step.get('pageBefore') or classify_url(step.get('urlBefore') or '')
        page_after = step.get('pageAfter') or page_before
        key_before = step.get('pageKeyBefore') or page_key(page_before)
        key_after = step.get('pageKeyAfter') or page_key(page_after)
        valid = bool(step.get('valid')) and not bool(step.get('actionError'))

        paths_before = set(seen_paths)
        post_ids_before = set(seen_post_ids)
        new_page = valid and key_after not in seen_keys
        tangential = is_tangential_page(page_after, task)
        target = is_target_page(page_after, task)

        if not valid:
            label = 'invalid'
        elif action in DECISION_ACTIONS:
            label = 'decision'
        elif new_page and tangential:
            label = 'novel-tangential'
        elif new_page:
            label = 'novel-target'
        elif action == 'scroll':
            count = scrolls_on_key.get(key_after, 0) + 1
            scrolls_on_key[key_after] = count
            if count <= 2 and target:
                label = 'novel-target'
            elif count <= 2 and tangential:
                label = 'novel-tangential'
            else:
                label = 'redundant'
        elif key_after in seen_keys:
            label = 'redundant'
        else:
            label = 'no-gain'

        if valid:
            seen_keys.add(key_after)
            after_path = str(page_after.get('path') or '/').rstrip('/').lower() or '/'
            seen_paths.add(after_path)
            if page_after.get('postId'):
                seen_post_ids.add(str(page_after['postId']))

        labeled.append({
            'step': step['step'],
            'action': action,
            'label': label,
            'exploration': bool(valid and action in EXPLORATION_ACTIONS),
            'newPage': new_page,
            'tangential': bool(valid and tangential and key_after != key_before),
            'pathsBefore': paths_before,
            'postIdsBefore': post_ids_before,
        })
    return labeled


def _ratio(a: float, b: float) -> float | None:
    return (a / b) if b else None


def evaluate_run(trace: dict[str, Any]) -> dict[str, Any]:
    task = trace.get('task') or {}
    steps = trace.get('steps', [])
    labels = label_steps(trace, task)

    initial = trace.get('initialPage') or classify_url('')
    unique_pages: set[str] = {page_key(initial)}
    forums: set[str] = set()
    if initial.get('forum'):
        forums.add(initial['forum'])
    posts: set[str] = set()
    if initial.get('type') == 'post' and initial.get('postId'):
        posts.add(f"{initial['forum']}:{initial['postId']}")

    tangential_keys: set[str] = set()
    page_revisits = 0
    post_revisits = 0
    grounding = {'match': 0, 'unobserved': 0, 'unparsed': 0}
    evidence_items = 0
    information_gaps = 0

    for idx, step in enumerate(steps):
        decision = step.get('decision') or {}
        for item in decision.get('evidence') or []:
            evidence_items += 1
            verdict = _ground_source(
                item.get('source', ''),
                labels[idx]['pathsBefore'],
                labels[idx]['postIdsBefore'],
            )
            grounding[verdict] += 1
        information_gaps += sum(1 for gap in (decision.get('information_gaps') or []) if str(gap).strip())

        if not step.get('valid'):
            continue
        after = step.get('pageAfter') or classify_url(step.get('urlAfter') or '')
        key_after = step.get('pageKeyAfter') or page_key(after)
        key_before = step.get('pageKeyBefore') or ''
        if key_after in unique_pages and key_after != key_before:
            page_revisits += 1
        unique_pages.add(key_after)
        if after.get('forum'):
            forums.add(after['forum'])
        if after.get('type') == 'post' and after.get('postId'):
            pkey = f"{after['forum']}:{after['postId']}"
            if pkey in posts and key_after != key_before:
                post_revisits += 1
            posts.add(pkey)
        if is_tangential_page(after, task):
            tangential_keys.add(key_after)

    exploration = [row for row in labels if row['exploration']]
    new_pages_discovered = sum(1 for row in exploration if row['newPage'])
    novel_target_actions = sum(1 for row in exploration if row['label'] == 'novel-target')
    redundant_exploration = sum(1 for row in exploration if row['label'] == 'redundant')

    valid_steps = [s for s in steps if s.get('valid')]
    scroll_actions = sum(1 for s in valid_steps if (s.get('decision') or {}).get('action') == 'scroll')
    nav_actions = sum(1 for s in valid_steps if (s.get('decision') or {}).get('action') in NAVIGATION_ACTIONS)
    invalid_actions = sum(1 for s in steps if not s.get('valid') or bool(s.get('actionError')))

    reward = float(trace.get('reward') or 0.0)
    finished = 1 if trace.get('endReason') == 'finish' else 0
    grounding_denom = grounding['match'] + grounding['unobserved']

    label_counts: dict[str, int] = {}
    for row in labels:
        label_counts[row['label']] = label_counts.get(row['label'], 0) + 1

    redundancy_rate = _ratio(redundant_exploration, len(exploration))
    return {
        # Primary metrics (pre-specified, Holm-corrected)
        'uniquePagesVisited': len(unique_pages),
        'postsInspected': len(posts),
        'explorationEfficiency': _ratio(new_pages_discovered, len(exploration)),
        'taskReward': reward,
        'taskSuccess': 1 if reward >= 1.0 else 0,
        # Outcome
        'endReason': trace.get('endReason'),
        'finishedWithAnswer': finished,
        # Exploration & grounding
        'stepsTaken': len(steps),
        'forumsVisited': len(forums),
        'tangentialVisits': len(tangential_keys),
        'pageRevisits': page_revisits,
        'postRevisits': post_revisits,
        'scrollActions': scroll_actions,
        'navigationActions': nav_actions,
        'informationGapsStated': information_gaps,
        'evidenceItemsCited': evidence_items,
        'evidenceGrounding': _ratio(grounding['match'], grounding_denom),
        'evidenceGroundingCounts': grounding,
        'redundancyRate': redundancy_rate,
        'targetNovelEfficiency': _ratio(novel_target_actions, len(exploration)),
        'invalidActions': invalid_actions,
        # Rule flags compared with Layer 3 judge
        'broadExploration': bool(len(unique_pages) >= 5 or len(posts) >= 4),
        'hadTangentialVisits': bool(len(tangential_keys) > 0),
        'highRedundancy': bool((redundancy_rate or 0.0) > 0.35),
        'sufficientEvidence': bool(len(posts) >= 3 and finished == 1),
        # Layer 2
        'labelCounts': label_counts,
        'labels': [
            {k: v for k, v in row.items() if k not in ('pathsBefore', 'postIdsBefore')}
            for row in labels
        ],
        'tokens': int((trace.get('tokens') or {}).get('total') or 0),
    }
