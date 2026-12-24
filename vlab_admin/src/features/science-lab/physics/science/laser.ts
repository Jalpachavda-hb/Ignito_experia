/** Laser-optics laboratory models: Michelson interferometer, Newton's rings, Gaussian beams, Brewster angle, optical fibres. */
export const LASERS = {
  hene: { name: 'He–Ne laser 632.8 nm', nm: 632.8, w0mm: 0.24 },
  green: { name: 'DPSS green 532 nm', nm: 532.0, w0mm: 0.4 },
  diode: { name: 'Diode laser 650 nm', nm: 650.0, w0mm: 0.6 },
  sodium: { name: 'Sodium lamp 589.3 nm (D-line mean)', nm: 589.3, w0mm: 0 },
} as const
export type LaserId = keyof typeof LASERS

/* ───── Michelson interferometer ───── */
/** Circular fringes from a path difference Δ (m) at viewing angle θ: I ∝ cos²(π·Δ·cos θ/λ). */
export const michelsonI = (delta: number, thetaRad: number, lambda: number) => Math.cos((Math.PI * delta * Math.cos(thetaRad)) / lambda) ** 2
/** Extra optical path from a glass plate (thickness t, index n) rotated by i from normal incidence (double pass). */
export const plateOPD = (t: number, n: number, iRad: number) => 2 * t * (Math.sqrt(n * n - Math.sin(iRad) ** 2) - Math.cos(iRad) - (n - 1))
/** Invert the fringe count N at angle i to obtain n (exact relation solved for n). */
export function plateIndexFromFringes(N: number, lambda: number, t: number, iRad: number) {
  // N λ = 2t[√(n² − sin²i) − cos i − n + 1]; solve for n by bisection.
  let lo = 1.0, hi = 2.5
  const f = (n: number) => plateOPD(t, n, iRad) - N * lambda
  if (f(lo) > 0 || f(hi) < 0) return null
  for (let k = 0; k < 80; k++) { const m = (lo + hi) / 2; if (f(m) > 0) hi = m; else lo = m }
  return (lo + hi) / 2
}
/** Approximate classroom formula: n = (2t − Nλ)(1 − cos i) / (2t(1 − cos i) − Nλ). */
export const plateIndexApprox = (N: number, lambda: number, t: number, iRad: number) => ((2 * t - N * lambda) * (1 - Math.cos(iRad))) / (2 * t * (1 - Math.cos(iRad)) - N * lambda)

/* ───── Newton's rings ───── */
export const RING_LIQUIDS = {
  air: { name: 'Air film', n: 1.0003 },
  water: { name: 'Water', n: 1.333 },
  kerosene: { name: 'Kerosene', n: 1.39 },
  glycerine: { name: 'Glycerine', n: 1.473 },
  paraffin: { name: 'Liquid paraffin', n: 1.48 },
} as const
export type RingLiquidId = keyof typeof RING_LIQUIDS
/** Film thickness under a plano-convex lens of radius R at radius r: t = r²/(2R). */
export const filmT = (r: number, R: number) => (r * r) / (2 * R)
/** Reflected intensity with the π phase change at the lower surface: I ∝ sin²(2πμt/λ) (dark centre). */
export const ringsI = (r: number, R: number, mu: number, lambda: number) => Math.sin((2 * Math.PI * mu * filmT(r, R)) / lambda) ** 2
/** Radius of the n-th dark ring: r_n = √(nλR/μ). */
export const darkRing = (n: number, R: number, mu: number, lambda: number) => Math.sqrt((n * lambda * R) / mu)

/* ───── Gaussian beam ───── */
export const rayleigh = (w0: number, lambda: number, M2 = 1) => (Math.PI * w0 * w0) / (M2 * lambda)
export const beamW = (z: number, w0: number, lambda: number, M2 = 1) => w0 * Math.sqrt(1 + (z / rayleigh(w0, lambda, M2)) ** 2)
export const halfDivergence = (w0: number, lambda: number, M2 = 1) => (M2 * lambda) / (Math.PI * w0)
/** Waist produced by a thin lens of focal length f from a collimated beam of radius w: w₀′ = M²λf/(πw). */
export const focusedWaist = (w: number, f: number, lambda: number, M2 = 1) => (M2 * lambda * f) / (Math.PI * w)
/** Gaussian intensity profile: I(r) = exp(−2r²/w²). */
export const gaussI = (r: number, w: number) => Math.exp((-2 * r * r) / (w * w))

/* ───── Fresnel and Brewster ───── */
export function fresnelRT(n1: number, n2: number, thetaI: number) {
  const s = (n1 / n2) * Math.sin(thetaI)
  if (s >= 1) return { Rs: 1, Rp: 1, thetaT: null as number | null }
  const tt = Math.asin(s)
  const ci = Math.cos(thetaI), ct = Math.cos(tt)
  const rs = (n1 * ci - n2 * ct) / (n1 * ci + n2 * ct)
  const rp = (n2 * ci - n1 * ct) / (n2 * ci + n1 * ct)
  return { Rs: rs * rs, Rp: rp * rp, thetaT: tt }
}
export const brewster = (n1: number, n2: number) => Math.atan(n2 / n1)
export const GLASSES = {
  bk7: { name: 'BK7 crown glass', n: 1.5151 },
  flint: { name: 'Dense flint SF11', n: 1.7786 },
  fused: { name: 'Fused silica', n: 1.457 },
  acrylic: { name: 'Acrylic (PMMA)', n: 1.489 },
  water: { name: 'Water surface', n: 1.332 },
} as const
export type GlassId = keyof typeof GLASSES

/* ───── Optical fibre ───── */
export const FIBRES = {
  silica: { name: 'Step-index silica (multimode)', n1: 1.4682, n2: 1.4629, core: 50e-6 },
  highNA: { name: 'High-NA silica', n1: 1.48, n2: 1.46, core: 200e-6 },
  pmma: { name: 'Plastic POF (PMMA)', n1: 1.492, n2: 1.402, core: 980e-6 },
} as const
export type FibreId = keyof typeof FIBRES
export const numericalAperture = (n1: number, n2: number, n0 = 1) => Math.sqrt(n1 * n1 - n2 * n2) / n0
export const acceptanceAngle = (NA: number) => Math.asin(Math.min(1, NA))
/** NA measured from the output spot: NA = sin θ = r/√(r² + z²). */
export const naFromSpot = (r: number, z: number) => r / Math.hypot(r, z)
/** Number of guided modes (step-index): V = 2πa·NA/λ, M ≈ V²/2. */
export const vNumber = (a: number, NA: number, lambda: number) => (2 * Math.PI * a * NA) / lambda
