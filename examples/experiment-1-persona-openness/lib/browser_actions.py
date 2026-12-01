"""Validates an LLM decision and translates it into a BrowserGym action string.

Unlike the prototype script (which aborted on the first invalid action), invalid
actions return {valid: False, error: ...} so the runner can feed the message
back to the agent on the next step (stopping only after maxConsecutiveInvalid
consecutive failures).
"""
from __future__ import annotations

import json
import time
from typing import Any
from urllib.parse import urlparse

from .agent_prompt import ALLOWED_KEYS

NAVIGATION_MODES = ('full', 'realistic')


def _invalid(error: str) -> dict[str, Any]:
    return {'valid': False, 'error': error}


def validate_decision(
    decision: dict[str, Any],
    *,
    visible_bids: set[str],
    reddit_url: str = 'http://localhost:9999',
    navigation_mode: str = 'full',
) -> dict[str, Any]:
    """Validates a parsed JSON decision and returns the BrowserGym action string."""
    kind = str(decision.get('action') or '').strip()

    if kind in ('click', 'fill', 'press'):
        bid = str(decision.get('bid') or '').strip()
        if not bid:
            return _invalid(f'{kind} needs a visible "bid" from the current accessibility tree.')
        if bid not in visible_bids:
            return _invalid(
                f'Element bid "{bid}" is not visible on the current page. '
                'Choose a [bid] shown in the current accessibility tree, or scroll/navigate first.'
            )
        if kind == 'click':
            return {'valid': True, 'browserAction': f'click({bid!r})', 'note': f'clicked [{bid}]'}
        if kind == 'fill':
            text = str(decision.get('text') or '')
            if len(text) > 300:
                return _invalid('Input text is too long (300 characters at most).')
            return {
                'valid': True,
                'browserAction': f'fill({bid!r}, {text!r})',
                'note': f'filled [{bid}] with "{text[:40]}"',
            }
        key = str(decision.get('text') or '').strip()
        if key not in ALLOWED_KEYS:
            return _invalid(f'Key "{key}" is not allowed. Use one of: {", ".join(ALLOWED_KEYS)}.')
        return {
            'valid': True,
            'browserAction': f'press({bid!r}, {key!r})',
            'note': f'pressed {key} on [{bid}]',
        }

    if kind == 'scroll':
        try:
            dy = int(decision.get('dy', 0))
        except (TypeError, ValueError):
            return _invalid('scroll needs an integer "dy" between -1200 and 1200.')
        if dy == 0:
            return _invalid('scroll needs a non-zero "dy" (e.g. 600 to scroll down, -600 to scroll up).')
        if abs(dy) > 1200:
            return _invalid('Scroll distance is too large (must be between -1200 and 1200).')
        direction = 'down' if dy > 0 else 'up'
        return {
            'valid': True,
            'browserAction': f'scroll(0, {dy})',
            'note': f'scrolled {direction} by {abs(dy)}px',
        }

    if kind == 'go_back':
        return {'valid': True, 'browserAction': 'go_back()', 'note': 'went back to the previous page'}

    if kind == 'goto':
        if navigation_mode == 'realistic':
            return _invalid(
                'Direct URL jumping (goto) is disabled in realistic browsing mode. '
                'Use click on a visible link, scroll, or go_back instead.'
            )
        url = str(decision.get('url') or '').strip()
        if not url:
            return _invalid('goto needs a non-empty "url" on the local Reddit site.')
        target = urlparse(url)
        allowed = urlparse(reddit_url)
        if (target.scheme, target.hostname, target.port) != (allowed.scheme, allowed.hostname, allowed.port):
            return _invalid(f'Only URLs on {reddit_url} are allowed.')
        return {'valid': True, 'browserAction': f'goto({url!r})', 'note': f'opened {target.path or "/"}'}

    if kind == 'finish':
        answer = str(decision.get('answer') or '').strip()
        if not answer:
            return _invalid(
                'finish needs a non-empty JSON string in "answer" matching the official FINAL format.'
            )
        try:
            parsed = json.loads(answer)
        except json.JSONDecodeError as exc:
            return _invalid(f'finish "answer" must be valid JSON ({exc.msg}).')
        if not isinstance(parsed, dict):
            return _invalid('finish "answer" must be a JSON object (e.g. {"task_type": ..., "results": [...]}).')
        return {
            'valid': True,
            'browserAction': f'send_msg_to_user({answer!r})',
            'note': 'submitted final answer',
            'answer': answer,
            'ends': True,
        }

    return _invalid(f'Unknown action "{kind}".')


def maybe_pause(pacing: str, *, mock: bool = False) -> None:
    """Short human-like delay in v2 realistic browsing mode (skipped in mock)."""
    if mock or pacing != 'human':
        return
    time.sleep(0.45)
