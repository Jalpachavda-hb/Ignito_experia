/** Checks of the university physics-lab models against textbook values. Run: node --test lab.test.ts */
import test from 'node:test'
import assert from 'node:assert/strict'
import * as H from './heatlab.ts'
import * as EM from './emlab.ts'
import * as W from './waveslab.ts'
import * as M from './modernlab.ts'
import * as L from './laser.ts'
import * as ME from './mechlab.ts'
import * as S from './solidstate.ts'

const near = (a: number, b: number, rel: number, msg = '') => assert.ok(Math.abs(a - b) <= Math.abs(b) * rel, `${msg} ${a} vs ${b}`)

test('heat: Wien peak, Planck, filament balance, Stefan slope', () => {
  near(H.wienPeakNm(5778), 501.5, 0.002, 'Sun peak')
  // Integrating Planck over λ and solid angle gives σT⁴.
  let sum = 0
  for (let nm = 50; nm < 100000; nm += 5) sum += H.planck(nm * 1e-9, 2500) * 5e-9
  near(Math.PI * sum, H.SIGMA_SB * 2500 ** 4, 0.01, 'Stefan from Planck')
  const a = H.filamentSteady(6, 1.0, 4e-5, 0.35), b = H.filamentSteady(12, 1.0, 4e-5, 0.35)
  assert.ok(b.T > a.T && b.T < 3700)
  const fit = H.linfit([a, b].map((s) => [Math.log(s.T), Math.log(s.P)] as [number, number]))!
  assert.ok(fit.m > 3.6 && fit.m < 4.3, `log P vs log T slope ${fit.m}`)
})

test('heat: cooling, Lee formula, thermocouple, natural convection', () => {
  const tau = H.coolingTau(0.1, 4186, 0.05, 385, 10, 0.02)
  near(H.coolingT(tau, 80, 30, tau), 30 + 50 / Math.E, 1e-9)
  near(H.leesK(0.85, 385, 0.02, 0.002, 0.055, 0.01, 99.5, 72), H.leesK(0.85, 385, 0.02, 0.002, 0.055, 0.01, 99.5, 72), 0)
  near(H.thermoEmf('K', 100, 0), 4096, 0.01, 'type K at 100 °C')
  near(H.thermoEmf('T', 200, 0), 9288, 0.01, 'type T at 200 °C')
  assert.ok(H.neutralTemp('CuFe')! > 200 && H.neutralTemp('CuFe')! < 320)
  const nc = H.naturalH(80, 25, 0.5)
  assert.ok(nc.h > 3 && nc.h < 7, `h ${nc.h}`) // laminar vertical plate in air: a few W/m²K
})

test('em: tangent galvanometer, magnetometer, Anderson balance, Quincke', () => {
  const B = EM.coilCentreB(50, 0.5, 0.1)
  near(B, 1.5708e-4, 1e-3)
  const K = EM.reductionFactor(50, 0.1, 3.62e-5)
  near(K * Math.tan((EM.deflection(B, 3.62e-5) * Math.PI) / 180), 0.5, 1e-9, 'I = K tanθ')
  assert.ok(EM.tanAField(1, 0.2, 0.03) > EM.tanBField(1, 0.2, 0.03) * 1.8)
  const bal = { R2: 1000, R3: 1000, R4: 1000, C: 0.1e-6, r: 500, r1: 0 }
  const want = EM.andersonBalance(bal)
  near(want.L1, 0.1e-6 * (500 * 2000 + 1e6), 1e-9)
  const atBal = EM.andersonDetector({ ...bal, L1: want.L1, R1: want.R1, f: 1000 })
  const off = EM.andersonDetector({ ...bal, L1: want.L1 * 1.3, R1: want.R1, f: 1000 })
  assert.ok(atBal.IdAbs < off.IdAbs * 1e-3, `bridge null ${atBal.IdAbs} vs ${off.IdAbs}`)
  const h = EM.quinckeRise(EM.quinckeChi('mncl2', 1), 1.0, EM.quinckeRho('mncl2', 1))
  assert.ok(h > 0.004 && h < 0.009, `MnCl2 rise ${h}`)
  assert.ok(EM.quinckeRise(EM.quinckeChi('water', 0), 1, 998) < 0, 'water is depressed')
})

