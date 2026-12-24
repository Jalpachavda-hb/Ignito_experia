/** Electrostatics, magnetostatics and induction (SI units). */
export const K_E = 8.9875517923e9
export const MU0 = 1.25663706212e-6
export type Charge = { x: number; y: number; q: number } // q in µC, positions in m

/** Field (N/C) and potential (V) at (x, y) from point charges (2-D slice through 3-D charges). */
export function fieldAt(charges: Charge[], x: number, y: number) {
  let ex = 0, ey = 0, V = 0
  for (const c of charges) {
    const dx = x - c.x, dy = y - c.y
    const r2 = dx * dx + dy * dy + 1e-8, r = Math.sqrt(r2)
    const q = c.q * 1e-6
    const E = (K_E * q) / r2
    ex += (E * dx) / r; ey += (E * dy) / r
    V += (K_E * q) / r
  }
  return { ex, ey, E: Math.hypot(ex, ey), V }
}
export const coulomb = (q1uC: number, q2uC: number, r: number) => (K_E * q1uC * 1e-6 * q2uC * 1e-6) / (r * r)

/** Trace a field line from (x, y) along +E (dir = 1) or −E (dir = −1) with RK2 in fixed arc steps. */
export function traceLine(field: (x: number, y: number) => [number, number], x: number, y: number, dir: 1 | -1, step: number, maxSteps: number, stop: (x: number, y: number) => boolean) {
  const pts: [number, number][] = [[x, y]]
  for (let i = 0; i < maxSteps; i++) {
    const [ax, ay] = field(x, y); const a = Math.hypot(ax, ay); if (a < 1e-12) break
    const mx = x + (dir * step * ax) / a / 2, my = y + (dir * step * ay) / a / 2
    const [bx, by] = field(mx, my); const b = Math.hypot(bx, by); if (b < 1e-12) break
    x += (dir * step * bx) / b; y += (dir * step * by) / b
    pts.push([x, y])
    if (stop(x, y)) break
  }
  return pts
}

/* ───────── Magnetism ───────── */
/**
 * Bar magnet as two magnetic poles ±q_m separated by length L (Gilbert model), axis along x.
 * B = (μ₀/4π) q_m r̂ / r² from each pole. Pole strength q_m = m / L (A·m).
 */
export function barMagnetB(cx: number, cy: number, L: number, m: number, x: number, y: number, angle = 0) {
  const qm = m / L
  const ca = Math.cos(angle), sa = Math.sin(angle)
  const poles: [number, number, number][] = [[cx + (ca * L) / 2, cy + (sa * L) / 2, qm], [cx - (ca * L) / 2, cy - (sa * L) / 2, -qm]]
  let bx = 0, by = 0
  for (const [px, py, q] of poles) {
    const dx = x - px, dy = y - py, r2 = dx * dx + dy * dy + 1e-6, r = Math.sqrt(r2)
    const B = ((MU0 / (4 * Math.PI)) * q) / r2
    bx += (B * dx) / r; by += (B * dy) / r
  }
  return [bx, by] as [number, number]
}
/** Long straight wire: B = μ₀I / (2πr). */
export const wireB = (I: number, r: number) => (MU0 * I) / (2 * Math.PI * r)
/** On-axis field of a finite solenoid (length ℓ, radius a, N turns) at axial position z from its centre. */
export function solenoidAxisB(N: number, I: number, ell: number, a: number, z: number) {
  const n = N / ell
  const z1 = z + ell / 2, z2 = z - ell / 2
  return ((MU0 * n * I) / 2) * (z1 / Math.hypot(z1, a) - z2 / Math.hypot(z2, a))
}
export const idealSolenoidB = (N: number, I: number, ell: number) => (MU0 * N * I) / ell
/** Field of a single circular loop (radius a, current I) at (ρ, z) via Biot–Savart (numerical, 2-D meridian). */
export function loopB(a: number, I: number, rho: number, z: number, segs = 72) {
  let Br = 0, Bz = 0
  for (let i = 0; i < segs; i++) {
    const ph = ((i + 0.5) / segs) * 2 * Math.PI
    const dl = (2 * Math.PI * a) / segs
    // Source element at (a cos φ, a sin φ, 0), direction (−sin φ, cos φ, 0); field point (ρ, 0, z).
    const rx = rho - a * Math.cos(ph), ry = -a * Math.sin(ph), rz = z
    const r3 = Math.hypot(rx, ry, rz) ** 3 + 1e-12
    const lx = -Math.sin(ph) * dl, ly = Math.cos(ph) * dl
    // dl × r
    const cx = ly * rz, cz = lx * ry - ly * rx
    Br += cx / r3; Bz += cz / r3
  }
  const k = (MU0 * I) / (4 * Math.PI)
  return [k * Br, k * Bz] as [number, number]
}

/* ───────── Induction ───────── */
/** Flux through one coil turn (radius a) from a magnetic dipole m on the axis at distance z: Φ = μ₀ m a² / (2(a² + z²)^{3/2}). */
export const dipoleFlux = (m: number, a: number, z: number) => (MU0 * m * a * a) / (2 * (a * a + z * z) ** 1.5)
/** EMF for a magnet moving at speed v along the axis: ε = −N dΦ/dt = −N (dΦ/dz) v. */
export function dipoleEmf(N: number, m: number, a: number, z: number, v: number) {
  const dPhi = (-3 * MU0 * m * a * a * z) / (2 * (a * a + z * z) ** 2.5)
  return -N * dPhi * v
}
/** AC generator: ε = N B A ω sin(ωt). */
export const generatorEmf = (N: number, B: number, A: number, w: number, t: number) => N * B * A * w * Math.sin(w * t)
/** Ideal transformer. */
export const transformer = (Vp: number, Np: number, Ns: number, load: number) => { const Vs = (Vp * Ns) / Np; const Is = Vs / load; return { Vs, Is, Ip: (Is * Ns) / Np, P: Vs * Is } }
/** DC motor torque on an N-turn rectangular coil (commutated): τ = N B I A |sin θ|. */
export const motorTorque = (N: number, B: number, I: number, A: number, theta: number) => N * B * I * A * Math.abs(Math.sin(theta))
