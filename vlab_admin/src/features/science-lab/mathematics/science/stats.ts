/**
 * Probability and statistics for the Mathematics Lab: a seeded random generator and samplers, densities and
 * distribution functions (normal, Student t, χ², binomial, Poisson, uniform, exponential, gamma, beta), descriptive
 * statistics, confidence intervals, hypothesis tests, correlation and least-squares regression. Pure functions.
 */

/* ───────── random numbers ───────── */
export type Rng = () => number
/** mulberry32: small, fast, seedable PRNG with a uniform output in [0, 1). */
export function makeRng(seed = 1): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
export const randomSeed = () => (Math.random() * 2 ** 32) >>> 0
/** Standard normal by the Box–Muller transform. */
export function randNormal(rng: Rng, mu = 0, sigma = 1) {
  let u = 0
  while (u <= 1e-300) u = rng()
  return mu + sigma * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng())
}
/** Exponential with rate λ by inversion. */
export const randExp = (rng: Rng, rate: number) => -Math.log(1 - rng()) / rate
export const randUniform = (rng: Rng, a: number, b: number) => a + (b - a) * rng()
/** Poisson(λ): Knuth's product method (λ ≤ 30), normal approximation with continuity correction above. */
export function randPoisson(rng: Rng, lambda: number) {
  if (lambda > 30) return Math.max(0, Math.round(randNormal(rng, lambda, Math.sqrt(lambda))))
  const L = Math.exp(-lambda)
  let k = 0, p = 1
  do { k++; p *= rng() } while (p > L)
  return k - 1
}
export function randBinomial(rng: Rng, n: number, p: number) {
  let k = 0
  for (let i = 0; i < n; i++) if (rng() < p) k++
  return k
}
/** Gamma(shape k, rate θ⁻¹ = rate) by Marsaglia–Tsang; mean k/rate. */
export function randGamma(rng: Rng, k: number, rate: number): number {
  if (k < 1) return randGamma(rng, k + 1, rate) * Math.pow(rng(), 1 / k)
  const d = k - 1 / 3, c = 1 / Math.sqrt(9 * d)
  for (;;) {
    let x: number, v: number
    do { x = randNormal(rng); v = 1 + c * x } while (v <= 0)
    v = v * v * v
    const u = rng()
    if (u < 1 - 0.0331 * x ** 4 || Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return (d * v) / rate
  }
}
/** Erlang-k with mean m (sum of k exponentials of mean m/k). */
export const randErlang = (rng: Rng, k: number, mean: number) => randGamma(rng, k, k / mean)
export function randBeta(rng: Rng, a: number, b: number) { const x = randGamma(rng, a, 1); return x / (x + randGamma(rng, b, 1)) }

/* ───────── special functions ───────── */
/** Complementary error function, Numerical Recipes erfc (fractional error < 1.2 × 10⁻⁷). */
export function erfc(x: number) {
  const z = Math.abs(x), t = 1 / (1 + 0.5 * z)
  const r = t * Math.exp(-z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))))
  return x >= 0 ? r : 2 - r
}
export const erf = (x: number) => 1 - erfc(x)
const LANCZOS = [676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7]
/** ln Γ(x) (Lanczos, g = 7). */
export function logGamma(x: number): number {
  if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - logGamma(1 - x)
  x -= 1
  let a = 0.99999999999980993
  const t = x + 7.5
  for (let i = 0; i < 8; i++) a += LANCZOS[i] / (x + i + 1)
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a)
}
export const logChoose = (n: number, k: number) => logGamma(n + 1) - logGamma(k + 1) - logGamma(n - k + 1)
/** Regularized incomplete beta I_x(a, b) (continued fraction, Numerical Recipes). */
export function betaInc(x: number, a: number, b: number): number {
  if (x <= 0) return 0
  if (x >= 1) return 1
  const bt = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x))
  return x < (a + 1) / (a + b + 2) ? (bt * betacf(x, a, b)) / a : 1 - (bt * betacf(1 - x, b, a)) / b
}
function betacf(x: number, a: number, b: number) {
  const qab = a + b, qap = a + 1, qam = a - 1, FP = 1e-300
  let c = 1, d = 1 - (qab * x) / qap
  if (Math.abs(d) < FP) d = FP
  d = 1 / d
  let h = d
  for (let m = 1; m <= 300; m++) {
    const m2 = 2 * m
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2))
    d = 1 + aa * d; if (Math.abs(d) < FP) d = FP
    c = 1 + aa / c; if (Math.abs(c) < FP) c = FP
    d = 1 / d; h *= d * c
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2))
    d = 1 + aa * d; if (Math.abs(d) < FP) d = FP
    c = 1 + aa / c; if (Math.abs(c) < FP) c = FP
    d = 1 / d
    const del = d * c
    h *= del
    if (Math.abs(del - 1) < 3e-14) break
  }
  return h
}
/** Regularized lower incomplete gamma P(a, x). */
export function gammaP(a: number, x: number): number {
  if (x <= 0) return 0
  if (x < a + 1) {
    let sum = 1 / a, del = sum, ap = a
    for (let n = 0; n < 500; n++) { ap++; del *= x / ap; sum += del; if (Math.abs(del) < Math.abs(sum) * 1e-15) break }
    return sum * Math.exp(-x + a * Math.log(x) - logGamma(a))
  }
  let b = x + 1 - a, c = 1e300, d = 1 / b, h = d
  for (let i = 1; i < 500; i++) {
    const an = -i * (i - a)
    b += 2
    d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300
    c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300
    d = 1 / d
    const del = d * c
    h *= del
    if (Math.abs(del - 1) < 1e-15) break
  }
  return 1 - Math.exp(-x + a * Math.log(x) - logGamma(a)) * h
}

