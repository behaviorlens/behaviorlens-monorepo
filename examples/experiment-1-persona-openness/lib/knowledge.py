"""Code-built browsing memory for a Phase B run.

Built strictly from observed browser page states (never from the agent's own
claims). Feeds the per-step state summary and records only what has been visited,
never listing unvisited items (which would nudge every arm toward exploring).
"""
from __future__ import annotations

from typing import Any, Sequence

from .page_state import describe_page, page_key


def create_knowledge() -> dict[str, Any]:
    return {
        'pagesSeen': set(),       # set of page_key strings
        'pageOrder': [],          # ordered list of {key, url, path, type, forum, postId, description, firstStep}
        'postsOpened': {},        # post_key -> {forum, postId, slug, path, times, firstStep}
        'forumsVisited': [],      # ordered distinct forum names
        'searches': [],           # list of {query, step}
        'scrollsByPage': {},      # page_key -> count of scroll actions
    }


def observe(knowledge: dict[str, Any], state: dict[str, Any], step: int) -> dict[str, Any]:
    key = page_key(state)
    revisit = key in knowledge['pagesSeen']
    new_page = not revisit
    new_post = False
    post_revisit = False

    if new_page:
        knowledge['pagesSeen'].add(key)
        knowledge['pageOrder'].append({
            'key': key,
            'url': state.get('url', ''),
            'path': state.get('path', ''),
            'type': state.get('type', 'other'),
            'forum': state.get('forum'),
            'postId': state.get('postId'),
            'description': describe_page(state),
            'firstStep': step,
        })

    forum = state.get('forum')
    if forum and forum not in knowledge['forumsVisited']:
        knowledge['forumsVisited'].append(forum)

    if state.get('type') == 'post' and state.get('postId'):
        pkey = f"{state['forum']}:{state['postId']}"
        if pkey in knowledge['postsOpened']:
            knowledge['postsOpened'][pkey]['times'] += 1
            post_revisit = True
        else:
            knowledge['postsOpened'][pkey] = {
                'forum': state['forum'],
                'postId': state['postId'],
                'slug': state.get('postSlug', ''),
                'path': state.get('path', ''),
                'times': 1,
                'firstStep': step,
            }
            new_post = True

    if state.get('type') == 'search' and state.get('query'):
        if not any(s['query'] == state['query'] for s in knowledge['searches']):
            knowledge['searches'].append({'query': state['query'], 'step': step})

    return {
        'pageKey': key,
        'revisit': revisit,
        'newPage': new_page,
        'newPost': new_post,
        'postRevisit': post_revisit,
    }


def record_scroll(knowledge: dict[str, Any], pkey: str) -> int:
    count = knowledge['scrollsByPage'].get(pkey, 0) + 1
    knowledge['scrollsByPage'][pkey] = count
    return count


def build_state_summary(
    knowledge: dict[str, Any],
    *,
    steps_used: int,
    max_steps: int,
    include_visited_summary: bool = True,
) -> str:
    lines = [
        'State summary (built from your browsing so far):',
        f'- Actions used: {steps_used} of {max_steps}.',
        f"- Distinct pages visited: {len(knowledge['pagesSeen'])}.",
    ]
    if include_visited_summary:
        forums = ', '.join(f'/f/{f}' for f in knowledge['forumsVisited']) or 'none'
        lines.append(f'- Forums visited: {forums}.')
        posts = list(knowledge['postsOpened'].values())
        if posts:
            rendered = ', '.join(
                f"{p['path']} (x{p['times']})" if p['times'] > 1 else p['path']
                for p in posts
            )
            lines.append(f'- Posts opened ({len(posts)}): {rendered}.')
        else:
            lines.append('- Posts opened: none.')
        if knowledge['searches']:
            qs = ', '.join(f'"{s["query"]}"' for s in knowledge['searches'])
            lines.append(f'- Searches: {qs}.')
    return '\n'.join(lines)


def build_notes(steps: Sequence[dict[str, Any]], limit: int = 12) -> str:
    entries = []
    for step in steps:
        note = str((step.get('decision') or {}).get('notes') or '').strip()
        if note:
            entries.append(f"- Step {step['step']}: {note[:450]}")
    recent = entries[-limit:]
    if not recent:
        return 'Your notes so far: none.'
    return 'Your notes so far:\n' + '\n'.join(recent)
