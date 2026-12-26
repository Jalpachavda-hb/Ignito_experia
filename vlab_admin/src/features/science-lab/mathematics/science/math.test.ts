/** Checks of the Mathematics Lab models against textbook values. Run: node --test math.test.ts */
import test from 'node:test'
import assert from 'node:assert/strict'
import * as LA from './linalg.ts'
import * as S from './stats.ts'
import * as Q from './queue.ts'

const near = (a: number, b: number, tol: number, msg = '') => assert.ok(Math.abs(a - b) <= tol, `${msg} ${a} vs ${b}`)
const nearV = (a: number[], b: number[], tol: number, msg = '') => a.forEach((x, i) => near(x, b[i], tol, `${msg}[${i}]`))
/** Eigenvectors are defined up to sign and scale. */
const parallel = (a: LA.Vec3, b: LA.Vec3) => LA.norm(LA.cross(LA.normalize(a), LA.normalize(b))) < 1e-6

test('vectors: magnitude, cross product, projection', () => {
  near(LA.norm([3, 4, 12]), 13, 1e-12)
  nearV(LA.cross([1, 0, 0], [0, 1, 0]), [0, 0, 1], 1e-12)
  nearV(LA.project([2, 3, 0], [1, 0, 0]), [2, 0, 0], 1e-12)
  near(LA.angle([1, 0, 0], [0, 1, 0]), Math.PI / 2, 1e-12)
})

test('matrices: determinant, inverse, rotation is orthogonal with det 1', () => {
  const A: LA.Mat3 = [[2, 0, 1], [1, 3, 2], [1, 1, 2]]
  near(LA.det(A), 6, 1e-12)
  const P = LA.matMul(A, LA.inverse(A)!)
  nearV(P.flat(), LA.I3().flat(), 1e-12)
  const R = LA.rotationAxis([1, 2, 3], 0.7)
  near(LA.det(R), 1, 1e-12)
  nearV(LA.matMul(R, LA.transpose(R)).flat(), LA.I3().flat(), 1e-12)
  near(LA.det(LA.reflection([1, 1, 0])), -1, 1e-12)
  assert.equal(LA.inverse([[1, 2, 3], [2, 4, 6], [0, 1, 1]]), null)
})

test('rank, nullity and the rank–nullity theorem', () => {
  const cases: [LA.Mat3, number][] = [[LA.I3(), 3], [[[1, 0, 0], [0, 1, 0], [0, 0, 0]], 2], [[[1, 2, 3], [2, 4, 6], [3, 6, 9]], 1], [[[0, 0, 0], [0, 0, 0], [0, 0, 0]], 0]]
  for (const [A, r] of cases) {
    assert.equal(LA.rank(A), r)
    const ns = LA.nullSpace(A)
    assert.equal(ns.length, 3 - r)
    for (const v of ns) nearV(LA.matVec(A, v as LA.Vec3), [0, 0, 0], 1e-12, 'Av = 0')
  }
  assert.equal(LA.spanDim([[1, 2, 3], [2, 4, 6]]), 1)
  assert.equal(LA.spanDim([[1, 0, 0], [0, 1, 0], [1, 1, 0]]), 2)
  const dep = LA.dependency([[1, 0, 0], [0, 1, 0], [1, 1, 0]])!
  nearV(LA.combo(dep, [[1, 0, 0], [0, 1, 0], [1, 1, 0]]), [0, 0, 0], 1e-12)
})

