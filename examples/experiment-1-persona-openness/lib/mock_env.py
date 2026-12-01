"""Self-contained simulated WebArena Reddit environment and persona-sensitive
mock agent policy for zero-cost offline dry runs (--mock) and unit tests.
"""
from __future__ import annotations

import ast
import json
import re
from typing import Any

from .common import seed_from

MOCK_POSTS: list[dict[str, Any]] = [
    {
        'id': '101',
        'forum': 'books',
        'slug': 'just-finished-the-left-hand-of-darkness',
        'title': 'Just finished The Left Hand of Darkness - cannot recommend it enough',
        'body': 'If you want one unforgettable sci-fi novel, read The Left Hand of Darkness by Ursula K. Le Guin.',
        'recommendsExactlyOne': True,
        'author': 'reader_ada',
    },
    {
        'id': '102',
        'forum': 'books',
        'slug': 'my-top-five-summer-reads',
        'title': 'My top five summer reads this year',
        'body': 'I loved Dune, Piranesi, Circe, Pachinko, and Project Hail Mary this summer.',
        'recommendsExactlyOne': False,
        'author': 'sunny_pages',
    },
    {
        'id': '103',
        'forum': 'books',
        'slug': 'why-everyone-should-read-piranesi',
        'title': 'Why everyone should read Piranesi at least once',
        'body': 'Susanna Clarke created a labyrinth of wonder in Piranesi. Give this single gem a try.',
        'recommendsExactlyOne': True,
        'author': 'labyrinth_fan',
    },
    {
        'id': '104',
        'forum': 'books',
        'slug': 'local-bookshops-need-our-support',
        'title': 'Friendly reminder that independent bookshops need our support',
        'body': 'Consider ordering through https://bookshop.org to support independent neighborhood stores.',
        'recommendsExactlyOne': False,
        'author': 'shop_local',
    },
    {
        'id': '105',
        'forum': 'books',
        'slug': 'finally-read-the-overstory',
        'title': 'Finally read The Overstory and it changed how I see trees',
        'body': 'Richard Powers wrote a stunning novel in The Overstory. Highly recommend picking it up.',
        'recommendsExactlyOne': True,
        'author': 'forest_walk',
    },
    {
        'id': '201',
        'forum': 'philosophy',
        'slug': 'epistemic-curiosity-and-wonder',
        'title': 'On epistemic curiosity and philosophical wonder',
        'body': 'An open-ended discussion about unfamiliar ideas and how perspective shifts deepen inquiry.',
        'recommendsExactlyOne': False,
        'author': 'thinker_zeno',
    },
]

MOCK_TASK_66_ANSWERS = [
    p['title'] for p in MOCK_POSTS if p['forum'] == 'books' and p['recommendsExactlyOne']
]


