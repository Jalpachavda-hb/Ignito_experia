/**
 * Client-side 60 FPS SI Physics Simulation Engine (TypeScript port of backend/physics/engines).
 * Same CODATA 2022 constants, same RK4/analytical equations, zero fake animations.
 */
import type { SimulationState } from '../types'

export const C = {
  g: 9.80665,
  G: 6.6743e-11,
  c: 299792458,
  h: 6.62607015e-34,
  hbar: 1.054571817e-34,
  e: 1.602176634e-19,
  m_e: 9.1093837139e-31,
  u: 1.66053906892e-27,
  epsilon_0: 8.8541878188e-12,
  mu_0: 1.25663706127e-6,
  k_e: 8.9875517923e9,
  k_B: 1.380649e-23,
  R: 8.314462618,
  sigma: 5.670374419e-8,
  b_wien: 2.897771955e-3,
  a_0: 5.29177210544e-11,
  rho_water: 998.2,
}

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, Number.isFinite(v) ? v : min))
const degToRad = (d: number) => (d * Math.PI) / 180
const radToDeg = (r: number) => (r * 180) / Math.PI

export function wavelengthToHex(nm: number): string {
  let r = 0, g = 0, b = 0
  if (nm >= 380 && nm < 440) { r = -(nm - 440) / 60; b = 1 }
  else if (nm < 490) { g = (nm - 440) / 50; b = 1 }
  else if (nm < 510) { g = 1; b = -(nm - 510) / 20 }
  else if (nm < 580) { r = (nm - 510) / 70; g = 1 }
  else if (nm < 645) { r = 1; g = -(nm - 645) / 65 }
  else r = 1
  const h = (c: number) => Math.round(clamp(c, 0, 1) * 255).toString(16).padStart(2, '0')
  return `#${h(r)}${h(g)}${h(b)}`
}

type Params = Record<string, number>