test('eigenvalues and eigenvectors: symmetric, triangular, rotation (complex), defective shear', () => {
  const A: LA.Mat3 = [[2, 1, 0], [1, 2, 0], [0, 0, 5]]
  const e = LA.eigen(A)
  const vals = e.map((x) => x.value.re).sort((a, b) => a - b)
  nearV(vals, [1, 3, 5], 1e-9)
  for (const g of e) for (const v of g.vectors) nearV(LA.matVec(A, v), LA.scale(v, g.value.re), 1e-8, 'Av = λv')
  assert.ok(parallel(e.find((g) => Math.abs(g.value.re - 3) < 1e-9)!.vectors[0], [1, 1, 0]))
  // rotation about z by 90°: eigenvalues 1, ±i
  const R = LA.rotation('z', Math.PI / 2)
  const er = LA.eigen(R)
  assert.equal(er.filter((g) => Math.abs(g.value.im) > 1e-9).length, 2)
  assert.ok(parallel(er.find((g) => Math.abs(g.value.im) < 1e-9)!.vectors[0], [0, 0, 1]))
  // shear: eigenvalue 1 with algebraic multiplicity 3, geometric multiplicity 2
  const Sh: LA.Mat3 = [[1, 1, 0], [0, 1, 0], [0, 0, 1]]
  const es = LA.eigen(Sh)
  assert.equal(es.length, 1)
  assert.equal(es[0].algebraic, 3)
  assert.equal(es[0].vectors.length, 2)
  // scalar matrix: every vector is an eigenvector
  assert.equal(LA.eigen([[2, 0, 0], [0, 2, 0], [0, 0, 2]])[0].vectors.length, 3)
})

test('linear systems: unique, line, plane, inconsistent', () => {
  const u = LA.solveSystem([[1, 1, 1], [0, 2, 5], [2, 5, -1]], [6, -4, 27])
  assert.equal(u.kind, 'unique')
  nearV(u.particular!, [5, 3, -2], 1e-9)
  const l = LA.solveSystem([[1, 0, 0], [0, 1, 0], [1, 1, 0]], [1, 2, 3])
  assert.equal(l.kind, 'line')
  nearV(l.directions[0], [0, 0, 1], 1e-12)
  assert.equal(LA.solveSystem([[1, 1, 1], [2, 2, 2], [3, 3, 3]], [1, 2, 3]).kind, 'plane')
  const n = LA.solveSystem([[1, 1, 1], [1, 1, 1], [0, 0, 1]], [1, 2, 0])
  assert.equal(n.kind, 'none')
  assert.equal(LA.planePair([1, 1, 1], 1, [2, 2, 2], 3), 'parallel')
  assert.equal(LA.planePair([1, 1, 1], 1, [2, 2, 2], 2), 'coincident')
  const li = LA.planeIntersection([1, 0, 0], 1, [0, 1, 0], 2)!
  near(li.point[0], 1, 1e-12); near(li.point[1], 2, 1e-12)
  assert.ok(parallel(li.dir, [0, 0, 1]))
})

test('ODE: RK4 reproduces exponential decay and a harmonic oscillator', () => {
  let x: LA.Vec3 = [1, 0, 0]
  const A: LA.Mat3 = [[0, 1, 0], [-1, 0, 0], [0, 0, -1]]
  let z: LA.Vec3 = [0, 0, 1]
  for (let i = 0; i < 1000; i++) { x = LA.rk4Vec((v) => LA.matVec(A, v), x, i * 0.01, 0.01); z = LA.rk4Vec((v) => LA.matVec(A, v), z, 0, 0.01) }
  near(x[0], Math.cos(10), 1e-8); near(x[1], -Math.sin(10), 1e-8); near(z[2], Math.exp(-10), 1e-9)
  assert.match(LA.classifyEquilibrium([[-1, 0, 0], [0, -2, 0], [0, 0, -3]]), /stable node/)
  assert.match(LA.classifyEquilibrium([[1, 0, 0], [0, -2, 0], [0, 0, -3]]), /saddle/)
  assert.match(LA.classifyEquilibrium([[0, 1, 0], [-1, 0, 0], [0, 0, -1]]), /degenerate|centre|stable/)
})