/* ───────── distributions ───────── */
export const normPdf = (x: number, mu = 0, s = 1) => Math.exp(-0.5 * ((x - mu) / s) ** 2) / (s * Math.sqrt(2 * Math.PI))
export const normCdf = (x: number, mu = 0, s = 1) => 0.5 * erfc(-(x - mu) / (s * Math.SQRT2))
/** Inverse standard normal CDF (Acklam's algorithm, one Halley refinement). */
export function normInv(p: number): number {
  if (p <= 0) return -Infinity
  if (p >= 1) return Infinity
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239]
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572]
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783]
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416]
  const pl = 0.02425
  let x: number
  if (p < pl) { const q = Math.sqrt(-2 * Math.log(p)); x = (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1) }
  else if (p <= 1 - pl) { const q = p - 0.5, r = q * q; x = ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1) }
  else { const q = Math.sqrt(-2 * Math.log(1 - p)); x = -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1) }
  const e = normCdf(x) - p, u = e * Math.sqrt(2 * Math.PI) * Math.exp((x * x) / 2)
  return x - u / (1 + (x * u) / 2)
}
export const tPdf = (t: number, nu: number) => Math.exp(logGamma((nu + 1) / 2) - logGamma(nu / 2) - 0.5 * Math.log(nu * Math.PI) - ((nu + 1) / 2) * Math.log(1 + (t * t) / nu))
export function tCdf(t: number, nu: number) {
  const x = nu / (nu + t * t)
  const tail = 0.5 * betaInc(x, nu / 2, 0.5)
  return t >= 0 ? 1 - tail : tail
}
/** Inverse of the Student t CDF by bisection on tCdf. */
export function tInv(p: number, nu: number) {
  if (p <= 0) return -Infinity
  if (p >= 1) return Infinity
  let lo = -1e3, hi = 1e3
  for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (tCdf(m, nu) < p) lo = m; else hi = m }
  return (lo + hi) / 2
}
export const chi2Cdf = (x: number, k: number) => gammaP(k / 2, x / 2)
export const chi2Pdf = (x: number, k: number) => (x <= 0 ? 0 : Math.exp((k / 2 - 1) * Math.log(x) - x / 2 - (k / 2) * Math.LN2 - logGamma(k / 2)))
export const binomPmf = (k: number, n: number, p: number) => (k < 0 || k > n ? 0 : p === 0 ? (k === 0 ? 1 : 0) : p === 1 ? (k === n ? 1 : 0) : Math.exp(logChoose(n, k) + k * Math.log(p) + (n - k) * Math.log(1 - p)))
export const binomCdf = (k: number, n: number, p: number) => { let s = 0; for (let i = 0; i <= Math.min(n, Math.floor(k)); i++) s += binomPmf(i, n, p); return Math.min(1, s) }
export const poissonPmf = (k: number, l: number) => (k < 0 ? 0 : Math.exp(k * Math.log(l) - l - logGamma(k + 1)))
export const poissonCdf = (k: number, l: number) => { let s = 0; for (let i = 0; i <= Math.floor(k); i++) s += poissonPmf(i, l); return Math.min(1, s) }
export const uniformPdf = (x: number, a: number, b: number) => (x >= a && x <= b ? 1 / (b - a) : 0)
export const uniformCdf = (x: number, a: number, b: number) => (x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a))
export const expPdf = (x: number, l: number) => (x < 0 ? 0 : l * Math.exp(-l * x))
export const expCdf = (x: number, l: number) => (x < 0 ? 0 : 1 - Math.exp(-l * x))
export const gammaPdf = (x: number, k: number, rate: number) => (x <= 0 ? 0 : Math.exp(k * Math.log(rate) + (k - 1) * Math.log(x) - rate * x - logGamma(k)))
export const betaPdf = (x: number, a: number, b: number) => (x <= 0 || x >= 1 ? 0 : Math.exp((a - 1) * Math.log(x) + (b - 1) * Math.log(1 - x) + logGamma(a + b) - logGamma(a) - logGamma(b)))
/** Bivariate normal density with means 0, standard deviations sx, sy and correlation ρ. */
export function bivariateNormalPdf(x: number, y: number, sx: number, sy: number, rho: number) {
  const zx = x / sx, zy = y / sy, q = 1 - rho * rho
  return Math.exp(-(zx * zx - 2 * rho * zx * zy + zy * zy) / (2 * q)) / (2 * Math.PI * sx * sy * Math.sqrt(q))
}

