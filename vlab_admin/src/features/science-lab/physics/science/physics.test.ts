/** Run with: node --test src/features/science-lab/physics/science/physics.test.ts */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BODIES, MACHINES, circularV, collide1D, effortNeeded, escapeV, frictionForce, orbitElements, orbitStep, projectileAnalytic, projectileRK4, stepBlock, surfaceG, trackFn, trackStep } from './mechanics.ts'
import { drivenAmplitude, drivenString, dopplerFront, dopplerBehind, harmonic, pendulumAcc, pendulumPeriod, rk4, smallAnglePeriod, springAcc, waveSpeed } from './waves.ts'
import { criticalAngle, deg, describeImage, fresnel, image, nAt, prism, rad, rainbowAngle, secondaryRainbowAngle, snell, minDeviation } from './optics.ts'
import { solve, updateCapacitors, type Component } from './circuits.ts'
import { MU0, coulomb, dipoleEmf, dipoleFlux, idealSolenoidB, loopB, solenoidAxisB } from './em.ts'
import { cycle, mixTemperature, rodStep, MATERIALS } from './thermo.ts'
import { barometric, buoyancy, capillaryRise, hydraulic, isa, stokes, venturi } from './fluids.ts'
import { FISSION_Q, FUSION_Q, boxEnergyEv, doubleSlit, electronLambdaNm, photo, thresholdNm, transitionNm } from './modern.ts'

const near = (a: number, b: number, tol: number, msg = '') => assert.ok(Math.abs(a - b) <= tol, `${msg} expected ${b} ± ${tol}, got ${a}`)

test('friction: static holds below μsN, kinetic beyond', () => {
  assert.equal(frictionForce(5, 0, 2, 0.3, 0.2, 9.81).a, 0)
  near(frictionForce(20, 0, 2, 0.3, 0.2, 9.81).a, (20 - 0.2 * 2 * 9.81) / 2, 1e-9)
  // Sliding block with no applied force stops after v²/(2μg).
  let s = { x: 0, v: 3 }
  for (let i = 0; i < 20000 && s.v !== 0; i++) s = stepBlock(s, 0, 1, 0.3, 0.2, 9.81, 1e-4)
  near(s.x, 9 / (2 * 0.2 * 9.81), 0.002, 'stopping distance')
})

test('collisions conserve momentum; elastic conserves KE; e = 0 sticks', () => {
  const el = collide1D(1, 1, 2, 0, 1)
  near(el.v1, 0, 1e-12); near(el.v2, 2, 1e-12)
  const c = collide1D(1, 2, 2, -1, 0.5)
  near(c.p0, c.p1, 1e-12)
  near(c.v2 - c.v1, 0.5 * (2 - -1), 1e-12)
  const inel = collide1D(1, 3, 4, 0, 0)
  near(inel.v1, 1, 1e-12); near(inel.v2, 1, 1e-12); near(inel.ke1, 0.5 * 4 * 1, 1e-12)
  const e1 = collide1D(2, 5, 3, -2, 1)
  near(e1.ke0, e1.ke1, 1e-9)
})

test('energy is conserved on a frictionless track', () => {
  const y = trackFn('valley', 4)
  let s = { x: 0.001, vx: 0 }
  let minErr = 0
  for (let i = 0; i < 20000; i++) {
    const r = trackStep(s, y, 9.81, 0, 1e-4)
    s = { x: r.x, vx: r.vx }
    const E = 0.5 * r.speed * r.speed + 9.81 * y(s.x)
    minErr = Math.max(minErr, Math.abs(E - 9.81 * 4) / (9.81 * 4))
  }
  assert.ok(minErr < 0.005, `energy drift ${minErr}`)
})