test('special functions and distributions match tables', () => {
  near(S.normCdf(1.96), 0.975002, 1e-6)
  near(S.normInv(0.975), 1.959964, 1e-6)
  near(S.normInv(0.001), -3.090232, 1e-6)
  near(S.tInv(0.975, 10), 2.228139, 1e-5)
  near(S.tCdf(2.0, 5), 0.949030, 1e-5)
  near(S.chi2Cdf(3.841459, 1), 0.95, 1e-6)
  near(Math.exp(S.logGamma(5)), 24, 1e-9)
  near(S.binomPmf(3, 10, 0.5), 120 / 1024, 1e-12)
  near(S.poissonCdf(2, 3), Math.exp(-3) * (1 + 3 + 4.5), 1e-12)
  // densities integrate to 1
  let s = 0
  for (let x = -8; x <= 8; x += 0.001) s += S.normPdf(x) * 0.001
  near(s, 1, 1e-6)
  s = 0
  for (let x = 0.0005; x < 1; x += 0.001) s += S.betaPdf(x, 2, 5) * 0.001
  near(s, 1, 1e-4)
})

test('samplers have the right mean and variance', () => {
  const rng = S.makeRng(42)
  const N = 40000
  const check = (f: () => number, m: number, v: number, msg: string) => {
    const xs = Array.from({ length: N }, f)
    near(S.mean(xs), m, 4 * Math.sqrt(v / N) + 1e-9, `${msg} mean`)
    near(S.variance(xs), v, v * 0.06, `${msg} variance`)
  }
  check(() => S.randNormal(rng, 3, 2), 3, 4, 'normal')
  check(() => S.randExp(rng, 0.5), 2, 4, 'exponential')
  check(() => S.randPoisson(rng, 4), 4, 4, 'poisson')
  check(() => S.randBinomial(rng, 20, 0.3), 6, 4.2, 'binomial')
  check(() => S.randGamma(rng, 3, 2), 1.5, 0.75, 'gamma')
  check(() => S.randErlang(rng, 4, 2), 2, 1, 'erlang')
})

test('descriptive statistics, intervals and tests', () => {
  const d = S.describe([2, 4, 4, 4, 5, 5, 7, 9])
  near(d.mean, 5, 1e-12); near(d.populationSd, 2, 1e-12); near(d.median, 4.5, 1e-12)
  assert.deepEqual(d.modes, [4])
  near(d.q1, 4, 1e-12); near(d.q3, 5.5, 1e-12)
  const ci = S.meanCI(50, 10, 25, 0.95, true)
  near(ci.half, 1.959964 * 2, 1e-5)
  const t = S.meanTest(52, 50, 5, 25, 0.05, 'two', false)
  near(t.stat, 2, 1e-12)
  near(t.p, 0.05694, 1e-4)
  assert.equal(t.reject, false)
  near(S.zPower(0, 0, 1, 10, 0.05, 'two'), 0.05, 1e-6)
})

test('correlation and least squares', () => {
  const x = [1, 2, 3, 4, 5], y = [2.1, 3.9, 6.2, 7.8, 10.1]
  const f = S.linearFit(x, y)
  near(f.b1, 1.99, 1e-9); near(f.b0, 0.05, 1e-9)
  assert.ok(f.r2 > 0.99)
  near(S.pearson(x, x.map((v) => -3 * v + 1)), -1, 1e-12)
  near(S.spearman([1, 2, 3, 4], [1, 4, 9, 16]), 1, 1e-12)
  const x1 = [0, 1, 0, 1, 2, 3], x2 = [0, 0, 1, 1, 2, 1], yy = x1.map((a, i) => 1 + 2 * a - 3 * x2[i])
  const p = S.planeFit(x1, x2, yy)
  near(p.b0, 1, 1e-9); near(p.b1, 2, 1e-9); near(p.b2, -3, 1e-9); near(p.r2, 1, 1e-12)
  assert.equal(S.cholesky3([[1, 0.9, 0.9], [0.9, 1, -0.9], [0.9, -0.9, 1]]), null)
})

const P = (o: Partial<Q.QueueParams>): Q.QueueParams => ({ lambda: 4, mu: 5, c: 2, K: 5, N: 5, k: 3, cv: 1, ...o })