/** The five standard distributions used throughout the lab, with exact moments. */
export type DistName = 'normal' | 'binomial' | 'poisson' | 'uniform' | 'exponential'
export type DistParams = { mu: number; sigma: number; n: number; p: number; lambda: number; a: number; b: number; rate: number }
export const DISCRETE: Record<DistName, boolean> = { normal: false, binomial: true, poisson: true, uniform: false, exponential: false }
export function distPdf(d: DistName, x: number, q: DistParams) {
  switch (d) {
    case 'normal': return normPdf(x, q.mu, q.sigma)
    case 'binomial': return binomPmf(Math.round(x), q.n, q.p)
    case 'poisson': return poissonPmf(Math.round(x), q.lambda)
    case 'uniform': return uniformPdf(x, q.a, q.b)
    case 'exponential': return expPdf(x, q.rate)
  }
}
export function distCdf(d: DistName, x: number, q: DistParams) {
  switch (d) {
    case 'normal': return normCdf(x, q.mu, q.sigma)
    case 'binomial': return x < 0 ? 0 : binomCdf(x, q.n, q.p)
    case 'poisson': return x < 0 ? 0 : poissonCdf(x, q.lambda)
    case 'uniform': return uniformCdf(x, q.a, q.b)
    case 'exponential': return expCdf(x, q.rate)
  }
}
export function distMoments(d: DistName, q: DistParams): { mean: number; variance: number; skewness: number; kurtosis: number } {
  switch (d) {
    case 'normal': return { mean: q.mu, variance: q.sigma ** 2, skewness: 0, kurtosis: 0 }
    case 'binomial': { const v = q.n * q.p * (1 - q.p); return { mean: q.n * q.p, variance: v, skewness: v > 0 ? (1 - 2 * q.p) / Math.sqrt(v) : 0, kurtosis: v > 0 ? (1 - 6 * q.p * (1 - q.p)) / v : 0 } }
    case 'poisson': return { mean: q.lambda, variance: q.lambda, skewness: 1 / Math.sqrt(q.lambda), kurtosis: 1 / q.lambda }
    case 'uniform': return { mean: (q.a + q.b) / 2, variance: (q.b - q.a) ** 2 / 12, skewness: 0, kurtosis: -1.2 }
    case 'exponential': return { mean: 1 / q.rate, variance: 1 / q.rate ** 2, skewness: 2, kurtosis: 6 }
  }
}
export function distSample(d: DistName, q: DistParams, rng: Rng) {
  switch (d) {
    case 'normal': return randNormal(rng, q.mu, q.sigma)
    case 'binomial': return randBinomial(rng, q.n, q.p)
    case 'poisson': return randPoisson(rng, q.lambda)
    case 'uniform': return randUniform(rng, q.a, q.b)
    case 'exponential': return randExp(rng, q.rate)
  }
}
/** A sensible plotting range covering essentially all of the probability. */
export function distRange(d: DistName, q: DistParams): [number, number] {
  switch (d) {
    case 'normal': return [q.mu - 4 * q.sigma, q.mu + 4 * q.sigma]
    case 'binomial': return [0, q.n]
    case 'poisson': return [0, Math.max(10, Math.ceil(q.lambda + 5 * Math.sqrt(q.lambda)))]
    case 'uniform': { const w = q.b - q.a; return [q.a - 0.25 * w, q.b + 0.25 * w] }
    case 'exponential': return [0, 6 / q.rate]
  }
}