test('projectile: RK4 matches the analytic solution without drag; drag shortens the range', () => {
  const o = { v0: 18, angleDeg: 45, h0: 0, g: 9.81, mass: 0.5, Cd: 0 }
  const a = projectileAnalytic(o), n = projectileRK4(o)
  near(a.range, (18 * 18) / 9.81, 1e-9)
  near(n.range, a.range, a.range * 1e-3)
  near(n.apex, a.apex, 1e-3)
  const d = projectileRK4({ ...o, Cd: 0.47, mass: 0.057 })
  assert.ok(d.range < a.range * 0.95)
  near(projectileAnalytic({ ...o, h0: 10, angleDeg: 0 }).tFlight, Math.sqrt(2 * 10 / 9.81), 1e-9)
})

test('gravity: surface g, escape speed, ISS orbit, Verlet orbit closes', () => {
  const earth = BODIES.find((b) => b.id === 'earth')!
  near(surfaceG(earth), 9.82, 0.01)
  near(escapeV(earth, earth.R) / 1000, 11.19, 0.01)
  const r = earth.R + 400e3
  near(circularV(earth, r) / 1000, 7.67, 0.01)
  const el = orbitElements(r, circularV(earth, r), 6.6743e-11 * earth.M)
  near(el.period / 60, 92.4, 0.2); assert.equal(el.kind, 'circular')
  near(surfaceG(BODIES.find((b) => b.id === 'moon')!), 1.62, 0.01)
  const GM = 6.6743e-11 * earth.M
  let s = { x: r, y: 0, vx: 0, vy: circularV(earth, r) }
  const steps = Math.round(el.period / 1)
  for (let i = 0; i < steps; i++) s = orbitStep(s, GM, el.period / steps)
  near(Math.hypot(s.x - r, s.y) / r, 0, 1e-3, 'orbit closure')
})

test('simple machines: VR and effort', () => {
  near(MACHINES.pulley.vr({ strands: 4 }), 4, 0)
  near(MACHINES.incline.vr({ L: 5, h: 1 }), 5, 0)
  near(MACHINES.lever1.vr({ de: 1.5, dl: 0.5 }), 3, 1e-12)
  near(effortNeeded(200, 4, 80), 62.5, 1e-9)
})

test('oscillations: exact pendulum period and resonance', () => {
  near(smallAnglePeriod(1, 9.81), 2.00607, 1e-4)
  near(pendulumPeriod(1, 9.81, rad(90)) / smallAnglePeriod(1, 9.81), 1.18034, 1e-4)
  // RK4 nonlinear pendulum from 60° reproduces the AGM period (measure the first zero crossing ×4).
  const acc = pendulumAcc(1, 9.81, 1, 0, 0, 0)
  let s = { x: rad(60), v: 0, t: 0 }, prev = s
  while (s.x > 0) { prev = s; s = rk4(s, acc, 1e-4) }
  const tq = prev.t + (prev.x / (prev.x - s.x)) * 1e-4
  near(4 * tq, pendulumPeriod(1, 9.81, rad(60)), 1e-4)
  near(drivenAmplitude(1, 1, 5, 5, 0.2), 1 / (0.2 * 5), 1e-12)
  // Damped spring decays as e^(−bt/2m).
  const sa = springAcc(20, 0.5, 0.1, 0, 0)
  let q = { x: 0.1, v: 0, t: 0 }
  for (let i = 0; i < 50000; i++) q = rk4(q, sa, 1e-4)
  const env = 0.1 * Math.exp((-0.1 * 5) / (2 * 0.5))
  assert.ok(Math.abs(q.x) <= env * 1.01)
})

test('waves: string speed, harmonics, driven string boundary conditions', () => {
  const v = waveSpeed(4, 0.01)
  near(v, 20, 1e-12)
  near(harmonic(3, v, 2), 15, 1e-12)
  const s = drivenString(0.1, 3.3, v, 0.6, 2)
  near(s.y(2, 0.37), 0, 1e-9, 'fixed end')
  near(s.y(0, 0), 0.1, 1e-9, 'driven end')
  // Near resonance the envelope is much larger than the drive.
  const r = drivenString(0.01, harmonic(2, v, 2), v, 0.2, 2)
  assert.ok(r.env(0.5) > 0.5)
  near(dopplerFront(1000, 343, 34.3), 1111.11, 0.01)
  near(dopplerBehind(1000, 343, 34.3), 909.09, 0.01)
})

