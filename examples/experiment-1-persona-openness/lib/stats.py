"""Small zero-dependency statistics toolkit: Welch's t-test, Fisher's exact
test, Hedges' g, and Holm-Bonferroni correction. Matches Experiment 2's
lib/stats.mjs so every number can be verified directly from this file.
"""
from __future__ import annotations

import math
from typing import Sequence


def mean(values: Sequence[float]) -> float:
    return sum(values) / len(values) if values else math.nan


def variance(values: Sequence[float]) -> float:
    n = len(values)
    if n < 2:
        return 0.0
    m = mean(values)
    return sum((v - m) ** 2 for v in values) / (n - 1)


def sd(values: Sequence[float]) -> float:
    return math.sqrt(variance(values))


def log_gamma(x: float) -> float:
    return math.lgamma(x)


def _beta_continued_fraction(a: float, b: float, x: float) -> float:
    max_iterations = 300
    epsilon = 3e-14
    tiny = 1e-300
    qab = a + b
    qap = a + 1.0
    qam = a - 1.0
    c = 1.0
    d = 1.0 - (qab * x) / qap
    if abs(d) < tiny:
        d = tiny
    d = 1.0 / d
    h = d
    for m in range(1, max_iterations + 1):
        m2 = 2 * m
        aa = (m * (b - m) * x) / ((qam + m2) * (a + m2))
        d = 1.0 + aa * d
        if abs(d) < tiny:
            d = tiny
        c = 1.0 + aa / c
        if abs(c) < tiny:
            c = tiny
        d = 1.0 / d
        h *= d * c
        aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2))
        d = 1.0 + aa * d
        if abs(d) < tiny:
            d = tiny
        c = 1.0 + aa / c
        if abs(c) < tiny:
            c = tiny
        d = 1.0 / d
        delta = d * c
        h *= delta
        if abs(delta - 1.0) < epsilon:
            break
    return h


def incomplete_beta(x: float, a: float, b: float) -> float:
    """Regularized incomplete beta I_x(a, b)."""
    if x <= 0.0:
        return 0.0
    if x >= 1.0:
        return 1.0
    front = math.exp(
        log_gamma(a + b) - log_gamma(a) - log_gamma(b) + a * math.log(x) + b * math.log(1.0 - x)
    )
    if x < (a + 1.0) / (a + b + 2.0):
        return (front * _beta_continued_fraction(a, b, x)) / a
    return 1.0 - (front * _beta_continued_fraction(b, a, 1.0 - x)) / b


def t_two_sided_p(t_stat: float, df: float) -> float:
    if math.isnan(t_stat):
        return math.nan
    if not math.isfinite(t_stat):
        return 0.0
    return incomplete_beta(df / (df + t_stat * t_stat), df / 2.0, 0.5)


def welch_t_test(a: Sequence[float], b: Sequence[float]) -> dict[str, float]:
    """Welch's unequal-variance t-test, two-sided."""
    n1 = len(a)
    n2 = len(b)
    if n1 < 2 or n2 < 2:
        return {'t': math.nan, 'df': math.nan, 'p': math.nan}
    v1 = variance(a) / n1
    v2 = variance(b) / n2
    diff = mean(a) - mean(b)
    if v1 + v2 == 0.0:
        return {
            't': 0.0 if diff == 0.0 else math.copysign(math.inf, diff),
            'df': float(n1 + n2 - 2),
            'p': 1.0 if diff == 0.0 else 0.0,
        }
    t_stat = diff / math.sqrt(v1 + v2)
    df = ((v1 + v2) ** 2) / (((v1 ** 2) / (n1 - 1)) + ((v2 ** 2) / (n2 - 1)))
    return {'t': t_stat, 'df': df, 'p': t_two_sided_p(t_stat, df)}


def hedges_g(a: Sequence[float], b: Sequence[float]) -> float:
    """Hedges' g: standardized mean difference (a - b) with small-sample correction."""
    n1 = len(a)
    n2 = len(b)
    if n1 < 2 or n2 < 2:
        return math.nan
    pooled = math.sqrt(((n1 - 1) * variance(a) + (n2 - 1) * variance(b)) / (n1 + n2 - 2))
    diff = mean(a) - mean(b)
    if pooled == 0.0:
        return 0.0 if diff == 0.0 else math.nan
    correction = 1.0 - 3.0 / (4.0 * (n1 + n2) - 9.0)
    return (diff / pooled) * correction


def _log_factorial(n: int) -> float:
    return math.lgamma(n + 1)


def fisher_exact(a: int, b: int, c: int, d: int) -> float:
    """Two-sided Fisher's exact test for [[a, b], [c, d]]."""
    row1 = a + b
    row2 = c + d
    col1 = a + c
    n = row1 + row2
    if n == 0:
        return math.nan
    log_denom = (
        _log_factorial(n)
        - _log_factorial(row1)
        - _log_factorial(row2)
        - _log_factorial(col1)
        - _log_factorial(n - col1)
    )

    def prob(x: int) -> float:
        return math.exp(
            -log_denom
            - _log_factorial(x)
            - _log_factorial(row1 - x)
            - _log_factorial(col1 - x)
            - _log_factorial(row2 - col1 + x)
        )

    observed = prob(a)
    p = 0.0
    low = max(0, col1 - row2)
    high = min(row1, col1)
    for x in range(low, high + 1):
        px = prob(x)
        if px <= observed * (1.0 + 1e-7):
            p += px
    return min(1.0, p)


def holm(p_values: Sequence[float]) -> list[float]:
    """Holm-Bonferroni step-down adjustment; returns adjusted p-values in input order."""
    order = sorted(
        [(p if math.isfinite(p) else 1.0, idx) for idx, p in enumerate(p_values)],
        key=lambda pair: pair[0],
    )
    m = len(order)
    adjusted = [0.0] * m
    running = 0.0
    for rank, (p, idx) in enumerate(order):
        running = max(running, min(1.0, (m - rank) * p))
        adjusted[idx] = running
    return adjusted


def round_num(value: float | None, digits: int = 2) -> float | None:
    if value is None or not math.isfinite(value):
        return value
    return round(float(value), digits)