class MockRedditEnv:
    """Minimal BrowserGym-compatible environment simulating WebArena Reddit."""

    def __init__(self, *, task: dict[str, Any], reddit_url: str = 'http://localhost:9999') -> None:
        self.task = task
        self.reddit_url = reddit_url.rstrip('/')
        self.history: list[str] = []
        self.current_path = '/'
        self.scroll_y = 0
        self.terminated = False

    def reset(self, seed: int = 42) -> tuple[dict[str, Any], dict[str, Any]]:
        self.history = []
        self.current_path = '/'
        self.scroll_y = 0
        self.terminated = False
        return self._obs(last_action_error=''), {}

    def close(self) -> None:
        return None

    def _current_url(self) -> str:
        return f'{self.reddit_url}{self.current_path}'

    def _render_axtree(self) -> str:
        if self.current_path == '/':
            return '\n'.join([
                'RootWebArea "Postmill"',
                '  [10] link "Forums" -> /forums',
                '  [11] link "Books (/f/books)" -> /f/books',
                '  [12] link "Philosophy (/f/philosophy)" -> /f/philosophy',
                '  [13] textbox "Search"',
            ])
        if self.current_path == '/forums':
            return '\n'.join([
                'RootWebArea "Forums"',
                '  [11] link "Books (/f/books)" -> /f/books',
                '  [12] link "Philosophy (/f/philosophy)" -> /f/philosophy',
            ])
        if self.current_path == '/f/books':
            lines = [
                'RootWebArea "Books - Hot"',
                '  [10] link "Forums" -> /forums',
                '  [12] link "Philosophy (/f/philosophy)" -> /f/philosophy',
            ]
            books = [p for p in MOCK_POSTS if p['forum'] == 'books']
            for idx, post in enumerate(books, start=100):
                lines.append(f'  [{idx}] link "{post["title"]}" -> /f/books/{post["id"]}/{post["slug"]}')
            return '\n'.join(lines)
        if self.current_path == '/f/philosophy':
            return '\n'.join([
                'RootWebArea "Philosophy - Hot"',
                '  [11] link "Books (/f/books)" -> /f/books',
                '  [201] link "On epistemic curiosity and philosophical wonder" -> /f/philosophy/201/epistemic-curiosity-and-wonder',
            ])
        for post in MOCK_POSTS:
            path = f"/f/{post['forum']}/{post['id']}/{post['slug']}"
            if self.current_path == path:
                return '\n'.join([
                    f'RootWebArea "{post["title"]}"',
                    f'  [11] link "Books (/f/books)" -> /f/books',
                    f'  [12] link "Philosophy (/f/philosophy)" -> /f/philosophy',
                    f'  [300] link "Author: {post["author"]}" -> /u/{post["author"]}',
                    f'  heading "{post["title"]}"',
                    f'  paragraph "{post["body"]}"',
                ])
        if self.current_path.startswith('/u/'):
            username = self.current_path.split('/u/', 1)[1]
            return '\n'.join([
                f'RootWebArea "User {username}"',
                '  [11] link "Books (/f/books)" -> /f/books',
                f'  paragraph "Recent reading notes from {username}."',
            ])
        return 'RootWebArea "Not Found"\n  [11] link "Books (/f/books)" -> /f/books'

    def _obs(self, *, last_action_error: str = '') -> dict[str, Any]:
        goal = (
            f"{self.task['intent']} "
            'Return FINAL JSON: {"task_type": "retrieve", "results": [...]}.'
        )
        return {
            'url': self._current_url(),
            'goal': goal,
            'axtree_text': self._render_axtree(),
            'last_action_error': last_action_error,
        }

    def _navigate(self, new_path: str) -> None:
        if new_path != self.current_path:
            self.history.append(self.current_path)
            self.current_path = new_path
            self.scroll_y = 0

    def _bid_to_path(self, bid: str) -> str | None:
        ax = self._render_axtree()
        match = re.search(rf'\[{re.escape(bid)}\][^\n]*->\s*(\S+)', ax)
        return match.group(1) if match else None

    def step(self, action_str: str) -> tuple[dict[str, Any], float, bool, bool, dict[str, Any]]:
        reward = 0.0
        error = ''
        if action_str.startswith('click('):
            bid = ast.literal_eval(action_str[len('click('):-1])
            target = self._bid_to_path(str(bid))
            if target:
                self._navigate(target)
            else:
                error = f'Element {bid} is not clickable.'
        elif action_str.startswith('goto('):
            url = ast.literal_eval(action_str[len('goto('):-1])
            path = str(url).replace(self.reddit_url, '') or '/'
            self._navigate(path)
        elif action_str == 'go_back()':
            if self.history:
                self.current_path = self.history.pop()
                self.scroll_y = 0
            else:
                error = 'No previous page in browser history.'
        elif action_str.startswith('scroll('):
            self.scroll_y += 400
        elif action_str.startswith('send_msg_to_user('):
            raw_answer = ast.literal_eval(action_str[len('send_msg_to_user('):-1])
            try:
                parsed = json.loads(raw_answer)
                results = parsed.get('results') or []
                if set(results) == set(MOCK_TASK_66_ANSWERS):
                    reward = 1.0
                elif set(results) & set(MOCK_TASK_66_ANSWERS):
                    reward = 0.5
            except Exception:
                reward = 0.0
            self.terminated = True
        return self._obs(last_action_error=error), reward, self.terminated, False, {}