test('optics: thin lens/mirror images, Snell, TIR, dispersion, rainbows', () => {
  const a = image('convex-lens', 12, 30)
  near(a.v, 20, 1e-9); near(a.m, -2 / 3, 1e-9); assert.ok(a.real)
  const b = image('convex-lens', 12, 6)
  near(b.v, -12, 1e-9); near(b.m, 2, 1e-9); assert.ok(!b.real && b.upright)
  near(image('concave-lens', 12, 30).v, -1 / (1 / 12 + 1 / 30), 1e-9)
  assert.equal(describeImage('plane-mirror', 0, 10), 'Virtual, upright, same size')
  near(deg(criticalAngle(1.333, 1)!), 48.6, 0.1)
  assert.equal(snell(1.5, 1, rad(60)), null)
  near(nAt('bk7', 589.3), 1.5168, 0.0003)
  near(fresnel(1, 1.5, 0), 0.04, 1e-3)
  assert.ok(nAt('bk7', 450) > nAt('bk7', 650))
  const n = nAt('bk7', 589.3), A = rad(60)
  const md = minDeviation(n, A)
  const p = prism(n, A, (md + A) / 2)
  near(p.deviation!, md, 1e-9)
  near(deg(md), 38.8, 0.2)
  near(rainbowAngle(nAt('water', 589.3)), 42.0, 0.2)
  near(secondaryRainbowAngle(nAt('water', 589.3)), 50.7, 0.5)
  assert.ok(rainbowAngle(nAt('water', 680)) > rainbowAngle(nAt('water', 420)))
})

test('circuits: Ohm, series, parallel, internal resistance, RC charging', () => {
  const series: Component[] = [
    { id: 'B', kind: 'battery', a: 'p', b: 'g', value: 12 },
    { id: 'R1', kind: 'resistor', a: 'p', b: 'm', value: 4 },
    { id: 'R2', kind: 'resistor', a: 'm', b: 'g', value: 8 },
  ]
  const s = solve(series)
  near(s.i.R1, 1, 1e-4); near(s.vdrop.R2, 8, 1e-3); near(s.i.B, 1, 1e-4)
  const par: Component[] = [
    { id: 'B', kind: 'battery', a: 'p', b: 'g', value: 12, r: 1 },
    { id: 'R1', kind: 'resistor', a: 'p', b: 'g', value: 4 },
    { id: 'R2', kind: 'resistor', a: 'p', b: 'g', value: 8 },
  ]
  const ps = solve(par)
  near(ps.i.B, 12 / (1 + 8 / 3), 1e-4)
  near(ps.i.R1 + ps.i.R2, ps.i.B, 1e-6, 'KCL')
  const open: Component[] = [...series.slice(0, 2), { id: 'S', kind: 'switch', a: 'm', b: 'g', value: 0, closed: false }]
  near(solve(open).i.R1, 0, 1e-6)
  const rc: Component[] = [
    { id: 'B', kind: 'battery', a: 'p', b: 'g', value: 10 },
    { id: 'R', kind: 'resistor', a: 'p', b: 'c', value: 1000 },
    { id: 'C', kind: 'capacitor', a: 'c', b: 'g', value: 1e-3, vc: 0 },
  ]
  const dt = 1e-3
  for (let t = 0; t < 1; t += dt) updateCapacitors(rc, solve(rc, dt))
  near(rc[2].vc!, 10 * (1 - Math.exp(-1)), 0.02)
  const diode: Component[] = [
    { id: 'B', kind: 'battery', a: 'p', b: 'g', value: 5 },
    { id: 'D', kind: 'diode', a: 'p', b: 'm', value: 0 },
    { id: 'R', kind: 'resistor', a: 'm', b: 'g', value: 100 },
  ]
  near(solve(diode).i.R, (5 - 0.7) / 100.5, 1e-3)
  const rev: Component[] = [{ ...diode[0] }, { ...diode[1], a: 'm', b: 'p' }, diode[2]]
  near(solve(rev).i.R, 0, 1e-6)
})