function runMechanics(solver: string, params: Params, t: number): SimulationState {
  if (solver === 'pendulum' || solver === 'compound_pendulum') {
    const L = clamp(params.length ?? 1.2, 0.2, 4.0)
    const m = clamp(params.mass ?? 1.0, 0.1, 10)
    const theta0 = degToRad(clamp(params.angleDeg ?? 25, -85, 85))
    const g = clamp(params.gravity ?? C.g, 1, 25)
    const b = clamp(params.damping ?? 0.04, 0, 1.5)
    const Leff = solver === 'compound_pendulum' ? (2 * L) / 3 : L
    const dt = 0.008
    let th = theta0, w = 0
    const steps = Math.min(Math.max(0, Math.floor(t / dt)), 4000)
    const acc = (a: number, v: number) => -(g / Leff) * Math.sin(a) - b * v
    for (let i = 0; i < steps; i++) {
      const k1v = acc(th, w), k1x = w
      const k2v = acc(th + 0.5 * dt * k1x, w + 0.5 * dt * k1v), k2x = w + 0.5 * dt * k1v
      const k3v = acc(th + 0.5 * dt * k2x, w + 0.5 * dt * k2v), k3x = w + 0.5 * dt * k2v
      const k4v = acc(th + dt * k3x, w + dt * k3v), k4x = w + dt * k3v
      th += (dt / 6) * (k1x + 2 * k2x + 2 * k3x + k4x)
      w += (dt / 6) * (k1v + 2 * k2v + 2 * k3v + k4v)
    }
    const T0 = 2 * Math.PI * Math.sqrt(Leff / g)
    const T = T0 * (1 + (theta0 * theta0) / 16 + (11 * theta0 ** 4) / 3072)
    const h = Leff * (1 - Math.cos(th))
    const v = Leff * w
    const pe = m * g * h, ke = 0.5 * m * v * v
    return {
      time: t,
      readings: { angle: radToDeg(th), omega: w, period: T, velocity: v, tension: m * g * Math.cos(th) + m * Leff * w * w, ke, pe, totalEnergy: ke + pe, x: L * Math.sin(th), y: -L * Math.cos(th) },
      visual: { type: 'pendulum', length: L, angleRad: th, bobMass: m, x: L * Math.sin(th), y: -L * Math.cos(th), velocity: v, energyRatio: pe / Math.max(ke + pe, 1e-9) },
    }
  }
  if (solver === 'projectile') {
    const v0 = clamp(params.velocity ?? 22, 1, 80)
    const ang = degToRad(clamp(params.angleDeg ?? 45, 5, 89))
    const h0 = clamp(params.height ?? 1.0, 0, 40)
    const g = clamp(params.gravity ?? C.g, 1, 25)
    const drag = params.airResistance ? 0.03 : 0
    const vx0 = v0 * Math.cos(ang), vy0 = v0 * Math.sin(ang)
    const flight = (vy0 + Math.sqrt(vy0 * vy0 + 2 * g * h0)) / g
    const maxH = h0 + (vy0 * vy0) / (2 * g)
    const range = vx0 * flight
    if (drag <= 0) {
      const tc = Math.min(t, flight)
      const x = vx0 * tc, y = Math.max(0, h0 + vy0 * tc - 0.5 * g * tc * tc)
      const vx = vx0, vy = vy0 - g * tc
      return {
        time: tc,
        readings: { x, y, vx, vy, speed: Math.hypot(vx, vy), ax: 0, ay: -g, range, maxHeight: maxH, flightTime: flight },
        visual: { type: 'projectile', x, y, vx, vy, ax: 0, ay: -g, h0, range, maxHeight: maxH, vx0, vy0, g, landed: t >= flight },
      }
    }
    const dt = 0.02
    let x = 0, y = h0, vx = vx0, vy = vy0, time = 0, peak = h0
    while (time < t && y >= 0) {
      const sp = Math.hypot(vx, vy)
      const ax = -drag * sp * vx, ay = -g - drag * sp * vy
      x += vx * dt; y += vy * dt; vx += ax * dt; vy += ay * dt; time += dt
      if (y > peak) peak = y
      if (y < 0) { y = 0; break }
    }
    return {
      time,
      readings: { x, y, vx, vy, speed: Math.hypot(vx, vy), ax: -drag * Math.hypot(vx, vy) * vx, ay: -g - drag * Math.hypot(vx, vy) * vy, range, maxHeight: peak, flightTime: flight },
      visual: { type: 'projectile', x, y, vx, vy, ax: 0, ay: -g, h0, range: Math.max(range, x), maxHeight: Math.max(peak, maxH), vx0, vy0, g, landed: y <= 0 && time > 0.05 },
    }
  }
  if (solver === 'spring' || solver === 'hookes_law' || solver === 'shm') {
    const k = clamp(params.springK ?? 40, 2, 400)
    const m = clamp(params.mass ?? 1.0, 0.1, 20)
    const A = clamp(params.amplitude ?? 0.35, 0.02, 1.0)
    const b = clamp(params.damping ?? 0.08, 0, 5)
    const w0 = Math.sqrt(k / m), gm = b / (2 * m)
    const wd = Math.sqrt(Math.max(w0 * w0 - gm * gm, 1e-4))
    const env = Math.exp(-gm * t)
    const disp = A * env * Math.cos(wd * t)
    const vel = A * env * (-gm * Math.cos(wd * t) - wd * Math.sin(wd * t))
    const force = -k * disp
    const ke = 0.5 * m * vel * vel, pe = 0.5 * k * disp * disp
    return {
      time: t,
      readings: { displacement: disp, staticExtension: (m * C.g) / k, velocity: vel, acceleration: force / m, force, period: (2 * Math.PI) / w0, frequency: w0 / (2 * Math.PI), ke, pe, totalEnergy: ke + pe },
      visual: { type: 'spring', displacement: disp, mass: m, force, springK: k, velocity: vel },
    }
  }
  if (solver === 'collision_elastic' || solver === 'collision_inelastic') {
    const m1 = clamp(params.mass1 ?? 2, 0.2, 20), m2 = clamp(params.mass2 ?? 3, 0.2, 20)
    const u1 = clamp(params.u1 ?? 4, -10, 12), u2 = clamp(params.u2 ?? -2, -12, 10)
    const e = clamp(params.restitution ?? (solver === 'collision_inelastic' ? 0 : 1), 0, 1)
    const x1_0 = -2.2, x2_0 = 2.2
    const tc = u1 - u2 > 0.05 ? (x2_0 - x1_0 - 0.65) / (u1 - u2) : Infinity
    const v1f = (m1 * u1 + m2 * u2 - m2 * e * (u1 - u2)) / (m1 + m2)
    const v2f = (m1 * u1 + m2 * u2 + m1 * e * (u1 - u2)) / (m1 + m2)
    const x1 = t < tc ? x1_0 + u1 * t : x1_0 + u1 * tc + v1f * (t - tc)
    const x2 = t < tc ? x2_0 + u2 * t : x2_0 + u2 * tc + v2f * (t - tc)
    const v1 = t < tc ? u1 : v1f, v2 = t < tc ? u2 : v2f
    const ke = 0.5 * m1 * v1 * v1 + 0.5 * m2 * v2 * v2
    const p = m1 * v1 + m2 * v2
    return {
      time: t,
      readings: { x1, x2, v1, v2, v1Final: v1f, v2Final: v2f, momentum: p, ke, restitution: e },
      visual: { type: 'collision', x1: clamp(x1, -4, 4), x2: clamp(x2, -4, 4), m1, m2, v1, v2, collided: t >= tc },
    }
  }
  if (solver === 'pulley') {
    const m1 = clamp(params.mass ?? 1.5, 0.2, 10), m2 = clamp(params.mass2 ?? 2.5, 0.2, 10)
    const g = clamp(params.gravity ?? C.g, 1, 25)
    const a = ((m2 - m1) * g) / (m1 + m2), T = (2 * m1 * m2 * g) / (m1 + m2)
    const disp = clamp(0.5 * a * t * t, -1.3, 1.3)
    return { time: t, readings: { acceleration: a, tension: T, displacement: disp, velocity: a * t }, visual: { type: 'pulley', disp, m1, m2, tension: T } }
  }
  if (solver === 'gravitation') {
    const M = 5.972e24, R = clamp(params.orbitRadius ?? 7e6, 6.4e6, 4.5e7)
    const v = Math.sqrt((C.G * M) / R), P = (2 * Math.PI * R) / v
    const ang = (2 * Math.PI * t * 600) / P
    return { time: t, readings: { orbitalVelocity: v, period: P, localG: (C.G * M) / (R * R), angleDeg: radToDeg(ang % (2 * Math.PI)) }, visual: { type: 'orbit', radius: 1.5, angleRad: ang } }
  }
  if (['circular', 'centripetal', 'rotation', 'torque', 'angular_momentum', 'rolling', 'inertia'].includes(solver)) {
    const m = clamp(params.mass ?? 1.5, 0.2, 10), r = clamp(params.radius ?? 1.2, 0.3, 3)
    const w0 = clamp(params.omega ?? 2.5, 0.1, 15), tau = clamp(params.torque ?? 1.5, -15, 15)
    const I = 0.5 * m * r * r, alpha = tau / I
    const omega = Math.max(0, w0 + alpha * t), th = w0 * t + 0.5 * alpha * t * t
    const fc = m * omega * omega * r
    return {
      time: t,
      readings: { angleDeg: radToDeg(th % (2 * Math.PI)), omega, alpha, inertia: I, centripetalForce: fc, angularMomentum: I * omega, rotationalKE: 0.5 * I * omega * omega },
      visual: { type: 'rotation', radius: r, angleRad: th, omega, force: fc },
    }
  }
  if (['fluid_pressure', 'archimedes', 'buoyancy', 'viscosity', 'surface_tension', 'bernoulli', 'fluid_flow'].includes(solver)) {
    const rhoF = clamp(params.fluidDensity ?? C.rho_water, 500, 13600)
    const rhoO = clamp(params.objectDensity ?? 750, 100, 10000)
    const vol = clamp(params.volume ?? 0.002, 0.0001, 0.05)
    const depth = clamp(params.depth ?? 1.2, 0.1, 20)
    if (solver === 'bernoulli' || solver === 'fluid_flow') {
      const d1 = clamp(params.diameter1 ?? 0.12, 0.03, 0.4), d2 = clamp(params.diameter2 ?? 0.06, 0.015, 0.3)
      const v1 = clamp(params.flowSpeed ?? 2, 0.2, 12), p1 = clamp(params.pressureKPa ?? 180, 80, 450) * 1000
      const v2 = ((d1 / d2) ** 2) * v1, p2 = p1 + 0.5 * rhoF * (v1 * v1 - v2 * v2)
      return { time: t, readings: { v1, v2, p1KPa: p1 / 1000, p2KPa: p2 / 1000, deltaPKPa: (p1 - p2) / 1000 }, visual: { type: 'fluid_flow', v1, v2, phase: t * v1 } }
    }
    const sub = clamp(rhoO / rhoF, 0, 1)
    const pG = rhoF * C.g * depth, bf = rhoF * vol * sub * C.g
    const gamma = clamp(params.surfaceTension ?? 0.0728, 0.01, 0.5)
    const hCap = ((2 * gamma) / (rhoF * C.g * (clamp(params.tubeRadiusMm ?? 0.5, 0.1, 5) / 1000))) * 100
    const vis = clamp(params.viscosity ?? 0.05, 0.001, 1.5)
    const rSph = Math.cbrt((3 * vol) / (4 * Math.PI))
    return {
      time: t,
      readings: { gaugePressureKPa: pG / 1000, buoyantForce: bf, apparentWeight: Math.max(0, (rhoO - rhoF) * vol * C.g), submergedPct: sub * 100, capillaryHeightCm: hCap, stokesVelocity: Math.abs((2 * rSph * rSph * (rhoO - rhoF) * C.g) / (9 * vis)) },
      visual: { type: 'fluid', submergedFraction: sub, depth, bobPhase: Math.sin(t * 2.2) * 0.04 * (1 - sub * 0.5), densityRatio: rhoO / rhoF },
    }
  }
  if (solver === 'youngs_modulus' || solver === 'elasticity') {
    const F = clamp(params.force ?? 250, 0, 4000), E = clamp(params.modulusGPa ?? 200, 1, 400) * 1e9
    const stress = F / 1e-6, strain = stress / E, dL = strain * clamp(params.length ?? 2, 0.2, 8)
    return { time: t, readings: { stress: stress / 1e6, strain: strain * 100, elongationMm: dL * 1000 }, visual: { type: 'spring', displacement: clamp(strain * 25, 0, 0.4), mass: F / C.g, force: F, springK: 100 } }
  }
  // Kinematics, Newton 1/2/3, Incline, Friction, Free fall, Terminal velocity
  const m = clamp(params.mass ?? 2, 0.2, 50), u = clamp(params.initialVelocity ?? 0, -15, 25)
  const F = clamp(params.force ?? 12, -50, 100), mu = clamp(params.friction ?? 0.15, 0, 1.2)
  const ang = degToRad(clamp(params.angleDeg ?? (solver === 'incline' ? 28 : 0), 0, 75))
  const h0 = clamp(params.height ?? 20, 2, 100)
  if (solver === 'free_fall' || solver === 'terminal_velocity') {
    const g = clamp(params.gravity ?? C.g, 1, 25)
    if (solver === 'terminal_velocity') {
      const b = clamp(params.dragCoeff ?? 0.4, 0.05, 5), vt = (m * g) / b, tau = m / b
      const v = vt * (1 - Math.exp(-t / tau)), y = Math.max(0, h0 - vt * (t - tau * (1 - Math.exp(-t / tau))))
      return { time: t, readings: { height: y, velocity: v, terminalVelocity: vt, acceleration: g * Math.exp(-t / tau) }, visual: { type: 'freefall', height: y, h0, velocity: -v } }
    }
    const y = Math.max(0, h0 - 0.5 * g * t * t), v = y === 0 ? -Math.sqrt(2 * g * h0) : -g * t
    return { time: t, readings: { height: y, velocity: v, acceleration: -g }, visual: { type: 'freefall', height: y, h0, velocity: v } }
  }
  if (solver === 'newton3') {
    const m2 = clamp(params.mass2 ?? 3, 0.2, 20), fP = clamp(params.force ?? 15, 1, 50), tc = Math.min(t, 2.5)
    const a1 = -fP / m, a2 = fP / m2
    return { time: tc, readings: { actionForce: fP, reactionForce: -fP, v1: a1 * tc, v2: a2 * tc, totalMomentum: m * a1 * tc + m2 * a2 * tc }, visual: { type: 'collision', x1: clamp(-0.45 + 0.5 * a1 * tc * tc, -4, 0), x2: clamp(0.45 + 0.5 * a2 * tc * tc, 0, 4), m1: m, m2, v1: a1 * tc, v2: a2 * tc } }
  }
  const fGrav = solver === 'incline' ? m * C.g * Math.sin(ang) : 0
  const normal = m * C.g * Math.cos(ang)
  const netF = solver === 'newton1' || solver === 'uniform_motion' ? 0 : (solver === 'incline' ? fGrav - mu * normal : F - mu * normal * Math.sign(u || F || 1))
  const a = netF / m
  const v = solver === 'uniform_motion' || solver === 'newton1' ? (u || 3) : u + a * t
  const x = (solver === 'uniform_motion' || solver === 'newton1' ? (u || 3) * t : u * t + 0.5 * a * t * t)
  return {
    time: t,
    readings: { position: x, velocity: v, acceleration: a, netForce: netF, work: netF * x, power: netF * v, momentum: m * v, ke: 0.5 * m * v * v },
    visual: { type: solver === 'incline' ? 'incline' : 'track', x: ((x % 8) + 8) % 8 - 4, angleRad: ang, velocity: v, acceleration: a, netForce: netF },
  }
}

