/**
 * Hydrogen-like orbitals ψ = R_nl(r) · Y_lm(θ,φ) with real spherical harmonics, and Monte Carlo
 * samples drawn from |ψ|². Lengths are in Bohr radii (a₀).
 */
export type OrbitalId = { n: number; l: number; key: string; label: string }

/** Real angular parts as Cartesian polynomials divided by r^l (normalisation constants omitted: shapes only). */
const ANGULAR: Record<string, { l: number; label: string; f: (x: number, y: number, z: number, r: number) => number }> = {
  s: { l: 0, label: 's', f: () => 1 },
  px: { l: 1, label: 'pₓ', f: (x, _y, _z, r) => x / r },
  py: { l: 1, label: 'p_y', f: (_x, y, _z, r) => y / r },
  pz: { l: 1, label: 'p_z', f: (_x, _y, z, r) => z / r },
  dz2: { l: 2, label: 'd_z²', f: (_x, _y, z, r) => (3 * z * z - r * r) / (2 * Math.sqrt(3) * r * r) },
  dxz: { l: 2, label: 'd_xz', f: (x, _y, z, r) => (x * z) / (r * r) },
  dyz: { l: 2, label: 'd_yz', f: (_x, y, z, r) => (y * z) / (r * r) },
  dxy: { l: 2, label: 'd_xy', f: (x, y, _z, r) => (x * y) / (r * r) },
  dx2y2: { l: 2, label: 'd_x²−y²', f: (x, y, _z, r) => (x * x - y * y) / (2 * r * r) },
  fz3: { l: 3, label: 'f_z³', f: (_x, _y, z, r) => (z * (5 * z * z - 3 * r * r)) / r ** 3 },
  fxz2: { l: 3, label: 'f_xz²', f: (x, _y, z, r) => (x * (5 * z * z - r * r)) / r ** 3 },
  fyz2: { l: 3, label: 'f_yz²', f: (_x, y, z, r) => (y * (5 * z * z - r * r)) / r ** 3 },
  fxyz: { l: 3, label: 'f_xyz', f: (x, y, z, r) => (x * y * z) / r ** 3 },
  fzx2y2: { l: 3, label: 'f_z(x²−y²)', f: (x, y, z, r) => (z * (x * x - y * y)) / r ** 3 },
  fxx23y2: { l: 3, label: 'f_x(x²−3y²)', f: (x, y, _z, r) => (x * (x * x - 3 * y * y)) / r ** 3 },
  fy3x2y2: { l: 3, label: 'f_y(3x²−y²)', f: (x, y, _z, r) => (y * (3 * x * x - y * y)) / r ** 3 },
}

export function orbitalsFor(n: number): OrbitalId[] {
  return Object.entries(ANGULAR).filter(([, a]) => a.l < n).map(([key, a]) => ({ n, l: a.l, key, label: `${n}${a.label}` }))
}

/** Generalised Laguerre polynomial L_k^α(x) by recurrence. */
export function laguerre(k: number, alpha: number, x: number): number {
  if (k === 0) return 1
  let l0 = 1, l1 = 1 + alpha - x
  for (let i = 1; i < k; i++) { const l2 = ((2 * i + 1 + alpha - x) * l1 - (i + alpha) * l0) / (i + 1); l0 = l1; l1 = l2 }
  return l1
}

/** Radial function R_nl(r), unnormalised (shape and nodes exact). r in a₀. */
export function radial(n: number, l: number, r: number, Z = 1): number {
  const rho = (2 * Z * r) / n
  return rho ** l * Math.exp(-rho / 2) * laguerre(n - l - 1, 2 * l + 1, rho)
}

export function psi(n: number, key: string, x: number, y: number, z: number, Z = 1): number {
  const a = ANGULAR[key]
  const r = Math.hypot(x, y, z) || 1e-9
  return radial(n, a.l, r, Z) * a.f(x, y, z, r)
}

/** Radius (a₀) enclosing essentially all of the density, used for the sampling box. */
export const extent = (n: number, Z = 1) => (n * n * 2.6 + 4 * n) / Z

/** Most probable radius from the radial distribution P(r) = r² R², found numerically. */
export function mostProbableRadius(n: number, l: number, Z = 1): number {
  let best = 0, br = 0
  const R = extent(n, Z)
  for (let i = 1; i <= 4000; i++) {
    const r = (i / 4000) * R
    const p = r * r * radial(n, l, r, Z) ** 2
    if (p > best) { best = p; br = r }
  }
  return br
}

/** Number of sign changes of R_nl on (0, ∞): equals the radial node count n − l − 1. */
export function countRadialNodes(n: number, l: number): number {
  let nodes = 0, prev = radial(n, l, 1e-3)
  const R = extent(n) * 1.5
  for (let i = 1; i <= 20000; i++) {
    const v = radial(n, l, (i / 20000) * R)
    if (Math.sign(v) !== Math.sign(prev) && v !== 0) nodes++
    if (v !== 0) prev = v
  }
  return nodes
}

/** Deterministic PRNG so the same orbital always shows the same cloud (mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}

/**
 * Exact sampling of |ψ|² = R²(r)·A²(θ,φ): r is drawn from the radial distribution r²R² by inverse
 * CDF, the direction by rejection against the angular factor. Returns positions (a₀) and the sign of
 * ψ at each point. Optional `slab` keeps only |z| < slab (cross-section).
 */
export function sampleOrbital(n: number, key: string, count: number, Z = 1, seed = 1, slab?: number): { positions: Float32Array; signs: Int8Array } {
  const a = ANGULAR[key]
  const R = extent(n, Z)
  const rand = rng(seed * 7919 + n * 131 + key.length * 17 + a.l)
  const BINS = 4000
  const cdf = new Float64Array(BINS + 1)
  for (let i = 1; i <= BINS; i++) { const r = ((i - 0.5) / BINS) * R; cdf[i] = cdf[i - 1] + r * r * radial(n, a.l, r, Z) ** 2 }
  const total = cdf[BINS]
  let amax = 0
  for (let i = 0; i < 20000; i++) {
    const u = rand() * 2 - 1, ph = rand() * 2 * Math.PI, s = Math.sqrt(1 - u * u)
    amax = Math.max(amax, a.f(s * Math.cos(ph), s * Math.sin(ph), u, 1) ** 2)
  }
  amax = amax * 1.05 || 1
  const positions = new Float32Array(count * 3), signs = new Int8Array(count)
  let k = 0, guard = 0
  while (k < count && guard < count * 400) {
    guard++
    const target = rand() * total
    let lo = 0, hi = BINS
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (cdf[mid] < target) lo = mid; else hi = mid }
    const r = ((lo + rand()) / BINS) * R
    const u = rand() * 2 - 1, ph = rand() * 2 * Math.PI, s = Math.sqrt(1 - u * u)
    const dx = s * Math.cos(ph), dy = s * Math.sin(ph), dz = u
    const ang = a.f(dx, dy, dz, 1)
    if (rand() * amax >= ang * ang) continue
    const x = dx * r, y = dy * r, z = dz * r
    if (slab != null && Math.abs(z) > slab) continue
    positions.set([x, y, z], k * 3)
    signs[k] = ang * radial(n, a.l, r, Z) >= 0 ? 1 : -1
    k++
  }
  return { positions: positions.subarray(0, k * 3), signs: signs.subarray(0, k) }
}

export const angularNodes = (key: string) => ANGULAR[key].l
export const orbitalLabel = (n: number, key: string) => `${n}${ANGULAR[key].label}`
