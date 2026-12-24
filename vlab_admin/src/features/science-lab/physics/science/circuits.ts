/**
 * Circuit solver by modified nodal analysis (MNA). Components connect grid nodes; the solver builds
 * G·v = i with voltage sources as extra unknowns, so Kirchhoff's current and voltage laws hold
 * exactly. Capacitors use the backward-Euler companion model (G = C/Δt in parallel with a current
 * source), so charging and discharging follow V = V₀(1 − e^(−t/RC)) as Δt → 0.
 */
export type CompKind = 'wire' | 'resistor' | 'bulb' | 'battery' | 'switch' | 'capacitor' | 'ammeter' | 'voltmeter' | 'diode'
export type Component = {
  id: string; kind: CompKind; a: string; b: string
  /** resistor/bulb: Ω · battery: emf (V) · capacitor: F */
  value: number
  /** battery internal resistance (Ω) */
  r?: number
  closed?: boolean
  /** capacitor voltage state Va − Vb */
  vc?: number
}
export type Solution = { ok: boolean; reason?: string; v: Record<string, number>; i: Record<string, number>; vdrop: Record<string, number>; power: Record<string, number>; shortCircuit: string[] }

const WIRE_R = 1e-3 // Ω, so wires and closed switches stay in the conductance matrix
const GMIN = 1e-9 // S, from every node to ground: keeps floating nodes solvable
const VOLTMETER_R = 1e7
const AMMETER_R = 1e-3
const OPEN_R = 1e12

/** Effective conductance of a component in this step (diode handled by the caller's iteration). */
function conductance(c: Component, dt: number, diodeOn: Record<string, boolean>) {
  switch (c.kind) {
    case 'wire': return 1 / WIRE_R
    case 'resistor': case 'bulb': return 1 / Math.max(1e-6, c.value)
    case 'switch': return c.closed ? 1 / WIRE_R : 1 / OPEN_R
    case 'ammeter': return 1 / AMMETER_R
    case 'voltmeter': return 1 / VOLTMETER_R
    case 'capacitor': return dt > 0 ? c.value / dt : 1 / OPEN_R
    case 'diode': return diodeOn[c.id] ? 1 / 0.5 : 1 / OPEN_R
    default: return 0
  }
}

function gauss(A: number[][], b: number[]): number[] | null {
  const n = b.length
  for (let col = 0; col < n; col++) {
    let piv = col
    for (let r = col + 1; r < n; r++) if (Math.abs(A[r][col]) > Math.abs(A[piv][col])) piv = r
    if (Math.abs(A[piv][col]) < 1e-18) return null
    ;[A[col], A[piv]] = [A[piv], A[col]];[b[col], b[piv]] = [b[piv], b[col]]
    for (let r = col + 1; r < n; r++) {
      const f = A[r][col] / A[col][col]
      if (f === 0) continue
      for (let k = col; k < n; k++) A[r][k] -= f * A[col][k]
      b[r] -= f * b[col]
    }
  }
  const x = new Array(n).fill(0)
  for (let r = n - 1; r >= 0; r--) { let s = b[r]; for (let k = r + 1; k < n; k++) s -= A[r][k] * x[k]; x[r] = s / A[r][r] }
  return x
}

/**
 * Solve the circuit. `ground` is the reference node (defaults to the negative terminal of the first
 * battery). dt > 0 enables capacitor dynamics; dt = 0 treats capacitors as open (DC steady state).
 */
