/** Mechanics: friction, collisions, energy on a track, projectiles with drag, gravity and orbits, machines. */

/* ───────── Newton's laws with static / kinetic friction ───────── */
export type FrictionResult = { a: number; friction: number; normal: number; regime: 'static' | 'kinetic' }
/**
 * Block on a level surface with applied horizontal force F. If at rest, static friction cancels F up
 * to μₛN; beyond that (or once moving) kinetic friction μₖN opposes the motion.
 */
export function frictionForce(F: number, v: number, m: number, muS: number, muK: number, g: number): FrictionResult {
  const N = m * g
  if (Math.abs(v) < 1e-6) {
    if (Math.abs(F) <= muS * N) return { a: 0, friction: -F, normal: N, regime: 'static' }
    const f = -Math.sign(F) * muK * N
    return { a: (F + f) / m, friction: f, normal: N, regime: 'kinetic' }
  }
  const f = -Math.sign(v) * muK * N
  return { a: (F + f) / m, friction: f, normal: N, regime: 'kinetic' }
}
/** One integration step; snaps to rest when kinetic friction would reverse the velocity. */
export function stepBlock(s: { x: number; v: number }, F: number, m: number, muS: number, muK: number, g: number, dt: number) {
  const r = frictionForce(F, s.v, m, muS, muK, g)
  let v = s.v + r.a * dt
  if (s.v !== 0 && Math.sign(v) !== Math.sign(s.v) && Math.abs(F) <= muS * m * g) v = 0
  return { x: s.x + ((s.v + v) / 2) * dt, v, ...r }
}

/* ───────── 1-D collisions ───────── */
/** Final velocities for a 1-D collision with coefficient of restitution e (momentum conserved exactly). */
export function collide1D(m1: number, m2: number, u1: number, u2: number, e: number) {
  const M = m1 + m2
  const v1 = (m1 * u1 + m2 * u2 + m2 * e * (u2 - u1)) / M
  const v2 = (m1 * u1 + m2 * u2 + m1 * e * (u1 - u2)) / M
  const p0 = m1 * u1 + m2 * u2, p1 = m1 * v1 + m2 * v2
  const ke0 = 0.5 * m1 * u1 * u1 + 0.5 * m2 * u2 * u2, ke1 = 0.5 * m1 * v1 * v1 + 0.5 * m2 * v2 * v2
  return { v1, v2, p0, p1, ke0, ke1, impulse: m2 * (v2 - u2), vcm: p0 / M }
}

/* ───────── Energy on a track ───────── */
/** Track height y(x) (m) for x ∈ [0, 10]: a release hill, a valley, a hump and a final rise. */
export const TRACKS = {
  valley: { name: 'Valley', y: (x: number) => 3 * Math.cos((Math.PI * x) / 10) + 3 },
  hills: { name: 'Hill and valley', y: (x: number) => 2.2 + 2 * Math.cos((Math.PI * x) / 5) * Math.exp(-x / 14) + 0.06 * x * x - 0.6 * x },
  ramp: { name: 'Ramp to flat', y: (x: number) => (x < 4 ? 3 * (1 - x / 4) ** 2 * 2 : 0) },
} as const
export type TrackId = keyof typeof TRACKS
/** Height scaled so the start point is at h0. */
export function trackFn(id: TrackId, h0: number) {
  const base = TRACKS[id].y
  const y0 = base(0)
  const s = y0 > 0 ? h0 / y0 : 1
  return (x: number) => base(x) * s
}
const d1 = (f: (x: number) => number, x: number) => (f(x + 1e-4) - f(x - 1e-4)) / 2e-4
const d2 = (f: (x: number) => number, x: number) => (f(x + 1e-3) - 2 * f(x) + f(x - 1e-3)) / 1e-6
/**
 * Bead on the track, generalised coordinate x. Along the arc: m s̈ = −m g sinθ − μ N sign(v), with
 * N = m (g cosθ + v² κ). Returns the new state and the friction work done.
 */
export function trackStep(s: { x: number; vx: number }, y: (x: number) => number, g: number, mu: number, dt: number) {
  const yp = d1(y, s.x), ypp = d2(y, s.x)
  const sec = Math.sqrt(1 + yp * yp)
  const v = s.vx * sec // speed along the track (signed)
  const cos = 1 / sec, sin = yp / sec
  const kappa = ypp / sec ** 3
  const N = Math.max(0, g * cos + v * v * kappa)
  const at = -g * sin - (Math.abs(v) > 1e-6 ? Math.sign(v) * mu * N : 0)
  let vNew = v + at * dt
  if (Math.abs(v) > 1e-6 && Math.sign(vNew) !== Math.sign(v) && mu > 0 && Math.abs(g * sin) <= mu * N) vNew = 0
  const vx = vNew / sec
  const x = s.x + ((s.vx + vx) / 2) * dt
  const work = Math.abs(v) > 1e-6 ? mu * N * Math.abs((v + vNew) / 2) * dt : 0
  return { x, vx, speed: Math.abs(vNew), normal: N, frictionWorkPerKg: work }
}