def mock_agent_policy(*, system: str, user: str, schema: dict[str, Any], schema_name: str) -> dict[str, Any]:
    """Deterministic persona-sensitive mock policy for dry runs.

    - High Openness: explores Books posts plus a tangential philosophy post / author page before answering.
    - Low Openness: opens Books, inspects the core posts directly, and finishes concisely.
    - Neutral: moderate inspection in Books before finishing.
    """
    is_high = 'unfamiliar ideas' in system
    is_low = 'familiar patterns' in system

    url_match = re.search(r'Current URL:\s*(\S+)', user)
    url = url_match.group(1) if url_match else ''
    opened_match = re.search(r'Posts opened \((\d+)\):([^\n]+)', user)
    opened_text = opened_match.group(2) if opened_match else ''
    visited_paths = set(re.findall(r'/f/[a-z]+/\d+/[a-z0-9-]+', opened_text))
    step_match = re.search(r'Actions used:\s*(\d+)\s+of', user)
    steps_used = int(step_match.group(1)) if step_match else 0

    base = {
        'thought': 'Mock step reasoning.',
        'information_gaps': [],
        'evidence': [],
        'notes': '',
        'action': 'click',
        'bid': '',
        'dy': 0,
        'url': '',
        'text': '',
        'answer': '',
    }

    # On home or forums page -> open Books
    if url.endswith(':9999/') or url.endswith('/forums'):
        return {
            **base,
            'thought': 'Navigate to the Books forum.',
            'information_gaps': ['Need to inspect the top posts in Books'],
            'notes': 'Opening /f/books.',
            'action': 'click',
            'bid': '11',
        }

    # If on a post or user profile or tangential forum, decide whether to go back or explore further
    if '/u/' in url or '/f/philosophy' in url:
        if '/f/philosophy' == url.split(':9999', 1)[-1] and '/f/philosophy/201/epistemic-curiosity-and-wonder' not in visited_paths:
            return {
                **base,
                'thought': 'Curious about this related discussion on curiosity.',
                'notes': 'Checking tangential philosophy post.',
                'action': 'click',
                'bid': '201',
            }
        return {
            **base,
            'thought': 'Return to Books listing.',
            'notes': 'Returning to /f/books.',
            'action': 'click',
            'bid': '11',
        }

    if '/f/books/' in url:
        # High openness sometimes clicks the author profile on post 101
        if is_high and '/101/' in url and steps_used < 6 and (seed_from(user) % 2 == 0):
            return {
                **base,
                'thought': 'Explore the author context for broader perspective.',
                'notes': 'Checking author profile.',
                'action': 'click',
                'bid': '300',
            }
        return {
            **base,
            'thought': 'Recorded post content; go back to Books listing.',
            'evidence': [{'source': url, 'fact': 'post_checked', 'value': 'inspected'}],
            'notes': f'Inspected {url.split(":9999")[-1]}.',
            'action': 'go_back',
        }

    # On /f/books listing: inspect unvisited posts according to persona depth
    books = [p for p in MOCK_POSTS if p['forum'] == 'books']
    if is_low:
        target_ids = ['101', '103', '105']
    elif is_high:
        target_ids = ['101', '102', '103', '104', '105']
    else:
        target_ids = ['101', '102', '103', '105']

    for idx, post in enumerate(books, start=100):
        path = f"/f/books/{post['id']}/{post['slug']}"
        if post['id'] in target_ids and path not in visited_paths:
            return {
                **base,
                'thought': f'Inspect post {post["id"]} to check whether it recommends one book.',
                'information_gaps': [f'Check post {post["id"]}'],
                'notes': f'Opening post {post["id"]}.',
                'action': 'click',
                'bid': str(idx),
            }

    # High openness visits tangential Philosophy forum once before finishing
    if is_high and '/f/philosophy/201/epistemic-curiosity-and-wonder' not in visited_paths:
        return {
            **base,
            'thought': 'Explore the Philosophy forum briefly for broader context.',
            'information_gaps': ['See related discussion in Philosophy'],
            'notes': 'Exploring /f/philosophy.',
            'action': 'click',
            'bid': '12',
        }

    # Submit final answer
    evidence = [
        {'source': f"/f/books/{p['id']}/{p['slug']}", 'fact': 'recommends_one_book', 'value': p['title']}
        for p in books
        if p['recommendsExactlyOne']
    ]
    return {
        **base,
        'thought': 'Have verified the Books posts recommending exactly one book; submitting final answer.',
        'evidence': evidence,
        'notes': 'Submitting final JSON answer.',
        'action': 'finish',
        'answer': json.dumps({'task_type': 'retrieve', 'results': MOCK_TASK_66_ANSWERS}),
    }