/* ───────── descriptive statistics ───────── */
export const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)
export const mean = (xs: number[]) => (xs.length ? sum(xs) / xs.length : NaN)
/** Sample variance (n − 1 denominator). */
export function variance(xs: number[], m = mean(xs)) { return xs.length > 1 ? xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1) : NaN }
export const sd = (xs: number[]) => Math.sqrt(variance(xs))
/** Quantile with linear interpolation between order statistics (Hyndman–Fan type 7, as in R and Excel). */
export function quantile(sorted: number[], p: number) {
  if (!sorted.length) return NaN
  const h = (sorted.length - 1) * p, lo = Math.floor(h), hi = Math.ceil(h)
  return sorted[lo] + (h - lo) * (sorted[hi] - sorted[lo])
}
export function modes(xs: number[]): number[] {
  const c = new Map<number, number>()
  for (const x of xs) c.set(x, (c.get(x) ?? 0) + 1)
  const max = Math.max(...c.values())
  return max <= 1 ? [] : [...c.entries()].filter(([, n]) => n === max).map(([x]) => x).sort((a, b) => a - b)
}
export function describe(xs: number[]) {
  const s = [...xs].sort((a, b) => a - b), n = xs.length, m = mean(xs)
  const m2 = xs.reduce((a, x) => a + (x - m) ** 2, 0) / n, m3 = xs.reduce((a, x) => a + (x - m) ** 3, 0) / n, m4 = xs.reduce((a, x) => a + (x - m) ** 4, 0) / n
  const q1 = quantile(s, 0.25), q3 = quantile(s, 0.75), iqr = q3 - q1
  return {
    n, mean: m, median: quantile(s, 0.5), modes: modes(xs), min: s[0], max: s[n - 1], range: s[n - 1] - s[0], q1, q3, iqr,
    variance: variance(xs, m), sd: Math.sqrt(variance(xs, m)), populationSd: Math.sqrt(m2),
    skewness: m2 > 0 ? m3 / m2 ** 1.5 : 0, kurtosis: m2 > 0 ? m4 / (m2 * m2) - 3 : 0,
    cv: m !== 0 ? Math.sqrt(variance(xs, m)) / Math.abs(m) : NaN, meanDeviation: xs.reduce((a, x) => a + Math.abs(x - m), 0) / n,
    outliers: xs.filter((x) => x < q1 - 1.5 * iqr || x > q3 + 1.5 * iqr),
  }
}
/** Histogram counts over [lo, hi) in `bins` equal bins (values at hi go in the last bin). */
export function histogram(xs: number[], lo: number, hi: number, bins: number) {
  const c = new Array(bins).fill(0), w = (hi - lo) / bins
  for (const x of xs) { const i = Math.floor((x - lo) / w); if (i >= 0 && i < bins) c[i]++; else if (x === hi) c[bins - 1]++ }
  return c as number[]
}

/* ───────── inference ───────── */
/** Confidence interval for a mean: z (σ known) or t (σ estimated by s). */
export function meanCI(xbar: number, s: number, n: number, level: number, sigmaKnown: boolean) {
  const crit = sigmaKnown ? normInv(1 - (1 - level) / 2) : tInv(1 - (1 - level) / 2, n - 1)
  const se = s / Math.sqrt(n), half = crit * se
  return { lo: xbar - half, hi: xbar + half, crit, se, half }
}
export type Tail = 'two' | 'left' | 'right'
/** One-sample z or t test of H₀: μ = μ₀. */
export function meanTest(xbar: number, mu0: number, s: number, n: number, alpha: number, tail: Tail, sigmaKnown: boolean) {
  const se = s / Math.sqrt(n), stat = (xbar - mu0) / se, df = n - 1
  const cdf = (x: number) => (sigmaKnown ? normCdf(x) : tCdf(x, df))
  const inv = (p: number) => (sigmaKnown ? normInv(p) : tInv(p, df))
  const p = tail === 'two' ? 2 * (1 - cdf(Math.abs(stat))) : tail === 'left' ? cdf(stat) : 1 - cdf(stat)
  const crit = tail === 'two' ? [inv(alpha / 2), inv(1 - alpha / 2)] : tail === 'left' ? [inv(alpha)] : [inv(1 - alpha)]
  return { stat, p: Math.min(1, Math.max(0, p)), crit, reject: p < alpha, se, df }
}
/** Power of the z test against a true mean μ₁ (σ known). */
export function zPower(mu0: number, mu1: number, sigma: number, n: number, alpha: number, tail: Tail) {
  const d = (mu1 - mu0) / (sigma / Math.sqrt(n))
  if (tail === 'right') return 1 - normCdf(normInv(1 - alpha) - d)
  if (tail === 'left') return normCdf(normInv(alpha) - d)
  const z = normInv(1 - alpha / 2)
  return 1 - normCdf(z - d) + normCdf(-z - d)
}