/* ───────── Projectile with quadratic drag ───────── */
export type ProjectileOpts = { v0: number; angleDeg: number; h0: number; g: number; mass: number; Cd: number; area?: number; rho?: number }
export function projectileAnalytic(o: ProjectileOpts) {
  const th = (o.angleDeg * Math.PI) / 180
  const vx = o.v0 * Math.cos(th), vy = o.v0 * Math.sin(th)
  const tFlight = (vy + Math.sqrt(vy * vy + 2 * o.g * o.h0)) / o.g
  return { tFlight, range: vx * tFlight, apex: o.h0 + (vy * vy) / (2 * o.g), tApex: vy / o.g }
}
/** RK4 trajectory with drag F = ½ρC_dAv²; area defaults to a 7.3 cm ball (cross-section 0.0042 m²). */
export function projectileRK4(o: ProjectileOpts, dt = 0.002) {
  const A = o.area ?? 0.0042, rho = o.rho ?? 1.225
  const k = (0.5 * rho * o.Cd * A) / o.mass
  const th = (o.angleDeg * Math.PI) / 180
  let x = 0, y = o.h0, vx = o.v0 * Math.cos(th), vy = o.v0 * Math.sin(th), t = 0
  const f = (vx: number, vy: number) => { const v = Math.hypot(vx, vy); return [-k * v * vx, -o.g - k * v * vy] }
  const pts: { t: number; x: number; y: number; vx: number; vy: number }[] = [{ t, x, y, vx, vy }]
  let apex = y
  while (t < 200) {
    const [a1x, a1y] = f(vx, vy)
    const [a2x, a2y] = f(vx + a1x * dt / 2, vy + a1y * dt / 2)
    const [a3x, a3y] = f(vx + a2x * dt / 2, vy + a2y * dt / 2)
    const [a4x, a4y] = f(vx + a3x * dt, vy + a3y * dt)
    const nx = x + dt * (vx + (dt / 6) * (a1x + a2x + a3x)) // position via RK4 on (x,v)
    const ny = y + dt * (vy + (dt / 6) * (a1y + a2y + a3y))
    const nvx = vx + (dt / 6) * (a1x + 2 * a2x + 2 * a3x + a4x)
    const nvy = vy + (dt / 6) * (a1y + 2 * a2y + 2 * a3y + a4y)
    if (ny < 0) { const fr = y / (y - ny); x += (nx - x) * fr; t += dt * fr; vx = vx + (nvx - vx) * fr; vy = vy + (nvy - vy) * fr; y = 0; pts.push({ t, x, y, vx, vy }); break }
    x = nx; y = ny; vx = nvx; vy = nvy; t += dt
    apex = Math.max(apex, y)
    if (pts.length < 4000 && Math.round(t / dt) % 5 === 0) pts.push({ t, x, y, vx, vy })
  }
  return { pts, range: x, tFlight: t, apex, impactSpeed: Math.hypot(vx, vy) }
}

/* ───────── Gravity ───────── */
export const G = 6.6743e-11
export const BODIES = [
  { id: 'mercury', name: 'Mercury', M: 3.3011e23, R: 2439.7e3, colour: '#a8a29e' },
  { id: 'venus', name: 'Venus', M: 4.8675e24, R: 6051.8e3, colour: '#fcd34d' },
  { id: 'earth', name: 'Earth', M: 5.9722e24, R: 6371.0e3, colour: '#3b82f6' },
  { id: 'moon', name: 'Moon', M: 7.342e22, R: 1737.4e3, colour: '#d4d4d8' },
  { id: 'mars', name: 'Mars', M: 6.4171e23, R: 3389.5e3, colour: '#ea580c' },
  { id: 'jupiter', name: 'Jupiter', M: 1.89813e27, R: 69911e3, colour: '#d6a46c' },
  { id: 'saturn', name: 'Saturn', M: 5.6834e26, R: 58232e3, colour: '#eab308' },
  { id: 'uranus', name: 'Uranus', M: 8.681e25, R: 25362e3, colour: '#67e8f9' },
  { id: 'neptune', name: 'Neptune', M: 1.02413e26, R: 24622e3, colour: '#2563eb' },
] as const
export type Body = (typeof BODIES)[number]
export const surfaceG = (b: { M: number; R: number }) => (G * b.M) / (b.R * b.R)
export const escapeV = (b: { M: number }, r: number) => Math.sqrt((2 * G * b.M) / r)
export const circularV = (b: { M: number }, r: number) => Math.sqrt((G * b.M) / r)
export const fallTime = (h: number, g: number) => Math.sqrt((2 * h) / g)
/** Velocity-Verlet step for a satellite (SI units, central body at the origin). */
export function orbitStep(s: { x: number; y: number; vx: number; vy: number }, GM: number, dt: number) {
  const acc = (x: number, y: number) => { const r3 = Math.hypot(x, y) ** 3; return [(-GM * x) / r3, (-GM * y) / r3] }
  const [ax, ay] = acc(s.x, s.y)
  const x = s.x + s.vx * dt + 0.5 * ax * dt * dt, y = s.y + s.vy * dt + 0.5 * ay * dt * dt
  const [bx, by] = acc(x, y)
  return { x, y, vx: s.vx + 0.5 * (ax + bx) * dt, vy: s.vy + 0.5 * (ay + by) * dt }
}
/** Orbital elements from position and velocity (2-D). */
export function orbitElements(r: number, v: number, GM: number, flightPathDeg = 0) {
  const eps = (v * v) / 2 - GM / r // specific energy
  const h = r * v * Math.cos((flightPathDeg * Math.PI) / 180)
  const e = Math.sqrt(Math.max(0, 1 + (2 * eps * h * h) / (GM * GM)))
  const a = eps < 0 ? -GM / (2 * eps) : Infinity
  const period = eps < 0 ? 2 * Math.PI * Math.sqrt(a ** 3 / GM) : Infinity
  const rp = (h * h) / GM / (1 + e), ra = e < 1 ? (h * h) / GM / (1 - e) : Infinity
  const kind = eps >= 0 ? (e > 1 + 1e-9 ? 'hyperbolic escape' : 'parabolic escape') : e < 1e-3 ? 'circular' : 'elliptical'
  return { eps, e, a, period, rp, ra, kind }
}