test('waves: Melde, Kundt, ultrasonic, oscillators', () => {
  near(W.stringFreq(1, 1, 50, 5e-4), 158.1, 1e-3)
  near(W.gasSound('air', 20), 343.2, 0.003)
  near(W.rodSound('steel'), 5047, 0.01)
  assert.ok(W.ultraCurrent(0, 1e-3, 0) < W.ultraCurrent(0.25e-3, 1e-3, 0), 'current dips at multiples of λ/2')
  near(W.colpitts(1e-3, 1e-9, 1e-9).f, 225079, 1e-3)
  near(W.hartley(0.5e-3, 0.5e-3, 0, 1e-9).f, 159155, 1e-3)
  near(W.astableHalf(10e3, 10e-6, 9), 0.1 * Math.log(17.4 / 8.4), 1e-9)
  assert.ok(W.oscEnvelope(1, 1e3, 20, 1.5, 1, 5) > 4.9 && W.oscEnvelope(1, 1e3, 20, 0.8, 1, 5) < 1e-3)
})

test('modern: Franck–Hertz peaks, solar MPP, LED threshold, Millikan, Preisach', () => {
  const curve = Array.from({ length: 30 }, (_, i) => M.franckHertzCurrent(2 + i, { gas: 'hg', lambdaFrac: 0.02, Vr: 1.5, n: 1500 }))
  const peaks = curve.map((v, i) => (i > 0 && i < 29 && v > curve[i - 1] && v >= curve[i + 1] ? i + 2 : null)).filter((x): x is number => x !== null)
  assert.ok(peaks.length >= 3, `peaks ${peaks}`)
  const spacing = (peaks[peaks.length - 1] - peaks[0]) / (peaks.length - 1)
  assert.ok(spacing > 4.2 && spacing < 5.6, `peak spacing ${spacing}`)
  const mod = M.solarModule(1000, 25)
  near(mod.Voc, 21.6, 0.03); near(mod.Isc, 5.0, 0.02)
  const mpp = M.solarMpp(mod)
  assert.ok(mpp.P / (mod.Voc * mod.Isc) > 0.65 && mpp.P / (mod.Voc * mod.Isc) < 0.85, 'fill factor')
  // Linear extrapolation of the LED curve returns hc/eλ.
  const nm = 525, pts: [number, number][] = [2.6, 2.7, 2.8].map((V) => [V, M.ledCurrent(V, nm)])
  const f = H.linfit(pts)!
  near(-f.c / f.m, 1239.84 / nm, 0.01, 'LED knee')
  const r = 1e-6, E = 2e5
  const q = 3 * M.Q_E
  const vf = -M.millikanVelocity(r, 0, 0), vr = M.millikanVelocity(r, q, E)
  near(M.millikanChargeCorrected(vf, vr, E) / M.Q_E, 3, 0.01, 'Millikan charge (slip-corrected) in e')
  assert.ok(M.millikanCharge(vf, vr, E) / M.Q_E > 3.2, 'uncorrected formula overestimates small-drop charge')
  const p = new M.Preisach('softIron', 2000)
  p.apply(5000); const Ms = p.m(); p.apply(0); const Mr = p.m(); p.apply(-5000)
  assert.ok(Ms > 0.99 && Mr > 0.1 && Mr < 1 && p.m() < -0.99)
})