test('queuing formulas: M/M/1, M/M/c (Erlang C), M/M/1/K, Erlang B, M/D/1, finite source', () => {
  const m = Q.queueMetrics(Q.findModel('mm1'), P({}))
  near(m.rho, 0.8, 1e-12); near(m.L, 4, 1e-9); near(m.Lq, 3.2, 1e-9); near(m.W, 1, 1e-9); near(m.Wq, 0.8, 1e-9)
  // M/M/2, λ = 4, μ = 3: a = 4/3, ρ = 2/3, P0 = 0.2, Lq = 1.0667
  const c = Q.queueMetrics(Q.findModel('mmc'), P({ lambda: 4, mu: 3, c: 2 }))
  near(c.P0, 0.2, 1e-9); near(c.Lq, 16 / 15, 1e-9); near(c.utilization, 2 / 3, 1e-9)
  near(Q.erlangC(2, 4 / 3), 8 / 15, 1e-9)
  // M/M/1/K with ρ = 1: uniform distribution over 0..K
  const k = Q.queueMetrics(Q.findModel('mm1k'), P({ lambda: 2, mu: 2, K: 4 }))
  near(k.pBlock, 0.2, 1e-12); near(k.L, 2, 1e-12)
  // Erlang B, c = 2, a = 1: B = 0.2
  near(Q.queueMetrics(Q.findModel('mmcc'), P({ lambda: 1, mu: 1, c: 2 })).pBlock, 0.2, 1e-12)
  near(Q.erlangB(5, 3), 0.11005, 1e-5)
  // M/D/1 waits half as long as M/M/1
  near(Q.queueMetrics(Q.findModel('md1'), P({})).Lq, 1.6, 1e-9)
  near(Q.queueMetrics(Q.findModel('mg1'), P({ cv: 1 })).Lq, 3.2, 1e-9)
  near(Q.queueMetrics(Q.findModel('mek1'), P({ k: 1 })).Lq, 3.2, 1e-9)
  near(Q.queueMetrics(Q.findModel('mminf'), P({})).L, 0.8, 1e-12)
  // machine repair: N = 2, c = 1, λ = μ = 1: p = (1, 2, 2)/5, L = 6/5
  const f = Q.queueMetrics(Q.findModel('finite'), P({ lambda: 1, mu: 1, c: 1, N: 2 }))
  near(f.L, 1.2, 1e-12); near(f.lambdaEff, 0.8, 1e-12)
  assert.equal(Q.queueMetrics(Q.findModel('mm1'), P({ lambda: 6 })).stable, false)
})

test('queue simulation converges to the analytic values (law of large numbers)', () => {
  const cases: [Q.QueueModelId, Partial<Q.QueueParams>, number][] = [
    ['mm1', { lambda: 3, mu: 5 }, 0.12], ['mmc', { lambda: 4, mu: 3, c: 2 }, 0.12], ['mm1k', { lambda: 4, mu: 4, K: 4 }, 0.08], ['md1', { lambda: 3, mu: 5 }, 0.12], ['finite', { lambda: 0.5, mu: 2, c: 1, N: 4 }, 0.1], ['mminf', { lambda: 3, mu: 1 }, 0.08],
  ]
  for (const [id, o, rel] of cases) {
    const model = Q.findModel(id), params = P(o)
    const sim = new Q.QueueSimulation(model, params, 7)
    for (let i = 0; i < 2000; i++) sim.advance(10)
    const st = sim.stats(), th = Q.queueMetrics(model, params)
    near(st.L, th.L, Math.max(0.05, th.L * rel), `${id} L`)
    if (th.Lq > 0.05) near(st.Lq, th.Lq, th.Lq * rel * 1.5, `${id} Lq`)
    if (th.pBlock > 0) near(st.pBlock, th.pBlock, 0.02, `${id} blocking`)
    // Little's law holds in the simulation itself
    near(st.L, (st.arrivals - st.rejected) / st.time * st.W, Math.max(0.05, st.L * 0.05), `${id} Little`)
  }
})
