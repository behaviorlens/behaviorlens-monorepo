"""Tests for Phase B statistical analysis (lib/analysis.py)."""
from __future__ import annotations

import unittest

from lib.analysis import analyze_runs


def _fake_run(arm: str, *, pages: int, posts: int, reward: float, eff: float) -> dict:
    return {
        'arm': arm,
        'status': 'completed',
        'endReason': 'finish',
        'tokens': {'total': 1000},
        'steps': [{'pageKeyAfter': f'p:{i}:{arm}'} for i in range(pages)],
        'metrics': {
            'uniquePagesVisited': pages,
            'postsInspected': posts,
            'explorationEfficiency': eff,
            'taskReward': reward,
            'taskSuccess': 1 if reward >= 1.0 else 0,
            'stepsTaken': pages + 1,
            'forumsVisited': 2 if arm == 'high-openness' else 1,
            'tangentialVisits': 1 if arm == 'high-openness' else 0,
            'pageRevisits': 1,
            'postRevisits': 0,
            'scrollActions': 1,
            'navigationActions': pages,
            'informationGapsStated': 2,
            'evidenceItemsCited': 2,
            'evidenceGrounding': 1.0,
            'redundancyRate': 0.1,
            'targetNovelEfficiency': 0.7,
            'invalidActions': 0,
            'finishedWithAnswer': 1,
            'labelCounts': {
                'novel-target': posts,
                'novel-tangential': 1 if arm == 'high-openness' else 0,
                'redundant': 1,
                'no-gain': 0,
                'decision': 1,
                'invalid': 0,
            },
            'tokens': 1000,
        },
    }


class AnalysisTests(unittest.TestCase):
    def test_contrasts_and_holm_adjustment(self) -> None:
        runs = [
            *[_fake_run('high-openness', pages=9 + (i % 2), posts=6 + (i % 2), reward=1.0, eff=0.7) for i in range(6)],
            *[_fake_run('low-openness', pages=4 + (i % 2), posts=3 + (i % 2), reward=1.0, eff=0.8) for i in range(6)],
            *[_fake_run('neutral', pages=6 + (i % 2), posts=4 + (i % 2), reward=1.0, eff=0.75) for i in range(6)],
        ]
        res = analyze_runs(runs, arms=['high-openness', 'low-openness', 'neutral'], baseline_arm='low-openness')
        self.assertEqual(res['overview']['validRuns'], 18)
        self.assertEqual(len(res['contrasts']), 2)
        hi_vs_lo = res['contrasts'][0]
        self.assertEqual(hi_vs_lo['arm'], 'high-openness')
        pages_row = next(r for r in hi_vs_lo['primary'] if r['metric'] == 'uniquePagesVisited')
        self.assertTrue(pages_row['significant'])
        self.assertGreater(pages_row['diff'], 4.0)


if __name__ == '__main__':
    unittest.main()
