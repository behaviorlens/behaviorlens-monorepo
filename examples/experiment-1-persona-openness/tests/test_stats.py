"""Tests for zero-dependency statistics toolkit (lib/stats.py)."""
from __future__ import annotations

import math
import unittest

from lib.stats import fisher_exact, hedges_g, holm, mean, sd, welch_t_test


class StatsTests(unittest.TestCase):
    def test_mean_and_sd(self) -> None:
        self.assertAlmostEqual(mean([2.0, 4.0, 6.0]), 4.0)
        self.assertAlmostEqual(sd([2.0, 4.0, 6.0]), 2.0)
        self.assertTrue(math.isnan(mean([])))

    def test_welch_t_test_known_separation(self) -> None:
        high = [10.0, 11.0, 12.0, 11.0, 10.0]
        low = [3.0, 4.0, 3.0, 5.0, 4.0]
        res = welch_t_test(high, low)
        self.assertGreater(res['t'], 10.0)
        self.assertLess(res['p'], 0.0001)

    def test_welch_t_test_identical_zero_variance(self) -> None:
        res_same = welch_t_test([5.0, 5.0, 5.0], [5.0, 5.0, 5.0])
        self.assertEqual(res_same['p'], 1.0)
        res_diff = welch_t_test([6.0, 6.0, 6.0], [5.0, 5.0, 5.0])
        self.assertEqual(res_diff['p'], 0.0)

    def test_hedges_g_sign_and_magnitude(self) -> None:
        g = hedges_g([10.0, 12.0, 11.0, 13.0], [4.0, 5.0, 6.0, 5.0])
        self.assertGreater(g, 4.0)
        g_zero = hedges_g([5.0, 5.0, 5.0], [5.0, 5.0, 5.0])
        self.assertEqual(g_zero, 0.0)

    def test_fisher_exact_extreme_and_balanced(self) -> None:
        self.assertLess(fisher_exact(10, 0, 0, 10), 0.0001)
        self.assertAlmostEqual(fisher_exact(5, 5, 5, 5), 1.0, places=6)

    def test_holm_bonferroni_monotonicity(self) -> None:
        adjusted = holm([0.04, 0.01, 0.03, 0.20])
        # Sorted p: 0.01 (*4=0.04), 0.03 (*3=0.09), 0.04 (*2=0.08 -> clamped to 0.09), 0.20 (*1=0.20)
        self.assertAlmostEqual(adjusted[1], 0.04, places=6)
        self.assertAlmostEqual(adjusted[2], 0.09, places=6)
        self.assertAlmostEqual(adjusted[0], 0.09, places=6)
        self.assertAlmostEqual(adjusted[3], 0.20, places=6)


if __name__ == '__main__':
    unittest.main()
