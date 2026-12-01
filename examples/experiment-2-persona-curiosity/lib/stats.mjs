// Small statistics toolkit for the analysis: Welch's t-test, Fisher's exact
// test, Hedges' g and Holm's correction. No dependencies, so the numbers can
// be checked by reading this file.

export const mean = values => (values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : NaN);

export const variance = values => {
  if (values.length < 2) {
    return 0;
  }
  const m = mean(values);
  return values.reduce((sum, v) => sum + (v - m) ** 2, 0) / (values.length - 1);
};

export const sd = values => Math.sqrt(variance(values));

// Lanczos approximation of ln(Gamma(x)).
const COEFFICIENTS = [
  676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
  12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7
];
export const logGamma = x => {
  if (x < 0.5) {
    return Math.log(Math.PI / Math.sin(Math.PI * x)) - logGamma(1 - x);
  }
  const z = x - 1;
  let a = 0.99999999999980993;
  const t = z + 7.5;
  COEFFICIENTS.forEach((c, i) => { a += c / (z + i + 1); });
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(a);
};

// Continued fraction for the incomplete beta function (Numerical Recipes betacf).
const betaContinuedFraction = (a, b, x) => {
  const maxIterations = 300;
  const epsilon = 3e-14;
  const tiny = 1e-300;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < tiny) d = tiny;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= maxIterations; m += 1) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < tiny) d = tiny;
    c = 1 + aa / c;
    if (Math.abs(c) < tiny) c = tiny;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < tiny) d = tiny;
    c = 1 + aa / c;
    if (Math.abs(c) < tiny) c = tiny;
    d = 1 / d;
    const delta = d * c;
    h *= delta;
    if (Math.abs(delta - 1) < epsilon) break;
  }
  return h;
};

// Regularized incomplete beta I_x(a, b).
export const incompleteBeta = (x, a, b) => {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const front = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  if (x < (a + 1) / (a + b + 2)) {
    return (front * betaContinuedFraction(a, b, x)) / a;
  }
  return 1 - (front * betaContinuedFraction(b, a, 1 - x)) / b;
};

// Two-sided p-value of Student's t with df degrees of freedom.
export const tTwoSidedP = (t, df) => {
  if (Number.isNaN(t)) return NaN;
  if (!Number.isFinite(t)) return 0;
  return incompleteBeta(df / (df + t * t), df / 2, 0.5);
};

// Welch's unequal-variance t-test, two-sided.
export const welchTTest = (a, b) => {
  const n1 = a.length;
  const n2 = b.length;
  if (n1 < 2 || n2 < 2) {
    return { t: NaN, df: NaN, p: NaN };
  }
  const v1 = variance(a) / n1;
  const v2 = variance(b) / n2;
  const diff = mean(a) - mean(b);
  if (v1 + v2 === 0) {
    return { t: diff === 0 ? 0 : Infinity, df: n1 + n2 - 2, p: diff === 0 ? 1 : 0 };
  }
  const t = diff / Math.sqrt(v1 + v2);
  const df = (v1 + v2) ** 2 / ((v1 ** 2) / (n1 - 1) + (v2 ** 2) / (n2 - 1));
  return { t, df, p: tTwoSidedP(t, df) };
};

// Hedges' g: standardized mean difference (a - b) with small-sample correction.
export const hedgesG = (a, b) => {
  const n1 = a.length;
  const n2 = b.length;
  if (n1 < 2 || n2 < 2) return NaN;
  const pooled = Math.sqrt(((n1 - 1) * variance(a) + (n2 - 1) * variance(b)) / (n1 + n2 - 2));
  const diff = mean(a) - mean(b);
  if (pooled === 0) return diff === 0 ? 0 : NaN;
  const correction = 1 - 3 / (4 * (n1 + n2) - 9);
  return (diff / pooled) * correction;
};

const logFactorial = n => logGamma(n + 1);

// Fisher's exact test for [[a, b], [c, d]], two-sided: the sum of the
// probabilities of all tables with the same margins that are no more likely
// than the observed one.
export const fisherExact = (a, b, c, d) => {
  const row1 = a + b;
  const row2 = c + d;
  const col1 = a + c;
  const n = row1 + row2;
  const logDenominator = logFactorial(n) - logFactorial(row1) - logFactorial(row2) - logFactorial(col1) - logFactorial(n - col1);
  const probability = x => Math.exp(
    -logDenominator - logFactorial(x) - logFactorial(row1 - x) - logFactorial(col1 - x) - logFactorial(row2 - col1 + x)
  );
  const observed = probability(a);
  let p = 0;
  for (let x = Math.max(0, col1 - row2); x <= Math.min(row1, col1); x += 1) {
    const px = probability(x);
    if (px <= observed * (1 + 1e-7)) {
      p += px;
    }
  }
  return Math.min(1, p);
};

// Holm-Bonferroni step-down adjustment; returns adjusted p-values in input order.
export const holm = pValues => {
  const order = pValues
    .map((p, index) => ({ p: Number.isFinite(p) ? p : 1, index }))
    .sort((x, y) => x.p - y.p);
  const m = order.length;
  const adjusted = new Array(m);
  let running = 0;
  order.forEach(({ p, index }, rank) => {
    running = Math.max(running, Math.min(1, (m - rank) * p));
    adjusted[index] = running;
  });
  return adjusted;
};

export const round = (value, digits = 2) => (Number.isFinite(value) ? Number(value.toFixed(digits)) : value);