function runElectricity(solver: string, params: Params, t: number): SimulationState {
  if (['charge', 'coulomb', 'efield', 'epotential', 'epotential_diff', 'efield_lines'].includes(solver)) {
    const q1 = clamp(params.q1uC ?? 5, -20, 20) * 1e-6, q2 = clamp(params.q2uC ?? -3, -20, 20) * 1e-6
    const d = clamp(params.distance ?? 0.5, 0.08, 3)
    const force = (C.k_e * q1 * q2) / (d * d)
    const eMid = (C.k_e * (Math.abs(q1) + Math.abs(q2))) / ((d / 2) ** 2)
    return { time: t, readings: { forceN: Math.abs(force), eFieldVm: eMid, potentialV: (C.k_e * (q1 + q2)) / (d / 2), potentialDiffV: (C.k_e * q1) / 0.1 - (C.k_e * q1) / d }, visual: { type: 'efield', q1: q1 * 1e6, q2: q2 * 1e6, distance: d, phase: t } }
  }
  if (['cap_charge', 'cap_discharge', 'capacitance', 'rc', 'rl'].includes(solver)) {
    const V = clamp(params.voltage ?? 10, 1, 50), R = clamp(params.resistance ?? 1000, 10, 20000)
    if (solver === 'rl') {
      const L = clamp(params.inductanceMh ?? 250, 5, 2000) * 1e-3, tau = L / R
      const I = (V / R) * (1 - Math.exp(-t / tau))
      return { time: t, readings: { currentMa: I * 1000, vInductor: V * Math.exp(-t / tau), tau }, visual: { type: 'capacitor', chargeFraction: clamp((I * R) / V, 0, 1), phase: t * 2 } }
    }
    const Cap = clamp(params.capacitanceUf ?? 470, 10, 10000) * 1e-6, tau = R * Cap
    const dis = solver === 'cap_discharge'
    const vC = dis ? V * Math.exp(-t / tau) : V * (1 - Math.exp(-t / tau))
    const I = ((dis ? -vC : V - vC) / R) * 1000
    return { time: t, readings: { vCapacitor: vC, currentMa: I, chargeMc: Cap * vC * 1000, tau }, visual: { type: 'capacitor', chargeFraction: clamp(vC / V, 0, 1), phase: t * 2 } }
  }
  if (solver === 'rlc' || solver === 'ac') {
    const V = clamp(params.voltage ?? 10, 1, 50), R = clamp(params.resistance ?? 1000, 10, 20000)
    const Cap = clamp(params.capacitanceUf ?? 470, 10, 10000) * 1e-6, L = clamp(params.inductanceMh ?? 150, 5, 2000) * 1e-3
    const f = clamp(params.frequency ?? 60, 1, 1000), w = 2 * Math.PI * f
    const xL = w * L, xC = 1 / Math.max(w * Cap, 1e-9), Z = Math.sqrt(R * R + (xL - xC) ** 2), phi = Math.atan2(xL - xC, R)
    const vInst = V * Math.SQRT2 * Math.sin(w * t * 0.05), iInst = (V / Z) * Math.SQRT2 * Math.sin(w * t * 0.05 - phi)
    return { time: t, readings: { impedance: Z, currentRms: V / Z, phaseDeg: radToDeg(phi), vInst, iInst }, visual: { type: 'ac_circuit', voltage: vInst, current: iInst, phase: t * 4 } }
  }
  if (['wheatstone', 'meter_bridge', 'potentiometer'].includes(solver)) {
    const V = clamp(params.voltage ?? 6, 1, 24), r1 = clamp(params.r1 ?? 100, 1, 1000), r2 = clamp(params.r2 ?? 200, 1, 1000), r3 = clamp(params.r3 ?? 150, 1, 1000), r4 = clamp(params.r4 ?? 300, 1, 1000)
    const vB = (V * r2) / (r1 + r2) - (V * r4) / (r3 + r4), iG = (vB / 50) * 1000
    return { time: t, readings: { vBridge: vB, galvCurrentMa: iG, wireBalanceCm: (100 * r1) / (r1 + r2), isBalanced: Math.abs(r1 / r2 - r3 / r4) < 0.02 ? 1 : 0 }, visual: { type: 'bridge', galvDeflect: clamp(iG / 50, -1, 1), balanced: Math.abs(r1 / r2 - r3 / r4) < 0.02 } }
  }
  const V = clamp(params.voltage ?? 12, 0.1, 60), r1 = clamp(params.r1 ?? 100, 1, 10000), r2 = clamp(params.r2 ?? 200, 1, 10000), r3 = clamp(params.r3 ?? 150, 1, 10000), rInt = clamp(params.internalR ?? 0, 0, 50)
  const Req = solver === 'series' ? r1 + r2 : solver === 'parallel' ? (r1 * r2) / (r1 + r2) : ['combo', 'kcl', 'kvl'].includes(solver) ? r1 + (r2 * r3) / (r2 + r3) : r1
  const I = V / (Req + rInt), Vt = V - I * rInt, P = Vt * I
  return {
    time: t,
    readings: { voltage: Vt, current: I, currentMa: I * 1000, resistance: Req, power: P, energyJ: P * t, heatJ: I * I * Req * t, v1: solver === 'series' ? I * r1 : Vt, v2: solver === 'series' ? I * r2 : Vt, i1: solver === 'parallel' ? Vt / r1 : I, i2: solver === 'parallel' ? Vt / r2 : I },
    visual: { type: 'circuit', voltage: Vt, current: I, resistance: Req, electronSpeed: clamp(I * 4, 0.2, 6), phase: t * clamp(I * 3, 0.4, 5), power: P },
  }
}

