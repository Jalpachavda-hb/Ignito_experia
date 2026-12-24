/**
 * Linear algebra on R³ for the Mathematics Lab: vectors, 3×3 matrices, row reduction, rank, null and column
 * spaces, eigenvalues (exact cubic) and eigenvectors, classification of 3×3 linear systems, and RK4 for x' = f(x, t).
 * Pure functions, no UI. Matrices are row-major number[3][3].
 */
export type Vec3 = [number, number, number]
export type Mat3 = [Vec3, Vec3, Vec3]
export type Complex = { re: number; im: number }

/* ───────── vectors ───────── */
export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k]
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const norm = (a: Vec3) => Math.hypot(a[0], a[1], a[2])
export const normalize = (a: Vec3): Vec3 => { const n = norm(a); return n > 1e-12 ? scale(a, 1 / n) : [0, 0, 0] }
export const lerpV = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
/** Σ cᵢ vᵢ */
export const combo = (cs: number[], vs: Vec3[]): Vec3 => vs.reduce<Vec3>((s, v, i) => add(s, scale(v, cs[i] ?? 0)), [0, 0, 0])
/** Angle between two vectors in radians (0 if either is zero). */
export const angle = (a: Vec3, b: Vec3) => { const n = norm(a) * norm(b); return n > 1e-12 ? Math.acos(Math.max(-1, Math.min(1, dot(a, b) / n))) : 0 }
/** Projection of a onto the line spanned by b. */
export const project = (a: Vec3, b: Vec3): Vec3 => { const bb = dot(b, b); return bb > 1e-12 ? scale(b, dot(a, b) / bb) : [0, 0, 0] }

/* ───────── matrices ───────── */
export const I3 = (): Mat3 => [[1, 0, 0], [0, 1, 0], [0, 0, 1]]
export const cloneM = (A: Mat3): Mat3 => A.map((r) => [...r]) as Mat3
export const matVec = (A: Mat3, v: Vec3): Vec3 => [dot(A[0], v), dot(A[1], v), dot(A[2], v)]
export const transpose = (A: Mat3): Mat3 => [[A[0][0], A[1][0], A[2][0]], [A[0][1], A[1][1], A[2][1]], [A[0][2], A[1][2], A[2][2]]]
export const matMul = (A: Mat3, B: Mat3): Mat3 => { const Bt = transpose(B); return A.map((r) => Bt.map((c) => dot(r, c))) as Mat3 }
export const column = (A: Mat3, j: number): Vec3 => [A[0][j], A[1][j], A[2][j]]
export const fromColumns = (c0: Vec3, c1: Vec3, c2: Vec3): Mat3 => transpose([c0, c1, c2])
export const trace = (A: Mat3) => A[0][0] + A[1][1] + A[2][2]
export const det = (A: Mat3) => dot(A[0], cross(A[1], A[2]))
export const lerpM = (A: Mat3, B: Mat3, t: number): Mat3 => A.map((r, i) => r.map((x, j) => x + (B[i][j] - x) * t)) as Mat3
export const maxAbs = (A: number[][]) => Math.max(...A.flat().map(Math.abs))
export function inverse(A: Mat3): Mat3 | null {
  const d = det(A)
  if (Math.abs(d) < 1e-12 * Math.max(1, maxAbs(A)) ** 3) return null
  const c0 = cross(A[1], A[2]), c1 = cross(A[2], A[0]), c2 = cross(A[0], A[1])
  return transpose([c0, c1, c2]).map((r) => r.map((x) => x / d)) as Mat3
}

/* ───────── rotations and standard transformations ───────── */
export function rotation(axis: 'x' | 'y' | 'z', theta: number): Mat3 {
  const c = Math.cos(theta), s = Math.sin(theta)
  if (axis === 'x') return [[1, 0, 0], [0, c, -s], [0, s, c]]
  if (axis === 'y') return [[c, 0, s], [0, 1, 0], [-s, 0, c]]
  return [[c, -s, 0], [s, c, 0], [0, 0, 1]]
}
/** Rotation by θ about an arbitrary unit axis (Rodrigues). */
export function rotationAxis(axis: Vec3, theta: number): Mat3 {
  const [x, y, z] = normalize(axis), c = Math.cos(theta), s = Math.sin(theta), C = 1 - c
  return [[c + x * x * C, x * y * C - z * s, x * z * C + y * s], [y * x * C + z * s, c + y * y * C, y * z * C - x * s], [z * x * C - y * s, z * y * C + x * s, c + z * z * C]]
}
/** Householder reflection across the plane with normal n: I − 2nnᵀ/|n|². */
export function reflection(n: Vec3): Mat3 {
  const u = normalize(n)
  return I3().map((r, i) => r.map((x, j) => x - 2 * u[i] * u[j])) as Mat3
}