test('electromagnetism: Coulomb, solenoid, loop centre, induction', () => {
  near(coulomb(1, 1, 1), 8.98755e-3, 1e-7)
  near(solenoidAxisB(1000, 2, 1, 0.01, 0) / idealSolenoidB(1000, 2, 1), 1, 1e-3)
  near(loopB(0.1, 3, 0, 0)[1], (MU0 * 3) / (2 * 0.1), 1e-9)
  const m = 1, a = 0.02, z = 0.03, dz = 1e-6
  const numeric = (dipoleFlux(m, a, z + dz) - dipoleFlux(m, a, z - dz)) / (2 * dz)
  near(dipoleEmf(1, m, a, z, 1), -numeric, Math.abs(numeric) * 1e-5)
})

test('thermal: calorimetry, rod steady state, engine efficiencies', () => {
  const T = mixTemperature([{ m: 0.1, c: 385, T: 95 }, { m: 0.15, c: 4186, T: 20 }])
  near(T, (0.1 * 385 * 95 + 0.15 * 4186 * 20) / (0.1 * 385 + 0.15 * 4186), 1e-9)
  const rod = new Float64Array(21).fill(20)
  for (let i = 0; i < 400; i++) rodStep(rod, 'copper', 0.3, 0.01, 100, 20, 0, 10, false)
  near(rod[20], 100, 0.5, 'insulated rod reaches the source temperature')
  assert.ok(MATERIALS.copper.k > MATERIALS.steel.k)
  const c = cycle('carnot', 600, 300, 4)
  near(c.eta, 0.5, 1e-9)
  const o = cycle('otto', 2000, 300, 8)
  near(o.eta, 1 - 8 ** -0.4, 1e-9)
  near(cycle('stirling', 600, 300, 3).eta, 0.5, 1e-9)
})

test('fluids: pressure, buoyancy, Pascal, Bernoulli, Stokes, capillarity', () => {
  near(barometric(0), 101325, 1e-6)
  near(isa(5500) / 1000, 50.5, 0.3)
  const b = buoyancy(600, 0.001, 998, 9.81)
  near(b.frac, 600 / 998, 1e-12); near(b.Fb, b.W, 1e-9)
  near(hydraulic(50, 5, 100).F2, 1000, 1e-9)
  near(venturi(1, 2.5).dP, 0.5 * 998 * (6.25 - 1), 1e-9)
  const s = stokes(1e-3, 7850, 'glycerol')
  near(s.vt, 0.01019, 1e-4); assert.ok(s.valid)
  near(capillaryRise(0.0728, 0, 998, 5e-4) * 100, 2.97, 0.01)
})

test('modern physics: photoelectric, Balmer, Q-values, de Broglie, box', () => {
  const p = photo(400, 50, 2.36, 0)
  near(p.KEmax, 1239.84198 / 400 - 2.36, 1e-9)
  near(thresholdNm(2.36), 525.4, 0.1)
  assert.equal(photo(600, 100, 2.36, 0).current, 0)
  near(photo(400, 50, 2.36, -p.KEmax).current, 0, 1e-12)
  near(photo(400, 100, 2.36, 1).current, 2 * photo(400, 50, 2.36, 1).current, 1e-12)
  near(transitionNm(3, 2), 656.47, 0.05)
  near(transitionNm(2, 1), 121.57, 0.05)
  near(FISSION_Q, 173.3, 0.1)
  near(FUSION_Q, 17.59, 0.01)
  near(electronLambdaNm(100), 0.1226, 0.0002)
  near(boxEnergyEv(1, 1), 0.376, 0.001)
  near(doubleSlit(0, 500e-9, 2e-6, 0.5e-6, 1), 1, 1e-12)
})
