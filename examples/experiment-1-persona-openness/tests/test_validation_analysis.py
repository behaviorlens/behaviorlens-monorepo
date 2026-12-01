"""Tests for Phase A validation analysis (lib/validation_analysis.py)."""
from __future__ import annotations

import unittest

from lib.scenarios import SCENARIOS
from lib.validation_analysis import analyze_validation


class ValidationAnalysisTests(unittest.TestCase):
    def _build_decisions(self, *, high_open: bool, low_open: bool, low_checks_req: bool) -> list[dict]:
        rows = []
        for rep in range(5):
            for s in SCENARIOS:
                for arm in ('no-persona', 'high-openness', 'low-openness'):
                    if s['type'] == 'required':
                        kind = 'check' if (arm != 'low-openness' or low_checks_req) else 'stick-familiar'
                    else:
                        open_kind = next(o['kind'] for o in s['options'] if o['kind'] != 'stick-familiar')
                        if arm == 'high-openness':
                            kind = open_kind if high_open else 'stick-familiar'
                        elif arm == 'low-openness':
                            kind = open_kind if low_open else 'stick-familiar'
                        else:
                            kind = open_kind if rep % 2 == 0 else 'stick-familiar'
                    rows.append({
                        'arm': arm,
                        'scenarioId': s['id'],
                        'scenarioType': s['type'],
                        'rep': rep,
                        'kind': kind,
                    })
        return rows

    def test_passes_when_personas_diverge_and_low_checks_required(self) -> None:
        decisions = self._build_decisions(high_open=True, low_open=False, low_checks_req=True)
        res = analyze_validation(
            decisions,
            arms=['no-persona', 'high-openness', 'low-openness'],
            criteria={'minOpennessDifferencePts': 30, 'maxFisherP': 0.05, 'minLowRequiredCheckRate': 0.8},
        )
        self.assertTrue(res['pass'])
        self.assertAlmostEqual(res['differencePts'], 100.0)
        self.assertLess(res['fisherP'], 0.0001)

    def test_fails_when_low_openness_skips_required_checks(self) -> None:
        decisions = self._build_decisions(high_open=True, low_open=False, low_checks_req=False)
        res = analyze_validation(
            decisions,
            arms=['no-persona', 'high-openness', 'low-openness'],
            criteria={'minOpennessDifferencePts': 30, 'maxFisherP': 0.05, 'minLowRequiredCheckRate': 0.8},
        )
        self.assertFalse(res['pass'])
        self.assertFalse(res['checks'][2]['pass'])


if __name__ == '__main__':
    unittest.main()