/* ───────── row reduction ───────── */
/** Reduced row-echelon form with partial pivoting. `tol` is relative to the largest entry. */
export function rref(M: number[][], tol = 1e-9) {
  const R = M.map((r) => [...r])
  const rows = R.length, cols = R[0]?.length ?? 0
  const eps = tol * Math.max(1, maxAbs(R))
  const pivots: number[] = []
  let r = 0
  for (let c = 0; c < cols && r < rows; c++) {
    let p = r
    for (let i = r + 1; i < rows; i++) if (Math.abs(R[i][c]) > Math.abs(R[p][c])) p = i
    if (Math.abs(R[p][c]) <= eps) continue
    ;[R[r], R[p]] = [R[p], R[r]]
    const pv = R[r][c]
    for (let j = 0; j < cols; j++) R[r][j] /= pv
    for (let i = 0; i < rows; i++) if (i !== r && R[i][c] !== 0) { const f = R[i][c]; for (let j = 0; j < cols; j++) R[i][j] -= f * R[r][j] }
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) if (Math.abs(R[i][j]) < eps) R[i][j] = 0
    pivots.push(c)
    r++
  }
  return { R, pivots }
}
export const rank = (M: number[][], tol = 1e-9) => rref(M, tol).pivots.length
/** Basis of the null space {x : Mx = 0} (columns of length M[0].length). */
export function nullSpace(M: number[][], tol = 1e-9): number[][] {
  const { R, pivots } = rref(M, tol)
  const n = M[0].length
  const free = Array.from({ length: n }, (_, j) => j).filter((j) => !pivots.includes(j))
  return free.map((f) => {
    const x = new Array(n).fill(0)
    x[f] = 1
    pivots.forEach((pc, i) => { x[pc] = -R[i][f] })
    return x
  })
}
/** Basis of the column space: the pivot columns of A. */
export const columnSpace = (A: Mat3, tol = 1e-9): Vec3[] => rref(A, tol).pivots.map((j) => column(A, j))
/** Dimension of span{v₁,…,vₖ}. */
export const spanDim = (vs: Vec3[], tol = 1e-9) => (vs.length ? rank(transpose3xN(vs), tol) : 0)
const transpose3xN = (vs: Vec3[]) => [0, 1, 2].map((i) => vs.map((v) => v[i]))
/** A non-trivial dependency relation Σ cᵢ vᵢ = 0 when the vectors are dependent (null otherwise). */
export function dependency(vs: Vec3[], tol = 1e-9): number[] | null {
  if (!vs.length) return null
  const ns = nullSpace(transpose3xN(vs), tol)
  return ns.length ? ns[0] : null
}
/** Gram–Schmidt orthonormal basis of span(vs). */
export function orthonormalBasis(vs: Vec3[], tol = 1e-9): Vec3[] {
  const out: Vec3[] = []
  for (const v of vs) {
    let w = v
    for (const q of out) w = sub(w, scale(q, dot(w, q)))
    if (norm(w) > tol * Math.max(1, norm(v))) out.push(normalize(w))
  }
  return out
}
/** Orthogonal projection of x onto span(basis) (basis orthonormal). */
export const projectOnto = (x: Vec3, basis: Vec3[]): Vec3 => basis.reduce<Vec3>((s, q) => add(s, scale(q, dot(x, q))), [0, 0, 0])
/** Distance from x to the subspace spanned by `basis` (orthonormal). */
export const distanceTo = (x: Vec3, basis: Vec3[]) => norm(sub(x, projectOnto(x, basis)))
/** Unit vector orthogonal to v. */
export function perpendicular(v: Vec3): Vec3 {
  const a: Vec3 = Math.abs(v[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]
  return normalize(cross(v, a))
}

/* ───────── eigenvalues ───────── */
/** Roots of x³ + a x² + b x + c (all three, real or complex). */
export function cubicRoots(a: number, b: number, c: number): Complex[] {
  const p = b - (a * a) / 3, q = (2 * a ** 3) / 27 - (a * b) / 3 + c
  const shift = -a / 3
  const disc = (q / 2) ** 2 + (p / 3) ** 3
  const scaleRef = Math.max(1, Math.abs(p) ** 1.5, Math.abs(q))
  if (Math.abs(disc) < 1e-12 * scaleRef ** 2) {
    // repeated roots
    const u = Math.cbrt(-q / 2)
    return [{ re: 2 * u + shift, im: 0 }, { re: -u + shift, im: 0 }, { re: -u + shift, im: 0 }]
  }
  if (disc < 0) {
    const r = Math.sqrt(-(p ** 3) / 27), phi = Math.acos(Math.max(-1, Math.min(1, -q / (2 * r)))), m = 2 * Math.cbrt(r)
    return [0, 1, 2].map((k) => ({ re: m * Math.cos((phi + 2 * Math.PI * k) / 3) + shift, im: 0 }))
  }
  const sd = Math.sqrt(disc), u = Math.cbrt(-q / 2 + sd), v = Math.cbrt(-q / 2 - sd)
  return [{ re: u + v + shift, im: 0 }, { re: -(u + v) / 2 + shift, im: (Math.sqrt(3) / 2) * (u - v) }, { re: -(u + v) / 2 + shift, im: -(Math.sqrt(3) / 2) * (u - v) }]
}
/** Characteristic polynomial det(λI − A) = λ³ − tr λ² + c₂ λ − det: returns [−tr, c₂, −det]. */
export function charPoly(A: Mat3): [number, number, number] {
  const c2 = A[0][0] * A[1][1] - A[0][1] * A[1][0] + A[0][0] * A[2][2] - A[0][2] * A[2][0] + A[1][1] * A[2][2] - A[1][2] * A[2][1]
  return [-trace(A), c2, -det(A)]
}
export type Eigen = { value: Complex; vectors: Vec3[]; algebraic: number }
/** Eigenvalues with their (real) eigenspaces; repeated values are grouped. Complex pairs have no real eigenvectors. */
export function eigen(A: Mat3): Eigen[] {
  const [a, b, c] = charPoly(A)
  const roots = cubicRoots(a, b, c).map((r) => polish(A, r))
  const s = Math.max(1, maxAbs(A))
  const groups: Eigen[] = []
  for (const r of roots) {
    const g = groups.find((x) => Math.hypot(x.value.re - r.re, x.value.im - r.im) < 1e-6 * s)
    if (g) { g.algebraic++; continue }
    groups.push({ value: r, vectors: [], algebraic: 1 })
  }
  for (const g of groups) {
    if (Math.abs(g.value.im) > 1e-9 * s) continue
    const M = A.map((row, i) => row.map((x, j) => x - (i === j ? g.value.re : 0)))
    // a looser tolerance for numerically repeated roots
    let ns = nullSpace(M, 1e-7)
    if (!ns.length) ns = nullSpace(M, 1e-5)
    if (!ns.length) {
      // rank 3 by rounding: the largest cross product of two rows is the eigenvector of a rank-2 matrix
      const cs = [cross(M[0] as Vec3, M[1] as Vec3), cross(M[0] as Vec3, M[2] as Vec3), cross(M[1] as Vec3, M[2] as Vec3)].sort((x, y) => norm(y) - norm(x))
      ns = [cs[0]]
    }
    g.vectors = orthonormalBasis(ns as Vec3[])
  }
  return groups
}
/** One Newton step on the characteristic polynomial to tidy a real root. */
function polish(A: Mat3, r: Complex): Complex {
  if (Math.abs(r.im) > 1e-12) return r
  const [a, b, c] = charPoly(A)
  let x = r.re
  for (let i = 0; i < 3; i++) {
    const f = x ** 3 + a * x * x + b * x + c, d = 3 * x * x + 2 * a * x + b
    if (Math.abs(d) < 1e-12) break
    const nx = x - f / d
    if (!Number.isFinite(nx)) break
    x = nx
  }
  return { re: x, im: 0 }
}

/* ───────── linear systems Ax = b ───────── */
export type SystemKind = 'unique' | 'line' | 'plane' | 'all' | 'none'
export type SystemSolution = { kind: SystemKind; rankA: number; rankAug: number; particular: Vec3 | null; directions: Vec3[] }
/** Solves A x = b: solution set = particular + span(directions), or none when inconsistent. */
export function solveSystem(A: Mat3, b: Vec3, tol = 1e-9): SystemSolution {
  const aug = A.map((r, i) => [...r, b[i]])
  const rA = rank(A, tol), { R, pivots } = rref(aug, tol)
  const rAug = pivots.length
  if (rAug > rA) return { kind: 'none', rankA: rA, rankAug: rAug, particular: null, directions: [] }
  const x: Vec3 = [0, 0, 0]
  pivots.forEach((pc, i) => { if (pc < 3) x[pc] = R[i][3] })
  const dirs = nullSpace(A, tol) as Vec3[]
  const kind: SystemKind = dirs.length === 0 ? 'unique' : dirs.length === 1 ? 'line' : dirs.length === 2 ? 'plane' : 'all'
  return { kind, rankA: rA, rankAug: rAug, particular: x, directions: dirs }
}
/** Relation of two planes n₁·x = d₁ and n₂·x = d₂. */
export function planePair(n1: Vec3, d1: number, n2: Vec3, d2: number): 'intersect' | 'parallel' | 'coincident' {
  if (norm(cross(n1, n2)) > 1e-9 * Math.max(1, norm(n1) * norm(n2))) return 'intersect'
  const k = Math.abs(n2[0]) > 1e-12 ? n1[0] / n2[0] : Math.abs(n2[1]) > 1e-12 ? n1[1] / n2[1] : n1[2] / n2[2]
  return Math.abs(d1 - k * d2) < 1e-9 * Math.max(1, Math.abs(d1)) ? 'coincident' : 'parallel'
}
/** Line of intersection of two non-parallel planes: point and direction. */
export function planeIntersection(n1: Vec3, d1: number, n2: Vec3, d2: number): { point: Vec3; dir: Vec3 } | null {
  const dir = cross(n1, n2)
  const dd = dot(dir, dir)
  if (dd < 1e-12) return null
  // point = (d1 (n2×dir) + d2 (dir×n1)) / |dir|²
  const point = scale(add(scale(cross(n2, dir), d1), scale(cross(dir, n1), d2)), 1 / dd)
  return { point, dir: normalize(dir) }
}

/* ───────── differential equations ───────── */
export function rk4Vec(f: (x: Vec3, t: number) => Vec3, x: Vec3, t: number, h: number): Vec3 {
  const k1 = f(x, t)
  const k2 = f(add(x, scale(k1, h / 2)), t + h / 2)
  const k3 = f(add(x, scale(k2, h / 2)), t + h / 2)
  const k4 = f(add(x, scale(k3, h)), t + h)
  return add(x, scale(add(add(k1, scale(k2, 2)), add(scale(k3, 2), k4)), h / 6))
}
/** Stability class of the origin for x' = Ax from its eigenvalues. */
export function classifyEquilibrium(A: Mat3): string {
  const ev = eigen(A).flatMap((e) => Array(e.algebraic).fill(e.value) as Complex[])
  const re = ev.map((e) => e.re), complex = ev.some((e) => Math.abs(e.im) > 1e-9)
  const eps = 1e-9 * Math.max(1, maxAbs(A))
  if (re.every((r) => r < -eps)) return complex ? 'stable spiral (asymptotically stable)' : 'stable node (asymptotically stable)'
  if (re.every((r) => r > eps)) return complex ? 'unstable spiral' : 'unstable node'
  if (re.some((r) => r > eps) && re.some((r) => r < -eps)) return complex ? 'saddle-focus (unstable)' : 'saddle (unstable)'
  return complex ? 'centre: closed orbits (neutrally stable)' : 'degenerate (zero eigenvalue)'
}

/** Formats a number compactly for matrix displays. */
export const num = (x: number, d = 2) => { const v = Math.abs(x) < 5e-10 ? 0 : x; return Number(v.toFixed(d)).toString().replace(/^-/, '−') }
export const vecStr = (v: Vec3, d = 2) => `(${v.map((x) => num(x, d)).join(', ')})`
export const complexStr = (z: Complex, d = 3) => Math.abs(z.im) < 1e-9 ? num(z.re, d) : `${num(z.re, d)} ${z.im < 0 ? '−' : '+'} ${num(Math.abs(z.im), d)}i`
