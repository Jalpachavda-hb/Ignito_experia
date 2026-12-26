/** Geometrical optics: thin lenses and mirrors, Snell's law, Fresnel, Cauchy dispersion, prisms, rainbows. */

export type OpticKind = 'convex-lens' | 'concave-lens' | 'concave-mirror' | 'convex-mirror' | 'plane-mirror'
/** Signed focal length for the element (real-is-positive convention, distances in cm). */
export const signedF = (kind: OpticKind, f: number) => (kind === 'convex-lens' || kind === 'concave-mirror' ? Math.abs(f) : kind === 'plane-mirror' ? Infinity : -Math.abs(f))

/**
 * Image for object distance u > 0. Real-is-positive: 1/f = 1/u + 1/v, m = −v/u. v > 0 is a real image
 * (behind a lens / in front of a mirror), v < 0 virtual.
 */
export function image(kind: OpticKind, f: number, u: number) {
  const F = signedF(kind, f)
  if (!Number.isFinite(F)) return { v: -u, m: 1, real: false, upright: true, atInfinity: false }
  const d = 1 / F - 1 / u
  if (Math.abs(d) < 1e-9) return { v: Infinity, m: Infinity, real: true, upright: false, atInfinity: true }
  const v = 1 / d
  const m = -v / u
  return { v, m, real: v > 0, upright: m > 0, atInfinity: false }
}
export const power = (fCm: number) => 100 / fCm
export function describeImage(kind: OpticKind, f: number, u: number) {
  const im = image(kind, f, u)
  if (im.atInfinity) return 'Image at infinity (object at the focal point)'
  const size = Math.abs(im.m) > 1.0001 ? 'magnified' : Math.abs(im.m) < 0.9999 ? 'diminished' : 'same size'
  return `${im.real ? 'Real' : 'Virtual'}, ${im.upright ? 'upright' : 'inverted'}, ${size}`
}

/* ───────── Human eye and instruments ───────── */
export const EYE = { retina: 2.4, nearPoint: 25, farPoint: Infinity } // cm (lens–retina distance)
/** Focal length the eye lens needs to focus an object at u (cm) on the retina. */
export const eyeFocal = (u: number) => 1 / (1 / u + 1 / EYE.retina)
/** Corrective lens (dioptres) to move a defective near or far point to the normal one. */
export function correction(defect: 'myopia' | 'hypermetropia', pointCm: number) {
  if (defect === 'myopia') return { f: -pointCm, P: -100 / pointCm } // diverging: image of ∞ at far point
  const f = 1 / (1 / 25 - 1 / pointCm) // object at 25 cm → virtual image at the near point
  return { f, P: 100 / f }
}
export const magnifierM = (f: number) => 25 / f + 1 // image at the near point
export const telescopeM = (fo: number, fe: number) => fo / fe
export const microscopeM = (fo: number, fe: number, tube = 16) => (tube / fo) * (25 / fe)

/* ───────── Refraction ───────── */
export const deg = (r: number) => (r * 180) / Math.PI
export const rad = (d: number) => (d * Math.PI) / 180
/** Refraction angle (rad) or null for total internal reflection. */
export function snell(n1: number, n2: number, theta: number) {
  const s = (n1 / n2) * Math.sin(theta)
  return Math.abs(s) > 1 ? null : Math.asin(s)
}
export const criticalAngle = (n1: number, n2: number) => (n1 > n2 ? Math.asin(n2 / n1) : null)
/** Unpolarised Fresnel reflectance. */
export function fresnel(n1: number, n2: number, theta: number) {
  const t = snell(n1, n2, theta)
  if (t == null) return 1
  const ci = Math.cos(theta), ct = Math.cos(t)
  const rs = ((n1 * ci - n2 * ct) / (n1 * ci + n2 * ct)) ** 2
  const rp = ((n1 * ct - n2 * ci) / (n1 * ct + n2 * ci)) ** 2
  return (rs + rp) / 2
}
/** Two-term Cauchy fits (λ in µm): BK7 crown glass, water, flint glass, acrylic. */
export const MEDIA = {
  air: { name: 'Air', A: 1.000293, B: 0 },
  water: { name: 'Water', A: 1.32508, B: 0.00295 },
  acrylic: { name: 'Acrylic', A: 1.4767, B: 0.0042 },
  bk7: { name: 'Crown glass (BK7)', A: 1.5045, B: 0.00424 },
  flint: { name: 'Dense flint glass', A: 1.5814, B: 0.01276 },
  diamond: { name: 'Diamond', A: 2.3807, B: 0.0119 },
} as const
export type MediumId = keyof typeof MEDIA
export const nAt = (m: MediumId, nm: number) => MEDIA[m].A + MEDIA[m].B / (nm / 1000) ** 2

/** Ray through a prism (apex A, rad) at incidence i (rad): deviation, exit angle, or TIR at the second face. */
export function prism(n: number, A: number, i: number) {
  const r1 = snell(1, n, i)!
  const r2 = A - r1
  const e = snell(n, 1, r2)
  if (e == null) return { r1, r2, e: null, deviation: null }
  return { r1, r2, e, deviation: i + e - A }
}
export const minDeviation = (n: number, A: number) => 2 * Math.asin(n * Math.sin(A / 2)) - A
/** Primary rainbow: deviation D = 180° + 2i − 4r is minimum where cos² i = (n² − 1)/3. Returns the rainbow angle 180° − D_min. */
export function rainbowAngle(n: number) {
  const i = Math.acos(Math.sqrt((n * n - 1) / 3))
  const r = Math.asin(Math.sin(i) / n)
  return deg(4 * r - 2 * i)
}
/** Secondary rainbow: D = 360° + 2i − 6r, minimum where cos² i = (n² − 1)/8; angle = D_min − 180°. */
export function secondaryRainbowAngle(n: number) {
  const i = Math.acos(Math.sqrt((n * n - 1) / 8))
  const r = Math.asin(Math.sin(i) / n)
  return deg(Math.PI + 2 * i - 6 * r)
}