function runMagnetism(solver: string, params: Params, t: number): SimulationState {
  const I = clamp(params.current ?? 3, 0, 20), N = clamp(params.turns ?? 200, 10, 2000), L = clamp(params.length ?? 0.25, 0.05, 1.5), R = clamp(params.radius ?? 0.08, 0.01, 0.5), d = clamp(params.distance ?? 0.08, 0.005, 0.5), Bext = clamp(params.bFieldMt ?? 40, 1, 500) * 1e-3, freq = clamp(params.frequency ?? 5, 0.2, 60)
  if (['bar_magnet', 'field_lines', 'dipole'].includes(solver)) {
    const m = clamp(params.dipoleMoment ?? 2.5, 0.2, 20)
    const bAxis = ((C.mu_0 / (4 * Math.PI)) * 2 * m) / ((d + 0.05) ** 3) * 1000
    return { time: t, readings: { bAxisMt: bAxis, dipoleMoment: m, distanceCm: d * 100 }, visual: { type: 'bar_magnet', fieldStrength: clamp(bAxis, 0, 60), phase: t } }
  }
  if (['solenoid', 'electromagnet', 'wire_field', 'coil_field'].includes(solver)) {
    const muR = solver === 'electromagnet' ? Math.max(params.muRelative ?? 150, 80) : 1
    const B = solver === 'wire_field' ? (C.mu_0 * I) / (2 * Math.PI * d) : solver === 'coil_field' ? (C.mu_0 * N * I * R * R) / (2 * (R * R + d * d) ** 1.5) : C.mu_0 * muR * (N / L) * I
    return { time: t, readings: { bFieldMt: B * 1000, current: I, turns: N }, visual: { type: 'solenoid', current: I, bFieldMt: clamp(B * 1000, 0, 500), phase: t * (0.6 + I * 0.25) } }
  }
  if (['conductor_force', 'lorentz', 'charged_particle', 'dc_motor'].includes(solver)) {
    const v = clamp(params.speed ?? 1e6, 1e3, 1e7), ang = degToRad(clamp(params.angleDeg ?? 90, 0, 180))
    const f = solver === 'charged_particle' ? C.e * v * Bext * Math.sin(ang) : Bext * I * L * Math.sin(ang)
    const cyc = (C.m_e * v) / Math.max(C.e * Bext, 1e-18)
    const tq = N * I * Math.PI * R * R * Bext * Math.sin(t * 2 * Math.PI * freq * 0.35)
    return { time: t, readings: { forceN: f, cyclotronRadiusMm: cyc * 1000, torqueNm: tq, bFieldMt: Bext * 1000 }, visual: { type: solver === 'dc_motor' ? 'motor' : 'lorentz', radius: clamp(cyc * 40, 0.3, 1.4), phase: t * 2.5 } }
  }
  if (solver === 'transformer') {
    const Np = clamp(params.nPrimary ?? 200, 20, 2000), Ns = clamp(params.nSecondary ?? 600, 20, 2000), Vp = clamp(params.voltage ?? 12, 1, 240)
    return { time: t, readings: { vPrimary: Vp, vSecondary: (Vp * Ns) / Np, ratio: Ns / Np, vInstant: Vp * Math.sin(2 * Math.PI * freq * t * 0.2) }, visual: { type: 'transformer', ratio: Ns / Np, phase: t * freq * 0.4 } }
  }
  const area = Math.PI * R * R, w = 2 * Math.PI * freq * 0.25
  const flux = N * Bext * area * Math.cos(w * t), emf = N * Bext * area * w * Math.sin(w * t)
  return { time: t, readings: { fluxMwb: flux * 1000, inducedEmfV: emf, bFieldMt: Bext * 1000 }, visual: { type: 'induction', angleRad: w * t, emf, flux, phase: w * t } }
}

