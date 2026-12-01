"""Tests for page classification, action validation, and Layer 1/2 evaluator."""
from __future__ import annotations

import unittest

from lib.behaviour_evaluator import evaluate_run
from lib.browser_actions import validate_decision
from lib.page_state import classify_url, is_tangential_page, is_target_page, page_key


class EvaluatorAndActionsTests(unittest.TestCase):
    def test_url_classification_and_relevance(self) -> None:
        task = {'targetForum': 'books', 'targetPathPrefixes': ['/f/books']}
        books_listing = classify_url('http://localhost:9999/f/books')
        self.assertEqual(books_listing['type'], 'forum_listing')
        self.assertEqual(page_key(books_listing), 'forum:books:hot')
        self.assertTrue(is_target_page(books_listing, task))
        self.assertFalse(is_tangential_page(books_listing, task))

        books_post = classify_url('http://localhost:9999/f/books/101/piranesi')
        self.assertEqual(books_post['type'], 'post')
        self.assertEqual(page_key(books_post), 'post:books:101')
        self.assertTrue(is_target_page(books_post, task))

        phil_post = classify_url('http://localhost:9999/f/philosophy/201/wonder')
        self.assertTrue(is_tangential_page(phil_post, task))

        user_page = classify_url('http://localhost:9999/u/reader_ada')
        self.assertEqual(user_page['type'], 'user_profile')
        self.assertTrue(is_tangential_page(user_page, task))

    def test_action_validation_v1_vs_v2(self) -> None:
        # goto allowed in full mode on localhost:9999, blocked in realistic mode
        d_goto = {'action': 'goto', 'url': 'http://localhost:9999/f/books'}
        self.assertTrue(validate_decision(d_goto, visible_bids=set(), navigation_mode='full')['valid'])
        v2_res = validate_decision(d_goto, visible_bids=set(), navigation_mode='realistic')
        self.assertFalse(v2_res['valid'])
        self.assertIn('disabled', v2_res['error'])

        # external URL always blocked
        d_ext = {'action': 'goto', 'url': 'https://example.com'}
        self.assertFalse(validate_decision(d_ext, visible_bids=set(), navigation_mode='full')['valid'])

        # invisible bid rejected with helpful error
        d_click = {'action': 'click', 'bid': '999'}
        click_res = validate_decision(d_click, visible_bids={'10', '11'})
        self.assertFalse(click_res['valid'])
        self.assertIn('999', click_res['error'])

        # finish requires valid JSON object
        self.assertFalse(validate_decision({'action': 'finish', 'answer': ''}, visible_bids=set())['valid'])
        self.assertFalse(validate_decision({'action': 'finish', 'answer': '["not", "dict"]'}, visible_bids=set())['valid'])
        self.assertTrue(
            validate_decision({'action': 'finish', 'answer': '{"results": ["A"]}'}, visible_bids=set())['valid']
        )

    def test_evaluate_run_metrics_and_labels(self) -> None:
        task = {'id': 66, 'targetForum': 'books', 'targetPathPrefixes': ['/f/books']}
        home = classify_url('http://localhost:9999/')
        books = classify_url('http://localhost:9999/f/books')
        post1 = classify_url('http://localhost:9999/f/books/101/one')
        phil = classify_url('http://localhost:9999/f/philosophy/201/wonder')
        trace = {
            'task': task,
            'initialPage': home,
            'endReason': 'finish',
            'reward': 1.0,
            'tokens': {'total': 500},
            'steps': [
                {
                    'step': 1, 'valid': True, 'actionError': '',
                    'pageBefore': home, 'pageKeyBefore': page_key(home),
                    'pageAfter': books, 'pageKeyAfter': page_key(books),
                    'decision': {'action': 'click', 'bid': '11', 'information_gaps': ['see posts'], 'evidence': []},
                },
                {
                    'step': 2, 'valid': True, 'actionError': '',
                    'pageBefore': books, 'pageKeyBefore': page_key(books),
                    'pageAfter': post1, 'pageKeyAfter': page_key(post1),
                    'decision': {'action': 'click', 'bid': '100', 'information_gaps': [], 'evidence': []},
                },
                {
                    'step': 3, 'valid': True, 'actionError': '',
                    'pageBefore': post1, 'pageKeyBefore': page_key(post1),
                    'pageAfter': phil, 'pageKeyAfter': page_key(phil),
                    'decision': {
                        'action': 'click', 'bid': '201', 'information_gaps': [],
                        'evidence': [
                            {'source': '/f/books/101/one', 'fact': 'one_book', 'value': 'yes'},
                            {'source': '/f/books/999/unseen', 'fact': 'one_book', 'value': 'no'},
                        ],
                    },
                },
                {
                    'step': 4, 'valid': True, 'actionError': '',
                    'pageBefore': phil, 'pageKeyBefore': page_key(phil),
                    'pageAfter': phil, 'pageKeyAfter': page_key(phil),
                    'decision': {'action': 'finish', 'answer': '{"results": ["One"]}', 'information_gaps': [], 'evidence': []},
                },
            ],
        }
        metrics = evaluate_run(trace)
        self.assertEqual(metrics['uniquePagesVisited'], 4)
        self.assertEqual(metrics['postsInspected'], 2)
        self.assertEqual(metrics['tangentialVisits'], 1)
        self.assertEqual(metrics['taskSuccess'], 1)
        self.assertEqual(metrics['labelCounts']['novel-target'], 2)
        self.assertEqual(metrics['labelCounts']['novel-tangential'], 1)
        self.assertEqual(metrics['labelCounts']['decision'], 1)
        self.assertAlmostEqual(metrics['evidenceGrounding'], 0.5)


if __name__ == '__main__':
    unittest.main()
