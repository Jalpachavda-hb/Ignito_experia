/** University mechanics laboratory models: flywheel, torsion pendulum in liquids, ballistic pendulum, Newton's cradle. SI units. */

/* ───── Flywheel ───── */
/**
 * A mass m hangs from a cord wound n₁ times on an axle of radius r. While the mass falls, (I + mr²)α = mgr − τ_f.
 * After the cord detaches, the wheel decelerates under the friction torque τ_f alone.
 */
export const flywheelAlpha = (I: number, m: number, r: number, tauF: number, g = 9.81) => Math.max(0, (m * g * r - tauF) / (I + m * r * r))
/** Classical result: I = [n₂/(n₁+n₂)]·m(2gh/ω² − r²), where h = 2πr·n₁ and ω is the speed at detachment. */
export const flywheelIFromRun = (m: number, r: number, n1: number, n2: number, omega: number, g = 9.81) => {
  const h = 2 * Math.PI * r * n1
  return (n2 / (n1 + n2)) * m * ((2 * g * h) / (omega * omega) - r * r)
}
/** Disc flywheel: I = ½MR². */
export const discI = (M: number, R: number) => 0.5 * M * R * R

/* ───── Torsion pendulum in liquids ───── */
export const TORSION_LIQUIDS = {
  air: { name: 'Air', eta: 1.81e-5, rho: 1.2 },
  water: { name: 'Water', eta: 1.0e-3, rho: 998 },
  kerosene: { name: 'Kerosene', eta: 1.64e-3, rho: 810 },
  castor: { name: 'Castor oil', eta: 0.985, rho: 961 },
  glycerine: { name: 'Glycerine', eta: 1.41, rho: 1260 },
} as const
export type TorsionLiquidId = keyof typeof TORSION_LIQUIDS
/** Torsion constant of a wire: C = πηr⁴/(2l) (η is the rigidity modulus). */
export const torsionC = (rigidity: number, rWire: number, l: number) => (Math.PI * rigidity * rWire ** 4) / (2 * l)
/**
 * Damping coefficient of a thin disc (radius R) twisting in a liquid. For a thin boundary layer
 * (δ = √(2ν/ω) ≪ R), each face exerts a torque −(πR⁴/2)·(η/δ)·θ̇ = −(πR⁴/2)·√(ρηω/2)·θ̇. If the wall gap is thinner
 * than δ (Couette limit), the torque is −(πR⁴/2)·(η/gap)·θ̇ per face instead.
 */
export function discDamping(R: number, eta: number, rho: number, omega: number, gap = 0.01) {
  const stokes = Math.PI * R ** 4 * Math.sqrt((rho * eta * omega) / 2)
  const couette = Math.PI * R ** 4 * (eta / gap)
  // Shear happens across the thinner of the two layers (δ or the wall gap), so the torque is the larger of the two estimates.
  return Math.max(stokes, couette)
}

/* ───── Ballistic pendulum ───── */
export function ballistic(m: number, M: number, v: number, L: number, g = 9.81) {
  const V = (m * v) / (m + M)
  const h = (V * V) / (2 * g)
  const cos = 1 - h / L
  const theta = cos <= -1 ? Math.PI : Math.acos(Math.max(-1, cos))
  return { V, h, theta, keLossFrac: M / (m + M), over: h > 2 * L }
}
/** Muzzle speed recovered from the measured swing angle: v = (m+M)/m · √(2gL(1 − cos θ)). */
export const ballisticSpeed = (m: number, M: number, L: number, theta: number, g = 9.81) => ((m + M) / m) * Math.sqrt(2 * g * L * (1 - Math.cos(theta)))
/** Spring launcher (ideal): v = x√(k/m). */
export const springLaunch = (k: number, x: number, m: number) => x * Math.sqrt(k / m)

/* ───── Newton's cradle (pendulums with sequential impulses) ───── */
export type Cradle = { x: number[]; v: number[] } // horizontal bob offsets from their rest positions (m) and velocities (m/s)
/**
 * Advances a row of identical pendulums (length L, ball radius rb, spacing 2rb + gap) by dt. Contacts are
 * resolved by sequential pairwise impulses with restitution e (Gauss–Seidel), which reproduces the familiar
 * "k balls out" behaviour for a nearly touching row.
 */
export function cradleStep(c: Cradle, dt: number, o: { L: number; rb: number; gap: number; e: number; g?: number; air?: number }) {
  const g = o.g ?? 9.81, n = c.x.length
  for (let i = 0; i < n; i++) {
    // Exact pendulum restoring force on a circular arc, written for the horizontal offset (amplitudes are small).
    const s = Math.max(-0.99, Math.min(0.99, c.x[i] / o.L))
    const a = (-g * s) * Math.sqrt(1 - s * s) - (o.air ?? 0.02) * c.v[i]
    c.v[i] += a * dt
    c.x[i] += c.v[i] * dt
  }
  for (let it = 0; it < 4 * n; it++) {
    let any = false
    for (let i = 0; i < n - 1; i++) {
      const sep = (c.x[i + 1] - c.x[i]) + o.gap // distance between surfaces
      const approach = c.v[i] - c.v[i + 1]
      if (sep <= 0 && approach > 0) {
        const J = ((1 + o.e) * approach) / 2 // equal masses
        c.v[i] -= J; c.v[i + 1] += J
        any = true
      }
      if (sep < 0) { const push = -sep / 2; c.x[i] -= push; c.x[i + 1] += push }
    }
    if (!any) break
  }
}