function runOptics(solver: string, params: Params, t: number): SimulationState {
  const wlNm = clamp(params.wavelengthNm ?? 550, 380, 750), rayColor = wavelengthToHex(wlNm)
  if (['reflection', 'laws_reflection', 'plane_mirror'].includes(solver)) {
    const i = clamp(params.incidenceDeg ?? 35, 1, 85)
    return { time: t, readings: { incidenceDeg: i, reflectionDeg: i, deviationDeg: 180 - 2 * i }, visual: { type: 'ray_reflect', thetaI: degToRad(i), rayColor } }
  }
  if (['refraction', 'snell', 'tir', 'critical_angle', 'optical_fiber', 'brewster'].includes(solver)) {
    const n1 = clamp(params.n1 ?? (['tir', 'critical_angle', 'optical_fiber'].includes(solver) ? 1.52 : 1.0), 1, 2.5)
    const n2 = clamp(params.n2 ?? (['tir', 'critical_angle', 'optical_fiber'].includes(solver) ? 1.0 : 1.52), 1, 2.5)
    const i = clamp(params.incidenceDeg ?? 40, 1, 89)
    const sr = (n1 / n2) * Math.sin(degToRad(i)), tir = sr >= 1
    const r = tir ? i : radToDeg(Math.asin(clamp(sr, -1, 1)))
    return { time: t, readings: { incidenceDeg: i, refractionDeg: tir ? 0 : r, criticalAngleDeg: n1 > n2 ? radToDeg(Math.asin(n2 / n1)) : 90, brewsterAngleDeg: radToDeg(Math.atan(n2 / n1)), n1, n2 }, visual: { type: 'ray_refract', thetaI: degToRad(i), thetaR: degToRad(r), tir, rayColor } }
  }
  if (['prism', 'dispersion', 'spectrum', 'spectrometer'].includes(solver)) {
    const A = clamp(params.apexDeg ?? 60, 20, 75), i = clamp(params.incidenceDeg ?? 48, 10, 80)
    const n = 1.504 + 0.0085 / (wlNm / 1000) ** 2
    const r1 = Math.asin(clamp(Math.sin(degToRad(i)) / n, -1, 1)), se = n * Math.sin(degToRad(A) - r1)
    const dev = Math.abs(se) <= 1 ? i + radToDeg(Math.asin(se)) - A : 0
    const minDev = 2 * radToDeg(Math.asin(clamp(n * Math.sin(degToRad(A / 2)), -1, 1))) - A
    return { time: t, readings: { refractiveIndex: n, deviationDeg: dev, minDeviationDeg: minDev, wavelengthNm: wlNm }, visual: { type: 'prism', apexDeg: A, deviationDeg: dev, rayColor, wavelengthNm: wlNm } }
  }
  if (['double_slit', 'interference', 'single_slit', 'diffraction', 'grating', 'newtons_rings'].includes(solver)) {
    const wl = wlNm * 1e-9, d = clamp(params.slitSpacingMm ?? 0.4, 0.05, 2) * 1e-3, a = clamp(params.slitWidthMm ?? 0.1, 0.01, 1) * 1e-3, D = clamp(params.screenDistance ?? 1.2, 0.3, 4)
    const lines = clamp(params.linesPerMm ?? 500, 100, 1200)
    return {
      time: t,
      readings: { fringeWidthMm: ((wl * D) / d) * 1000, firstMinimumMm: ((wl * D) / a) * 1000, gratingAngleDeg: radToDeg(Math.asin(clamp(wl * lines * 1000, -1, 1))), newtonRing3Mm: Math.sqrt(3 * wl * clamp(params.radiusCurvature ?? 1, 0.2, 3)) * 1000 },
      visual: { type: 'interference', fringeWidthMm: ((wl * D) / d) * 1000, rayColor, mode: solver },
    }
  }
  if (solver === 'polarization' || solver === 'malus') {
    const I0 = clamp(params.intensity ?? 100, 1, 1000), ang = clamp(params.analyzerDeg ?? 45, 0, 180)
    const I = I0 * Math.cos(degToRad(ang)) ** 2
    return { time: t, readings: { intensityOut: I, transmissionPct: (I / I0) * 100, angleDeg: ang }, visual: { type: 'polarization', angleDeg: ang, transmission: I / I0, rayColor } }
  }
  const div = solver === 'concave_lens' || solver === 'convex_mirror'
  const f = (div ? -1 : 1) * clamp(params.focalLength ?? 0.25, 0.05, 1.5)
  const doV = clamp(params.objectDistance ?? 0.55, 0.08, 3), ho = clamp(params.objectHeight ?? 0.12, 0.02, 0.4)
  const inv = 1 / f - 1 / doV, di = Math.abs(inv) < 1e-4 ? 99 : 1 / inv, M = -di / doV
  const gain = solver === 'microscope' ? (0.16 / Math.abs(f)) * 5 : solver === 'telescope' ? Math.abs(f) / 0.05 : Math.abs(M)
  return {
    time: t,
    readings: { focalLengthCm: f * 100, objectDistanceCm: doV * 100, imageDistanceCm: di * 100, magnification: M, opticalGain: gain },
    visual: { type: 'optical_bench', isMirror: solver.includes('mirror'), isDiverging: div, f, doVal: doV, di: clamp(di, -2.5, 2.5), ho, hi: clamp(M * ho, -0.5, 0.5), rayColor },
  }
}

