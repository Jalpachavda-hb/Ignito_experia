/** Oscillations and waves: exact pendulum period, damped/driven oscillators, strings, interference, Doppler. */

/* ───────── Oscillators ───────── */
export const agm = (a: number, b: number) => { for (let i = 0; i < 30 && Math.abs(a - b) > 1e-15; i++) [a, b] = [(a + b) / 2, Math.sqrt(a * b)]; return a }
/** Exact period of a simple pendulum released from θ₀ (rad): T = 2π√(L/g) / AGM(1, cos(θ₀/2)). */
export const pendulumPeriod = (L: number, g: number, theta0: number) => (2 * Math.PI * Math.sqrt(L / g)) / agm(1, Math.cos(theta0 / 2))
export const smallAnglePeriod = (L: number, g: number) => 2 * Math.PI * Math.sqrt(L / g)
export const springPeriod = (m: number, k: number) => 2 * Math.PI * Math.sqrt(m / k)

/** RK4 step for x'' = f(x, v, t). */
export function rk4(s: { x: number; v: number; t: number }, acc: (x: number, v: number, t: number) => number, h: number) {
  const { x, v, t } = s
  const a1 = acc(x, v, t)
  const a2 = acc(x + (v * h) / 2, v + (a1 * h) / 2, t + h / 2)
  const a3 = acc(x + ((v + (a1 * h) / 2) * h) / 2, v + (a2 * h) / 2, t + h / 2)
  const a4 = acc(x + (v + (a2 * h) / 2) * h, v + a3 * h, t + h)
  return {
    x: x + h * v + ((h * h) / 6) * (a1 + a2 + a3),
    v: v + (h / 6) * (a1 + 2 * a2 + 2 * a3 + a4),
    t: t + h,
  }
}
/** Pendulum: θ'' = −(g/L) sin θ − (b/m) θ' + F₀ cos(ωt)/(mL). */
export const pendulumAcc = (L: number, g: number, m: number, b: number, F0: number, w: number) => (th: number, om: number, t: number) => -(g / L) * Math.sin(th) - (b / m) * om + (F0 * Math.cos(w * t)) / (m * L)
/** Spring–mass: x'' = −(k/m) x − (b/m) x' + F₀ cos(ωt)/m. */
export const springAcc = (k: number, m: number, b: number, F0: number, w: number) => (x: number, v: number, t: number) => -(k / m) * x - (b / m) * v + (F0 * Math.cos(w * t)) / m
/** Steady-state amplitude of a driven damped oscillator. */
export const drivenAmplitude = (F0: number, m: number, w0: number, w: number, b: number) => F0 / m / Math.sqrt((w0 * w0 - w * w) ** 2 + ((b * w) / m) ** 2)

/* ───────── Strings (complex steady state of the damped wave equation) ───────── */
type C = [number, number]
const cmul = (a: C, b: C): C => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]]
const cdiv = (a: C, b: C): C => { const d = b[0] * b[0] + b[1] * b[1]; return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d] }
const csqrt = (a: C): C => { const r = Math.hypot(a[0], a[1]); const re = Math.sqrt((r + a[0]) / 2); const im = Math.sign(a[1] || 1) * Math.sqrt(Math.max(0, (r - a[0]) / 2)); return [re, im] }
const csin = (a: C): C => [Math.sin(a[0]) * Math.cosh(a[1]), Math.cos(a[0]) * Math.sinh(a[1])]
export const waveSpeed = (T: number, muKgPerM: number) => Math.sqrt(T / muKgPerM)
/**
 * String of length L driven at x = 0 with displacement A cos ωt, fixed at x = L. The damped wave
 * equation y_tt + γ y_t = v² y_xx has steady state y = Re[A sin(k(L−x))/sin(kL) e^{iωt}] with
 * k² = (ω² − iγω)/v². Returns a sampler y(x, t).
 */
export function drivenString(A: number, f: number, v: number, gamma: number, L: number) {
  const w = 2 * Math.PI * f
  const k = csqrt([(w * w) / (v * v), (-gamma * w) / (v * v)])
  const den = csin(cmul(k, [L, 0]))
  return {
    k,
    y(x: number, t: number) {
      const num = csin(cmul(k, [L - x, 0]))
      const ratio = cdiv(num, den)
      const ph: C = [Math.cos(w * t), Math.sin(w * t)]
      return A * cmul(ratio, ph)[0]
    },
    /** Amplitude envelope |y(x)|. */
    env(x: number) { const r = cdiv(csin(cmul(k, [L - x, 0])), den); return A * Math.hypot(r[0], r[1]) },
  }
}
export const harmonic = (n: number, v: number, L: number) => (n * v) / (2 * L)

/** Gaussian pulse travelling on a string with a fixed (inverting) or free end at x = L (method of images). */
export function pulse(x: number, t: number, v: number, L: number, width: number, A: number, fixed: boolean) {
  const g = (s: number) => A * Math.exp(-((s / width) ** 2))
  const s = x - v * t + width * 3
  const img = 2 * L - x - v * t + width * 3
  return g(s) + (fixed ? -1 : 1) * g(img)
}

/* ───────── Two-source interference and Doppler ───────── */
/** Ripple-tank height from coherent point sources (amplitude ∝ 1/√r for circular waves). */
export function rippleHeight(x: number, y: number, t: number, sources: [number, number][], lambda: number, f: number, phase = 0) {
  const k = (2 * Math.PI) / lambda, w = 2 * Math.PI * f
  let h = 0
  sources.forEach(([sx, sy], i) => { const r = Math.hypot(x - sx, y - sy) + 1e-3; if (r < f * lambda * t + 1e-9) h += Math.cos(k * r - w * t + (i ? phase : 0)) / Math.sqrt(r * 4 + 0.5) })
  return h
}
/** Path difference in wavelengths at a point: integer → constructive, half-integer → destructive. */
export const pathOrder = (x: number, y: number, s1: [number, number], s2: [number, number], lambda: number) => (Math.hypot(x - s1[0], y - s1[1]) - Math.hypot(x - s2[0], y - s2[1])) / lambda
/** Observed frequency: source moving at vs toward (+) the observer; observer at rest. */
export const dopplerFront = (f: number, v: number, vs: number) => (vs < v ? (f * v) / (v - vs) : Infinity)
export const dopplerBehind = (f: number, v: number, vs: number) => (f * v) / (v + vs)
export const machAngle = (v: number, vs: number) => (vs > v ? Math.asin(v / vs) : null)
export const SPEED_OF_SOUND = 343