/* ───────── correlation and regression ───────── */
export function pearson(x: number[], y: number[]) {
  const mx = mean(x), my = mean(y)
  let sxy = 0, sxx = 0, syy = 0
  for (let i = 0; i < x.length; i++) { const a = x[i] - mx, b = y[i] - my; sxy += a * b; sxx += a * a; syy += b * b }
  return sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : NaN
}
const ranks = (xs: number[]) => {
  const idx = xs.map((x, i) => [x, i] as const).sort((a, b) => a[0] - b[0])
  const r = new Array(xs.length)
  for (let i = 0; i < idx.length;) {
    let j = i
    while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++
    for (let k = i; k <= j; k++) r[idx[k][1]] = (i + j) / 2 + 1
    i = j + 1
  }
  return r as number[]
}
export const spearman = (x: number[], y: number[]) => pearson(ranks(x), ranks(y))
/** t statistic and two-sided p-value for H₀: ρ = 0. */
export function corrTest(r: number, n: number) {
  const t = (r * Math.sqrt(n - 2)) / Math.sqrt(Math.max(1e-15, 1 - r * r))
  return { t, p: 2 * (1 - tCdf(Math.abs(t), n - 2)) }
}
/** Least-squares line y = b₀ + b₁x with R² and the residual standard error. */
export function linearFit(x: number[], y: number[]) {
  const n = x.length, mx = mean(x), my = mean(y)
  let sxy = 0, sxx = 0
  for (let i = 0; i < n; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2 }
  const b1 = sxx > 0 ? sxy / sxx : 0, b0 = my - b1 * mx
  return { b0, b1, ...fitQuality(y, x.map((xi) => b0 + b1 * xi), 2) }
}
/** Least-squares plane y = b₀ + b₁x₁ + b₂x₂ via the normal equations (XᵀX)b = Xᵀy. */
export function planeFit(x1: number[], x2: number[], y: number[]) {
  const n = y.length
  let s1 = 0, s2 = 0, s11 = 0, s12 = 0, s22 = 0, sy = 0, s1y = 0, s2y = 0
  for (let i = 0; i < n; i++) { s1 += x1[i]; s2 += x2[i]; s11 += x1[i] ** 2; s12 += x1[i] * x2[i]; s22 += x2[i] ** 2; sy += y[i]; s1y += x1[i] * y[i]; s2y += x2[i] * y[i] }
  const b = solve3([[n, s1, s2], [s1, s11, s12], [s2, s12, s22]], [sy, s1y, s2y]) ?? [mean(y), 0, 0]
  return { b0: b[0], b1: b[1], b2: b[2], ...fitQuality(y, y.map((_, i) => b[0] + b[1] * x1[i] + b[2] * x2[i]), 3) }
}
function fitQuality(y: number[], yhat: number[], params: number) {
  const my = mean(y)
  let sse = 0, sst = 0
  for (let i = 0; i < y.length; i++) { sse += (y[i] - yhat[i]) ** 2; sst += (y[i] - my) ** 2 }
  const r2 = sst > 0 ? 1 - sse / sst : 0
  return { sse, sst, r2, adjR2: 1 - ((1 - r2) * (y.length - 1)) / Math.max(1, y.length - params), se: Math.sqrt(sse / Math.max(1, y.length - params)) }
}
/** Solves a 3×3 system by Cramer's rule (null if singular). */
export function solve3(A: number[][], b: number[]): [number, number, number] | null {
  const d3 = (m: number[][]) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0])
  const D = d3(A)
  if (Math.abs(D) < 1e-12) return null
  const col = (j: number) => A.map((r, i) => r.map((x, k) => (k === j ? b[i] : x)))
  return [d3(col(0)) / D, d3(col(1)) / D, d3(col(2)) / D]
}
/** Cholesky factor of a symmetric 3×3 matrix (null if it is not positive definite). */
export function cholesky3(S: number[][]): number[][] | null {
  const L = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]
  for (let i = 0; i < 3; i++) for (let j = 0; j <= i; j++) {
    let s = S[i][j]
    for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k]
    if (i === j) { if (s <= 1e-12) return null; L[i][i] = Math.sqrt(s) } else L[i][j] = s / L[j][j]
  }
  return L
}