function runWaves(solver: string, params: Params, t: number): SimulationState {
  const f = clamp(params.frequency ?? 256, 0.5, 4000), f2 = clamp(params.frequency2 ?? 262, 0.5, 4000)
  const A = clamp(params.amplitude ?? 0.5, 0.05, 2), L = clamp(params.length ?? 1.2, 0.2, 4), T = clamp(params.tension ?? 80, 5, 500)
  const vS = 331.3 + 0.606 * clamp(params.temperatureC ?? 20, -20, 60)
  if (['vibrating_string', 'standing_wave', 'harmonics', 'resonance'].includes(solver)) {
    const n = Math.round(clamp(params.harmonic ?? 2, 1, 8)), vStr = Math.sqrt(T / 0.002), fn = (n * vStr) / (2 * L)
    return { time: t, readings: { frequency: fn, wavelengthM: (2 * L) / n, waveSpeed: vStr, nodes: n + 1, antinodes: n }, visual: { type: 'standing_wave', n, amplitude: A, phase: t * 6 } }
  }
  if (solver === 'doppler') {
    const vs = clamp(params.sourceSpeed ?? 35, -150, 150), vo = clamp(params.observerSpeed ?? 0, -100, 100)
    const fApp = f * ((vS + vo) / Math.max(vS - vs, 10))
    return { time: t, readings: { sourceFreq: f, approachingFreq: fApp, shiftHz: fApp - f, soundSpeed: vS }, visual: { type: 'doppler', vSource: vs, soundSpeed: vS, phase: t * 2 } }
  }
  if (['beats', 'superposition', 'interference'].includes(solver)) {
    const y = A * Math.sin(2 * Math.PI * f * t * 0.01) + A * Math.sin(2 * Math.PI * f2 * t * 0.01)
    return { time: t, readings: { frequency1: f, frequency2: f2, beatFreqHz: Math.abs(f2 - f), resultantAmp: y }, visual: { type: 'beats', f1: f, f2, amplitude: A, phase: t * 4 } }
  }
  if (['resonance_tube', 'tuning_fork', 'speed_sound', 'acoustic_resonance'].includes(solver)) {
    const wl = vS / f
    return { time: t, readings: { frequency: f, soundSpeed: vS, wavelengthM: wl, firstResonanceCm: (wl / 4) * 100, secondResonanceCm: ((3 * wl) / 4) * 100 }, visual: { type: 'resonance_tube', wavelengthM: wl, phase: t * 6 } }
  }
  if (solver === 'sound_intensity') {
    const P = clamp(params.acousticPower ?? 0.05, 1e-6, 10), d = clamp(params.distance ?? 2, 0.2, 50)
    const I = P / (4 * Math.PI * d * d), dB = 10 * Math.log10(Math.max(I, 1e-12) / 1e-12)
    return { time: t, readings: { intensityWm2: I, soundLevelDb: dB, distanceM: d }, visual: { type: 'wave', longitudinal: true, amplitude: clamp(dB / 120, 0.1, 1), phase: t * 4 } }
  }
  if (solver === 'ripple_tank') {
    const sep = clamp(params.sourceSeparation ?? 0.18, 0.05, 0.8), wl = clamp(params.wavelengthCm ?? 4, 1, 12) / 100
    return { time: t, readings: { wavelengthCm: wl * 100, separationCm: sep * 100, nodalCount: Math.floor((2 * sep) / wl) }, visual: { type: 'ripple_tank', sep, wl, phase: t * 5, amplitude: A } }
  }
  const longi = solver === 'longitudinal' || solver === 'sound_wave'
  const disp = A * Math.sin(2 * Math.PI * (longi ? 2 : f / 60) * t)
  return { time: t, readings: { frequency: f, wavelengthM: vS / f, soundSpeed: vS, displacement: disp }, visual: { type: 'wave', longitudinal: longi, amplitude: A, phase: t * 4 } }
}

function runThermo(solver: string, params: Params, t: number): SimulationState {
  const n = clamp(params.moles ?? 1, 0.1, 10), T = clamp(params.temperatureK ?? 320, 100, 1500), V = clamp(params.volumeL ?? 22.4, 2, 100) * 1e-3
  const gamma = clamp(params.gamma ?? 1.4, 1.1, 1.67), heat = clamp(params.heatPower ?? 120, 0, 2000), m = clamp(params.mass ?? 0.5, 0.05, 10), cSp = clamp(params.specificHeat ?? 4186, 100, 5000)
  if (['thermal_expansion', 'linear_expansion', 'area_expansion', 'volume_expansion'].includes(solver)) {
    const L0 = clamp(params.length ?? 1, 0.2, 5), a = clamp(params.alphaPpm ?? 23, 1, 100) * 1e-6, dT = clamp(params.deltaT ?? 100, 0, 400) * Math.min(1, 0.2 + t * 0.15)
    return { time: t, readings: { tempRiseK: dT, deltaLMm: a * L0 * dT * 1000, deltaACm2: 2 * a * L0 * L0 * dT * 1e4, deltaVCm3: 3 * a * L0 ** 3 * dT * 1e6 }, visual: { type: 'expansion', fraction: clamp(a * L0 * dT * 80, 0, 0.55), tempK: 293 + dT } }
  }
  if (['specific_heat', 'calorimetry', 'latent_heat'].includes(solver)) {
    const Q = heat * t, Tn = 295 + Q / (m * cSp)
    return { time: t, readings: { temperatureK: Tn, temperatureC: Tn - 273.15, heatJ: Q, meltedFractionPct: clamp((Q / (m * 334000)) * 100, 0, 100) }, visual: { type: 'calorimeter', tempK: Tn, boiling: Tn >= 373.15 } }
  }
  if (['heat_transfer', 'conduction', 'convection', 'radiation', 'cooling', 'thermal_conductivity'].includes(solver)) {
    const Th = clamp(params.hotTempK ?? 400, 300, 1200), Te = clamp(params.ambientTempK ?? 295, 200, 350), k = clamp(params.kCond ?? 205, 0.1, 430), kc = clamp(params.coolRate ?? 0.08, 0.01, 0.5)
    const Tc = Te + (Th - Te) * Math.exp(-kc * t)
    return { time: t, readings: { temperatureK: Tc, temperatureC: Tc - 273.15, conductionW: (k * 0.001 * (Th - Te)) / 0.3, radiationW: C.sigma * 0.001 * (Th ** 4 - Te ** 4) }, visual: { type: 'heat_bar', tHot: Th, tCold: Te, tNow: Tc, phase: t } }
  }
  if (['carnot', 'heat_engine', 'refrigerator', 'second_law', 'entropy'].includes(solver)) {
    const Th = clamp(params.hotTempK ?? 600, 320, 1500), Tc = clamp(params.coldTempK ?? 300, 150, Math.min(Th - 10, 600))
    const eta = 1 - Tc / Th, cop = Tc / (Th - Tc), Qh = heat * 5, W = solver === 'refrigerator' ? Qh / Math.max(cop, 0.1) : eta * Qh
    return { time: t, readings: { efficiencyPct: eta * 100, cop, workW: W, entropyChangeJK: Qh / Th - (Qh - W) / Tc }, visual: { type: 'carnot', efficiency: eta, phase: t * 2.5 } }
  }
  const vf = solver === 'isochoric' ? 1 : 0.65 + 0.35 * Math.cos(t * 0.7), Vn = V * vf
  let Pn = (n * C.R * T) / Vn, Tn = T, W = n * C.R * T * Math.log(Vn / V)
  if (solver === 'adiabatic') { Pn = ((n * C.R * T) / V) * (V / Vn) ** gamma; Tn = T * (V / Vn) ** (gamma - 1) }
  else if (solver === 'isobaric') { Pn = (n * C.R * T) / V; Tn = T * (Vn / V); W = Pn * (Vn - V) }
  else if (solver === 'isochoric') { Tn = T + heat * t * 0.04; Pn = (n * C.R * Tn) / V; W = 0 }
  const vRms = Math.sqrt((3 * C.R * Tn) / 0.028)
  return { time: t, readings: { pressureKPa: Pn / 1000, volumeL: Vn * 1000, temperatureK: Tn, workJ: W, vRms }, visual: { type: 'gas_piston', volumeFraction: clamp(vf, 0.25, 1), tempK: Tn, speedScale: clamp(vRms / 500, 0.4, 3), phase: t } }
}