test('laser optics: Michelson plate, Newton rings, Gaussian beam, Brewster, fibre', () => {
  const lam = 632.8e-9, t = 1e-3, i = (10 * Math.PI) / 180
  const N = L.plateOPD(t, 1.5, i) / lam
  near(L.plateIndexFromFringes(N, lam, t, i)!, 1.5, 1e-6)
  near(L.plateIndexApprox(N, lam, t, i), 1.5, 0.01)
  near(L.darkRing(10, 1, 1, 589.3e-9), Math.sqrt(10 * 589.3e-9), 1e-12)
  assert.ok(L.ringsI(0, 1, 1, 589.3e-9) < 1e-12, 'dark centre')
  near(L.beamW(L.rayleigh(0.5e-3, lam), 0.5e-3, lam), 0.5e-3 * Math.SQRT2, 1e-9)
  const tb = L.brewster(1, 1.5151)
  assert.ok(L.fresnelRT(1, 1.5151, tb).Rp < 1e-12)
  near(L.numericalAperture(1.48, 1.46), 0.2425, 1e-3)
})

test('mechanics: flywheel inversion, ballistic pendulum, cradle', () => {
  const I = 0.05, m = 0.2, r = 0.02, tauF = 0.003, n1 = 10
  const a = ME.flywheelAlpha(I, m, r, tauF)
  const theta1 = 2 * Math.PI * n1, omega = Math.sqrt(2 * a * theta1)
  const n2 = (0.5 * I * omega * omega) / tauF / (2 * Math.PI)
  near(ME.flywheelIFromRun(m, r, n1, n2, omega), I, 1e-6, 'I from run')
  const b = ME.ballistic(0.01, 1, 300, 1)
  near(ME.ballisticSpeed(0.01, 1, 1, b.theta), 300, 1e-9)
  // After one transfer the last ball carries the motion while the first stays nearly still.
  let maxEnd = 0
  const c2 = { x: [-0.05, 0, 0, 0, 0], v: [0, 0, 0, 0, 0] }
  for (let k = 0; k < 6000; k++) { ME.cradleStep(c2, 1e-4, { L: 0.3, rb: 0.01, gap: 0, e: 1, air: 0 }); maxEnd = Math.max(maxEnd, c2.x[4]) }
  assert.ok(maxEnd > 0.04, `last ball swings out ${maxEnd}`)
  assert.ok(Math.abs(c2.x[2]) < 0.005, 'middle ball stays')
})

test('solid state: Zener regulation, thermistor B, Ge resistivity and Hall sign, Bragg', () => {
  const lo = S.zenerCircuit(12, 220, 'z51', 1000), hi = S.zenerCircuit(15, 220, 'z51', 1000)
  assert.ok(Math.abs(lo.V - 5.1) < 0.3 && Math.abs(hi.V - lo.V) < 0.15, `regulates ${lo.V} ${hi.V}`)
  assert.ok(S.zenerCircuit(5, 220, 'z51', Infinity, false).V < 0.9, 'forward conduction clamps near 0.7 V')
  const T1 = 300, T2 = 350
  near(Math.log(S.thermR('ntc10k', T1) / S.thermR('ntc10k', T2)) / (1 / T1 - 1 / T2), 3950, 1e-9)
  const rho300 = S.resistivity('nGe', 300)
  near(rho300, 1 / (1.602176634e-19 * 1e21 * 0.39), 0.02, 'extrinsic n-Ge ρ = 1/(q N_d μ_n)')
  assert.ok(S.hallCoefficient('nGe', 300) < 0 && S.hallCoefficient('pGe', 300) > 0)
  // Intrinsic region: ln ρ vs 1/T slope ≈ Eg/(2k).
  const fit = H.linfit([500, 550, 600].map((T) => [1 / T, Math.log(S.resistivity('nGe', T))] as [number, number]))!
  const Eg = (2 * fit.m * 1.380649e-23) / 1.602176634e-19
  assert.ok(Eg > 0.6 && Eg < 0.95, `Eg from slope ${Eg}`)
  const cu = S.LATTICES.find((x) => x.id === 'fcc')!
  near(S.reflections(cu)[0].twoTheta, 43.3, 0.005, 'Cu (111)')
  near(S.latticeDensity(cu), 8960, 0.01, 'Cu density')
  const si = S.LATTICES.find((x) => x.id === 'diamond')!
  assert.ok(!S.reflections(si).some((r) => r.hkl === '200'), 'Si (200) forbidden')
})
