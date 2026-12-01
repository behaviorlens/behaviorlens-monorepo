"""Parses WebArena Reddit URLs and accessibility trees into structured page
states, normalized page keys, target-relevance flags, and visible element BIDs.
"""
from __future__ import annotations

import re
from typing import Any
from urllib.parse import parse_qs, urlparse

_BID_RE = re.compile(r'\[([A-Za-z0-9_-]+)\]')
_POST_PATH_RE = re.compile(r'^/f/([^/]+)/(\d+)(?:/([^/]+))?/?$')
_FORUM_PATH_RE = re.compile(r'^/f/([^/]+)(?:/(hot|new|active|top|most_commented))?/?$')
_USER_PATH_RE = re.compile(r'^/u/([^/]+)(?:/.*)?$')


def extract_visible_bids(axtree_text: str) -> set[str]:
    return set(_BID_RE.findall(axtree_text or ''))


def classify_url(url: str) -> dict[str, Any]:
    parsed = urlparse(str(url or ''))
    raw_path = parsed.path or '/'
    path = raw_path.rstrip('/') or '/'
    query = parse_qs(parsed.query)
    page_num = query.get('page', [''])[0]
    search_q = query.get('q', [''])[0]

    post_match = _POST_PATH_RE.match(path)
    if post_match:
        forum = post_match.group(1).lower()
        post_id = post_match.group(2)
        slug = post_match.group(3) or ''
        return {
            'url': url,
            'path': path,
            'type': 'post',
            'forum': forum,
            'postId': post_id,
            'postSlug': slug,
            'sort': '',
            'query': search_q,
            'pageNum': page_num,
        }

    forum_match = _FORUM_PATH_RE.match(path)
    if forum_match:
        forum = forum_match.group(1).lower()
        sort = (forum_match.group(2) or 'hot').lower()
        return {
            'url': url,
            'path': path,
            'type': 'forum_listing',
            'forum': forum,
            'postId': None,
            'postSlug': '',
            'sort': sort,
            'query': search_q,
            'pageNum': page_num,
        }

    if path in ('/', '/hot', '/new', '/active', '/top', '/all', '/featured'):
        return {
            'url': url,
            'path': path,
            'type': 'home',
            'forum': None,
            'postId': None,
            'postSlug': '',
            'sort': path.lstrip('/') or 'hot',
            'query': search_q,
            'pageNum': page_num,
        }

    if path.startswith('/forums'):
        return {
            'url': url,
            'path': path,
            'type': 'forums_directory',
            'forum': None,
            'postId': None,
            'postSlug': '',
            'sort': '',
            'query': search_q,
            'pageNum': page_num,
        }

    if path.startswith('/search'):
        return {
            'url': url,
            'path': path,
            'type': 'search',
            'forum': None,
            'postId': None,
            'postSlug': '',
            'sort': '',
            'query': search_q,
            'pageNum': page_num,
        }

    user_match = _USER_PATH_RE.match(path)
    if user_match:
        return {
            'url': url,
            'path': path,
            'type': 'user_profile',
            'forum': None,
            'postId': None,
            'postSlug': '',
            'sort': '',
            'query': search_q,
            'pageNum': page_num,
            'username': user_match.group(1),
        }

    return {
        'url': url,
        'path': path,
        'type': 'other',
        'forum': None,
        'postId': None,
        'postSlug': '',
        'sort': '',
        'query': search_q,
        'pageNum': page_num,
    }


def page_key(state: dict[str, Any]) -> str:
    ptype = state.get('type', 'other')
    if ptype == 'post':
        return f"post:{state['forum']}:{state['postId']}"
    if ptype == 'forum_listing':
        suffix = f":p{state['pageNum']}" if state.get('pageNum') else ''
        return f"forum:{state['forum']}:{state.get('sort') or 'hot'}{suffix}"
    if ptype == 'search':
        return f"search:{(state.get('query') or '').lower()}"
    if ptype == 'home':
        return f"home:{state.get('sort') or 'hot'}"
    if ptype == 'forums_directory':
        return 'forums_directory'
    if ptype == 'user_profile':
        return f"user:{state.get('username') or state.get('path')}"
    return f"other:{state.get('path') or '/'}"


def is_target_page(state: dict[str, Any], task: dict[str, Any]) -> bool:
    """Whether a page belongs to the task's target forum or expected navigation hubs."""
    target_forum = (task.get('targetForum') or '').lower()
    if not target_forum:
        return True
    ptype = state.get('type')
    if ptype in ('home', 'forums_directory', 'search'):
        return True
    if state.get('forum') and state['forum'].lower() == target_forum:
        return True
    path = str(state.get('path') or '').lower()
    return any(path.startswith(prefix.lower()) for prefix in (task.get('targetPathPrefixes') or []))


def is_tangential_page(state: dict[str, Any], task: dict[str, Any]) -> bool:
    """Whether a page is outside the task's target forum (e.g. another forum or user profile)."""
    target_forum = (task.get('targetForum') or '').lower()
    if not target_forum:
        return False
    ptype = state.get('type')
    if ptype in ('home', 'forums_directory', 'search'):
        return False
    return not is_target_page(state, task)


def describe_page(state: dict[str, Any]) -> str:
    ptype = state.get('type', 'other')
    if ptype == 'post':
        slug = f" ({state['postSlug']})" if state.get('postSlug') else ''
        return f"post {state['postId']} in /f/{state['forum']}{slug}"
    if ptype == 'forum_listing':
        sort = state.get('sort') or 'hot'
        page_suffix = f" page {state['pageNum']}" if state.get('pageNum') else ''
        return f"/f/{state['forum']} listing ({sort}{page_suffix})"
    if ptype == 'forums_directory':
        return 'forums directory (/forums)'
    if ptype == 'search':
        return f"search results for \"{state.get('query', '')}\""
    if ptype == 'user_profile':
        return f"user profile ({state.get('path')})"
    if ptype == 'home':
        return f"home page ({state.get('path')})"
    return f"page {state.get('path')}"


def render_observation(
    state: dict[str, Any],
    axtree_text: str,
    *,
    navigation_mode: str = 'full',
) -> str:
    lines = [
        f"Current page: {describe_page(state)}",
        f"Current URL: {state.get('url', '')}",
    ]
    if navigation_mode == 'realistic':
        lines.append('Navigation: click visible [bid] links, scroll, or use go_back (direct URL goto is disabled).')
    lines.append('')
    lines.append('Current accessibility tree:')
    lines.append(axtree_text)
    return '\n'.join(lines)