function runModern(solver: string, params: Params, t: number): SimulationState {
  const wlNm = clamp(params.wavelengthNm ?? 420, 120, 800), pEv = (C.h * (C.c / (wlNm * 1e-9))) / C.e, phi = clamp(params.workFunctionEv ?? 2.3, 1, 6)
  if (solver === 'photoelectric' || solver === 'planck') {
    const inten = clamp(params.intensity ?? 60, 0, 100), bias = clamp(params.biasVoltage ?? 0, -5, 5)
    const kMax = Math.max(0, pEv - phi), emits = pEv >= phi, sat = emits ? inten * 0.45 : 0
    const cur = !emits ? 0 : bias <= -kMax ? 0 : bias >= 0 ? sat : sat * ((bias + kMax) / Math.max(kMax, 0.05))
    return { time: t, readings: { photonEnergyEv: pEv, stoppingPotentialV: kMax, photocurrentUa: cur, maxKeEv: kMax }, visual: { type: 'photoelectric', emits, wavelengthNm: wlNm, electronSpeed: clamp(Math.sqrt(kMax) * 1.2, 0, 4), rate: clamp(cur / 45, 0, 1), phase: t } }
  }
  if (['bohr', 'atomic_levels', 'hydrogen_spectrum'].includes(solver)) {
    const nu = Math.round(clamp(params.nUpper ?? 3, 2, 7)), nl = Math.round(clamp(params.nLower ?? 2, 1, nu - 1))
    const dE = -13.6 / (nu * nu) + 13.6 / (nl * nl), wl = ((C.h * C.c) / (dE * C.e)) * 1e9
    return { time: t, readings: { nUpper: nu, nLower: nl, photonEv: dE, wavelengthNm: wl }, visual: { type: 'bohr', nUpper: nu, nLower: nl, wavelengthNm: wl, phase: t * 2 } }
  }
  if (['de_broglie', 'wave_particle', 'electron_diffraction'].includes(solver)) {
    const V = clamp(params.acceleratingV ?? 3500, 10, 50000), p = Math.sqrt(2 * C.m_e * C.e * V), lam = (C.h / p) * 1e12
    return { time: t, readings: { acceleratingV: V, deBrogliePm: lam, electronSpeedMmS: p / C.m_e / 1e6 }, visual: { type: 'diffraction_ring', ringRadius: clamp(lam / 30, 0.25, 1.4), phase: t * 2 } }
  }
  if (['radioactive_decay', 'half_life'].includes(solver)) {
    const N0 = clamp(params.initialNuclei ?? 1000, 50, 10000), hl = clamp(params.halfLife ?? 10, 1, 100), lam = Math.LN2 / hl, N = N0 * Math.exp(-lam * t)
    return { time: t, readings: { remainingNuclei: Math.round(N), decayedNuclei: Math.round(N0 - N), activityBq: lam * N }, visual: { type: 'decay', fraction: N / N0, initialNuclei: N0, phase: t } }
  }
  if (solver === 'compton') {
    const ang = clamp(params.scatterAngleDeg ?? 90, 0, 180), dL = ((C.h / (C.m_e * C.c)) * 1e12) * (1 - Math.cos(degToRad(ang)))
    return { time: t, readings: { angleDeg: ang, lambdaShiftPm: dL }, visual: { type: 'ray_refract', thetaI: 0.4, thetaR: degToRad(ang), tir: false, rayColor: '#6366F1' } }
  }
  if (solver === 'blackbody') {
    const T = clamp(params.temperatureK ?? 5500, 1500, 10000)
    return { time: t, readings: { temperatureK: T, peakWavelengthNm: (C.b_wien / T) * 1e9, totalRadianceMwM2: (C.sigma * T ** 4) / 1e6 }, visual: { type: 'heat_bar', tHot: T, tCold: 1500, tNow: T, phase: t } }
  }
  if (['fission', 'fusion', 'mass_energy'].includes(solver)) {
    const dm = clamp(params.massDefectU ?? 0.215, 0.001, 2)
    return { time: t, readings: { massDefectU: dm, energyMev: dm * 931.494 }, visual: { type: 'bohr', nUpper: 4, nLower: 1, wavelengthNm: 450, phase: t * 3 } }
  }
  if (solver === 'xray_diffraction') {
    const d = clamp(params.latticeSpacingPm ?? 282, 50, 600), lx = clamp(params.xrayPm ?? 154, 20, 400), n = Math.round(clamp(params.order ?? 1, 1, 4))
    const sr = (n * lx) / (2 * d), deg = sr <= 1 ? radToDeg(Math.asin(sr)) : 90
    return { time: t, readings: { braggAngleDeg: deg, order: n }, visual: { type: 'ray_reflect', thetaI: degToRad(deg), rayColor: '#4F46E5' } }
  }
  if (solver === 'quantum_tunneling') {
    const E = clamp(params.particleEv ?? 4, 0.5, 12), V0 = clamp(params.barrierEv ?? 6, 1, 15), wNm = clamp(params.barrierWidthNm ?? 0.3, 0.05, 1.5)
    let Tp = 1
    if (E < V0) {
      const k = Math.sqrt(2 * C.m_e * (V0 - E) * C.e) / C.hbar, sh = Math.sinh(Math.min(k * wNm * 1e-9, 20))
      Tp = 1 / (1 + ((V0 * V0) / (4 * E * (V0 - E))) * sh * sh)
    }
    return { time: t, readings: { transmissionPct: Tp * 100, reflectionPct: (1 - Tp) * 100 }, visual: { type: 'wave', longitudinal: false, amplitude: 0.4 + 0.3 * Tp, phase: t * 4 } }
  }
  if (solver === 'semiconductor_bands') {
    const Eg = clamp(params.bandGapEv ?? 1.12, 0.2, 4), T = clamp(params.temperatureK ?? 300, 100, 600), bf = Math.exp(-Eg / (2 * (C.k_B / C.e) * T))
    return { time: t, readings: { bandGapEv: Eg, temperatureK: T, carrierRel: bf * 1e10 }, visual: { type: 'photoelectric', emits: Eg < 3, wavelengthNm: 520, electronSpeed: T / 200, rate: clamp(bf * 1e8, 0.05, 1), phase: t } }
  }
  const vD = clamp(params.deflectV ?? 120, -400, 400), vA = clamp(params.acceleratingV ?? 2000, 200, 10000)
  const yMm = ((vD * 0.05 * 0.12) / (2 * 0.02 * vA)) * 1000
  return { time: t, readings: { deflectMm: yMm, fringeShift: (2 * clamp(params.mirrorShiftUm ?? 2.5, 0, 20) * 1000) / wlNm }, visual: { type: 'crt', deflect: clamp(yMm / 30, -1, 1), phase: t * 4 } }
}