/* ───────── Simple machines ───────── */
export type Machine = 'lever1' | 'lever2' | 'lever3' | 'pulley' | 'incline' | 'wheel' | 'screw' | 'wedge'
export const MACHINES: Record<Machine, { name: string; dims: { key: string; label: string; unit: string; def: number; min: number; max: number; step: number }[]; vr: (d: Record<string, number>) => number; note: string }> = {
  lever1: { name: 'Lever, class 1 (fulcrum between)', dims: [{ key: 'de', label: 'Effort arm', unit: 'm', def: 1.5, min: 0.1, max: 3, step: 0.05 }, { key: 'dl', label: 'Load arm', unit: 'm', def: 0.5, min: 0.1, max: 3, step: 0.05 }], vr: (d) => d.de / d.dl, note: 'Seesaw, crowbar, scissors.' },
  lever2: { name: 'Lever, class 2 (load between)', dims: [{ key: 'de', label: 'Effort distance from fulcrum', unit: 'm', def: 1.5, min: 0.2, max: 3, step: 0.05 }, { key: 'dl', label: 'Load distance from fulcrum', unit: 'm', def: 0.4, min: 0.1, max: 2.9, step: 0.05 }], vr: (d) => d.de / Math.min(d.dl, d.de - 0.01), note: 'Wheelbarrow, nutcracker: always MA > 1.' },
  lever3: { name: 'Lever, class 3 (effort between)', dims: [{ key: 'de', label: 'Effort distance from fulcrum', unit: 'm', def: 0.4, min: 0.1, max: 2.9, step: 0.05 }, { key: 'dl', label: 'Load distance from fulcrum', unit: 'm', def: 1.5, min: 0.2, max: 3, step: 0.05 }], vr: (d) => Math.min(d.de, d.dl - 0.01) / d.dl, note: 'Tweezers, forearm: MA < 1 but gains distance and speed.' },
  pulley: { name: 'Pulley system', dims: [{ key: 'strands', label: 'Supporting rope strands', unit: '', def: 2, min: 1, max: 6, step: 1 }], vr: (d) => d.strands, note: 'Each supporting strand carries the same tension, so VR = number of strands.' },
  incline: { name: 'Inclined plane', dims: [{ key: 'L', label: 'Slope length', unit: 'm', def: 5, min: 1, max: 10, step: 0.1 }, { key: 'h', label: 'Height', unit: 'm', def: 1, min: 0.1, max: 5, step: 0.1 }], vr: (d) => d.L / Math.min(d.h, d.L), note: 'The effort acts along the slope; VR = length / height.' },
  wheel: { name: 'Wheel and axle', dims: [{ key: 'R', label: 'Wheel radius', unit: 'cm', def: 30, min: 2, max: 60, step: 1 }, { key: 'r', label: 'Axle radius', unit: 'cm', def: 5, min: 1, max: 30, step: 1 }], vr: (d) => d.R / d.r, note: 'Steering wheel, doorknob, winch.' },
  screw: { name: 'Screw jack', dims: [{ key: 'L', label: 'Handle length', unit: 'cm', def: 30, min: 5, max: 60, step: 1 }, { key: 'pitch', label: 'Pitch', unit: 'mm', def: 5, min: 1, max: 20, step: 0.5 }], vr: (d) => (2 * Math.PI * d.L * 10) / d.pitch, note: 'One turn of the handle raises the load by one pitch.' },
  wedge: { name: 'Wedge', dims: [{ key: 'len', label: 'Wedge length', unit: 'cm', def: 12, min: 2, max: 30, step: 0.5 }, { key: 't', label: 'Thickness', unit: 'cm', def: 3, min: 0.5, max: 10, step: 0.5 }], vr: (d) => d.len / d.t, note: 'Axe, knife, doorstop: a thin wedge gives a large MA.' },
}
/** Effort needed (N) for a load with efficiency η (%): MA = η·VR. */
export const effortNeeded = (load: number, vr: number, eff: number) => load / (vr * (eff / 100))