export function solve(comps: Component[], dt = 0, groundNode?: string): Solution {
  const nodes = [...new Set(comps.flatMap((c) => [c.a, c.b]))]
  const ground = groundNode ?? comps.find((c) => c.kind === 'battery')?.b ?? nodes[0]
  const idx = new Map<string, number>()
  nodes.filter((n) => n !== ground).forEach((n, i) => idx.set(n, i))
  const batteries = comps.filter((c) => c.kind === 'battery')
  const N = idx.size, M = batteries.length
  const diodeOn: Record<string, boolean> = Object.fromEntries(comps.filter((c) => c.kind === 'diode').map((c) => [c.id, true]))
  let x: number[] | null = null
  for (let iter = 0; iter < 8; iter++) {
    const A = Array.from({ length: N + M }, () => new Array(N + M).fill(0))
    const z = new Array(N + M).fill(0)
    const stamp = (a: string, b: string, g: number) => {
      const ia = idx.get(a), ib = idx.get(b)
      if (ia != null) A[ia][ia] += g
      if (ib != null) A[ib][ib] += g
      if (ia != null && ib != null) { A[ia][ib] -= g; A[ib][ia] -= g }
    }
    const inject = (n: string, I: number) => { const i = idx.get(n); if (i != null) z[i] += I }
    for (let i = 0; i < N; i++) A[i][i] += GMIN
    for (const c of comps) {
      if (c.kind === 'battery') continue
      const g = conductance(c, dt, diodeOn)
      stamp(c.a, c.b, g)
      if (c.kind === 'capacitor' && dt > 0) { const Ieq = g * (c.vc ?? 0); inject(c.a, Ieq); inject(c.b, -Ieq) }
      if (c.kind === 'diode' && diodeOn[c.id]) { const Ieq = 0.7 / 0.5; inject(c.a, Ieq); inject(c.b, -Ieq) } // I = (V − 0.7)/0.5: companion source
    }
    // Battery: ideal source in series with internal resistance → Norton equivalent when r > 0.
    batteries.forEach((c, k) => {
      const r = c.r ?? 0
      if (r > 1e-6) {
        // Represent with an MNA source row anyway, but series r handled via an internal node is avoided:
        // use the Thevenin form Va − Vb + r·I = emf.
        const ia = idx.get(c.a), ib = idx.get(c.b), row = N + k
        if (ia != null) { A[ia][row] += 1; A[row][ia] += 1 }
        if (ib != null) { A[ib][row] -= 1; A[row][ib] -= 1 }
        A[row][row] -= r
        z[row] = c.value
      } else {
        const ia = idx.get(c.a), ib = idx.get(c.b), row = N + k
        if (ia != null) { A[ia][row] += 1; A[row][ia] += 1 }
        if (ib != null) { A[ib][row] -= 1; A[row][ib] -= 1 }
        z[row] = c.value
      }
    })
    x = gauss(A, z)
    if (!x) return { ok: false, reason: 'The circuit cannot be solved (an ideal source is shorted or sources conflict).', v: {}, i: {}, vdrop: {}, power: {}, shortCircuit: [] }
    // Diode state update: on if forward current positive, else off.
    let changed = false
    for (const c of comps.filter((q) => q.kind === 'diode')) {
      const va = c.a === ground ? 0 : x[idx.get(c.a)!], vb = c.b === ground ? 0 : x[idx.get(c.b)!]
      const on = diodeOn[c.id] ? (va - vb - 0.7) / 0.5 > 0 : va - vb > 0.7
      if (on !== diodeOn[c.id]) { diodeOn[c.id] = on; changed = true }
    }
    if (!changed) break
  }
  const V = (n: string) => (n === ground ? 0 : x![idx.get(n)!])
  const v: Record<string, number> = Object.fromEntries(nodes.map((n) => [n, V(n)]))
  const i: Record<string, number> = {}, vdrop: Record<string, number> = {}, power: Record<string, number> = {}
  const shortCircuit: string[] = []
  for (const c of comps) {
    const dv = V(c.a) - V(c.b)
    vdrop[c.id] = dv
    if (c.kind === 'battery') {
      // Source row unknown is the current entering terminal a from the circuit; delivered current flows out of a.
      const I = -x![N + batteries.indexOf(c)]
      i[c.id] = I
      power[c.id] = c.value * I
      if ((c.r ?? 0) < 0.05 && Math.abs(I) > 20) shortCircuit.push(c.id)
    } else if (c.kind === 'capacitor') {
      i[c.id] = dt > 0 ? (c.value / dt) * (dv - (c.vc ?? 0)) : 0
      power[c.id] = dv * i[c.id]
    } else if (c.kind === 'diode') {
      i[c.id] = diodeOn[c.id] ? (dv - 0.7) / 0.5 : dv / OPEN_R
      power[c.id] = dv * i[c.id]
    } else {
      const g = conductance(c, dt, diodeOn)
      i[c.id] = dv * g
      power[c.id] = dv * dv * g
    }
  }
  return { ok: true, v, i, vdrop, power, shortCircuit }
}

/** Advance capacitor states after a transient solve. */
export function updateCapacitors(comps: Component[], sol: Solution) {
  for (const c of comps) if (c.kind === 'capacitor' && sol.ok) c.vc = sol.vdrop[c.id]
}

export const seriesR = (...r: number[]) => r.reduce((a, b) => a + b, 0)
export const parallelR = (...r: number[]) => 1 / r.reduce((a, b) => a + 1 / b, 0)