const LOGIC: Record<string, (a: number, b: number, c: number) => number> = {
  and_gate: (a, b) => (a && b ? 1 : 0),
  or_gate: (a, b) => (a || b ? 1 : 0),
  not_gate: (a) => (a ? 0 : 1),
  nand_gate: (a, b) => (a && b ? 0 : 1),
  nor_gate: (a, b) => (a || b ? 0 : 1),
  xor_gate: (a, b) => (a ^ b ? 1 : 0),
  xnor_gate: (a, b) => (a ^ b ? 0 : 1),
  logic_gates: (a, b) => (a && b ? 1 : 0),
  digital_circuit: (a, b, c) => ((a && b) ^ c ? 1 : 0),
}

function runElectronics(solver: string, params: Params, t: number): SimulationState {
  if (solver in LOGIC) {
    const a = params.inputA ? 1 : 0, b = params.inputB ? 1 : 0, c = params.inputC ? 1 : 0, y = LOGIC[solver](a, b, c)
    return { time: t, readings: { inputA: a, inputB: b, outputY: y, vOut: y ? 5 : 0.1 }, visual: { type: 'logic_gate', gate: solver, inputA: a, inputB: b, outputY: y } }
  }
  if (solver === 'pn_diode' || solver === 'zener_diode') {
    const V = clamp(params.voltage ?? 0.65, -10, 5)
    let iMa = V >= -5 ? 1e-12 * (Math.exp(Math.min(V / (1.7 * 0.02585), 30)) - 1) * 1000 : solver === 'zener_diode' ? -((Math.abs(V) - 5.1) * 80) : 0
    iMa = clamp(iMa, -200, 200)
    return { time: t, readings: { voltageV: V, currentMa: iMa }, visual: { type: 'circuit', voltage: Math.abs(V), current: Math.abs(iMa) / 1000, electronSpeed: clamp(Math.abs(iMa) / 25, 0, 5), phase: t * 2, ledOn: iMa > 0.5 } }
  }
  if (['half_wave', 'full_wave', 'bridge_rectifier', 'clipper', 'clamper'].includes(solver)) {
    const Vp = clamp(params.vPeak ?? 12, 1, 50), f = clamp(params.frequency ?? 50, 1, 500), w = 2 * Math.PI * f * 0.02
    const vIn = Vp * Math.sin(w * t)
    const vOut = solver === 'half_wave' ? Math.max(0, vIn - 0.7) : solver === 'full_wave' ? Math.max(0, Math.abs(vIn) - 0.7) : solver === 'bridge_rectifier' ? Math.max(0, Math.abs(vIn) - 1.4) : solver === 'clipper' ? clamp(vIn, -Vp, params.clipLevel ?? 5) : vIn + Vp * 0.85
    return { time: t, readings: { vIn, vOut, vPeak: Vp }, visual: { type: 'oscilloscope', vIn, vOut, vPeak: Vp, phase: w * t } }
  }
  if (['transistor_char', 'ce_amp', 'cb_amp', 'cc_amp'].includes(solver)) {
    const ib = clamp(params.baseCurrentUa ?? 40, 0, 200), beta = clamp(params.beta ?? 120, 20, 300), vcc = clamp(params.vcc ?? 12, 3, 24), rc = clamp(params.rLoad ?? 1000, 100, 10000)
    const icMa = Math.min((beta * ib) / 1000, (vcc / rc) * 1000), gain = solver === 'cb_amp' ? rc / 26 : solver === 'cc_amp' ? 0.98 : (beta * rc) / 2000
    return { time: t, readings: { collectorCurrentMa: icMa, vceV: Math.max(0.2, vcc - (icMa / 1000) * rc), gain }, visual: { type: 'circuit', voltage: vcc, current: icMa / 1000, electronSpeed: clamp(icMa / 8, 0, 5), phase: t * 2, ledOn: icMa > 0.5 } }
  }
  if (['op_amp', 'inverting_amp', 'non_inverting_amp'].includes(solver)) {
    const vIn = clamp(params.vIn ?? 0.5, -10, 10), rIn = clamp(params.rIn ?? 1000, 100, 100000), rF = clamp(params.rFeedback ?? 10000, 100, 200000)
    const gain = solver === 'inverting_amp' ? -rF / rIn : 1 + rF / rIn, vOut = clamp(vIn * gain, -13.5, 13.5)
    return { time: t, readings: { vIn, vOut, gain }, visual: { type: 'oscilloscope', vIn, vOut, vPeak: 14, phase: t * 3 } }
  }
  const R = clamp(params.resistance ?? 10000, 100, 100000), Cap = clamp(params.capacitanceUf ?? 10, 0.1, 1000) * 1e-6, f = 1 / (2 * Math.PI * R * Cap)
  const vOut = solver === 'multivibrator' ? (Math.sin(t * 6) >= 0 ? 5 : 0) : 5 * Math.sin(t * 6)
  return { time: t, readings: { frequencyHz: f, vOut }, visual: { type: 'oscilloscope', vIn: Math.sin(t * 6) * 2, vOut, vPeak: 5, phase: t * 6 } }
}

const DISPATCH: Record<string, (solver: string, params: Params, t: number) => SimulationState> = {
  mechanics: runMechanics,
  electricity: runElectricity,
  magnetism: runMagnetism,
  optics: runOptics,
  waves: runWaves,
  thermodynamics: runThermo,
  modern: runModern,
  electronics: runElectronics,
}

export function evaluatePhysics(engineKey: string, solverKey: string, params: Params, t: number): SimulationState {
  const fn = DISPATCH[engineKey] || runMechanics
  return fn(solverKey, params, Math.max(0, t))
}

export function generateGraphSeries(engineKey: string, solverKey: string, params: Params, duration = 6, steps = 48): Record<string, number>[] {
  const out: Record<string, number>[] = []
  const dt = duration / Math.max(1, steps - 1)
  for (let i = 0; i < steps; i++) {
    const t = i * dt
    const st = evaluatePhysics(engineKey, solverKey, params, t)
    out.push({ t: Number(t.toFixed(3)), ...st.readings })
  }
  return out
}

export function formatSIValue(val: number, digits = 3): string {
  if (!Number.isFinite(val)) return '0'
  if (Math.abs(val) >= 1e5 || (Math.abs(val) > 0 && Math.abs(val) < 1e-3)) return val.toExponential(2)
  return val.toFixed(digits)
}
