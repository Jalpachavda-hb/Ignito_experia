/** Thermal physics: conduction (FTCS), radiation, expansion, calorimetry and ideal-gas heat engines. */
export const SIGMA = 5.670374419e-8

/** Conductivity k (W/m·K), density ρ (kg/m³), specific heat c (J/kg·K), linear expansion α (1/K), emissivity ε. */
export const MATERIALS = {
  copper: { name: 'Copper', k: 401, rho: 8960, c: 385, alpha: 16.5e-6, eps: 0.05, colour: '#b45309' },
  aluminium: { name: 'Aluminium', k: 237, rho: 2700, c: 897, alpha: 23.1e-6, eps: 0.09, colour: '#d4d4d8' },
  iron: { name: 'Iron', k: 80.4, rho: 7874, c: 449, alpha: 11.8e-6, eps: 0.3, colour: '#71717a' },
  steel: { name: 'Stainless steel', k: 16.2, rho: 8000, c: 500, alpha: 17.3e-6, eps: 0.6, colour: '#a1a1aa' },
  brass: { name: 'Brass', k: 109, rho: 8530, c: 380, alpha: 19e-6, eps: 0.1, colour: '#ca8a04' },
  glass: { name: 'Glass', k: 1.05, rho: 2500, c: 840, alpha: 8.5e-6, eps: 0.92, colour: '#bae6fd' },
  wood: { name: 'Wood (pine)', k: 0.12, rho: 500, c: 1700, alpha: 5e-6, eps: 0.9, colour: '#a16207' },
} as const
export type MaterialId = keyof typeof MATERIALS
export const SPECIFIC_HEAT = { water: 4186, ...Object.fromEntries(Object.entries(MATERIALS).map(([k, m]) => [k, m.c])) } as Record<string, number>
export const diffusivity = (m: MaterialId) => MATERIALS[m].k / (MATERIALS[m].rho * MATERIALS[m].c)

/**
 * Explicit FTCS step for a rod of N cells (length L, radius r). End 0 is held at Thot; the rest loses
 * heat from its surface by convection h (W/m²K) and radiation to ambient. Sub-steps keep α·Δt/Δx² ≤ 0.4.
 */
export function rodStep(T: Float64Array, m: MaterialId, L: number, radius: number, Thot: number, Tamb: number, h: number, dt: number, radiation = true) {
  const mat = MATERIALS[m]
  const n = T.length, dx = L / (n - 1)
  const a = diffusivity(m)
  const maxDt = (0.4 * dx * dx) / a
  const steps = Math.max(1, Math.ceil(dt / maxDt))
  const hdt = dt / steps
  const per = (2 / radius) / (mat.rho * mat.c) // surface/volume ÷ ρc
  const next = new Float64Array(n)
  for (let s = 0; s < steps; s++) {
    T[0] = Thot
    for (let i = 1; i < n; i++) {
      const left = T[i - 1], right = i === n - 1 ? T[i - 1] : T[i + 1]
      const lap = (left - 2 * T[i] + right) / (dx * dx)
      const Tk = T[i] + 273.15, Ta = Tamb + 273.15
      const qs = h * (T[i] - Tamb) + (radiation ? mat.eps * SIGMA * (Tk ** 4 - Ta ** 4) : 0)
      next[i] = T[i] + hdt * (a * lap - per * qs)
    }
    for (let i = 1; i < n; i++) T[i] = next[i]
    T[0] = Thot
  }
  return T
}
/** Heat current (W) into the rod at the hot end, from the gradient. */
export const rodHeatFlow = (T: Float64Array, m: MaterialId, L: number, radius: number) => MATERIALS[m].k * Math.PI * radius * radius * ((T[0] - T[1]) / (L / (T.length - 1)))
export const radiatedPower = (eps: number, A: number, T: number, T0: number) => eps * SIGMA * A * ((T + 273.15) ** 4 - (T0 + 273.15) ** 4)

export const linearExpansion = (L0: number, alpha: number, dT: number) => L0 * alpha * dT
/** Final temperature when bodies (mass kg, c J/kg·K, T °C) reach equilibrium with no losses. */
export function mixTemperature(parts: { m: number; c: number; T: number }[]) {
  const C = parts.reduce((a, p) => a + p.m * p.c, 0)
  return parts.reduce((a, p) => a + p.m * p.c * p.T, 0) / C
}
export const cToF = (c: number) => 1.8 * c + 32
export const cToK = (c: number) => c + 273.15

/* ───────── Heat engines (1 mol ideal diatomic gas, γ = 1.4) ───────── */
export const R = 8.314462618
export const GAMMA = 1.4
const Cv = R / (GAMMA - 1)
export type CycleId = 'carnot' | 'otto' | 'stirling'
export type CycleResult = { states: { P: number; V: number; T: number }[]; path: [number, number][]; Qin: number; Qout: number; W: number; eta: number; etaCarnot: number; strokes: string[] }
const adiabat = (V1: number, T1: number, V2: number) => T1 * (V1 / V2) ** (GAMMA - 1)
const pv = (V: number, T: number) => (R * T) / V
/** Cycle on n = 1 mol. V in m³ (V1 = 1 L at the start of compression), P in Pa. */
export function cycle(id: CycleId, Th: number, Tc: number, ratio: number): CycleResult {
  const n = 64
  const etaCarnot = 1 - Tc / Th
  const path: [number, number][] = []
  const iso = (Va: number, Vb: number, T: number) => { for (let i = 0; i <= n; i++) { const V = Va + ((Vb - Va) * i) / n; path.push([V, pv(V, T)]) } }
  const adi = (Va: number, Ta: number, Vb: number) => { for (let i = 0; i <= n; i++) { const V = Va + ((Vb - Va) * i) / n; path.push([V, pv(V, adiabat(Va, Ta, V))]) } }
  const isoV = (V: number, Ta: number, Tb: number) => { for (let i = 0; i <= n; i++) { const T = Ta + ((Tb - Ta) * i) / n; path.push([V, pv(V, T)]) } }
  if (id === 'carnot') {
    // 1→2 isothermal expansion at Th by `ratio`, 2→3 adiabatic to Tc, 3→4 isothermal compression, 4→1 adiabatic.
    const V1 = 1e-3, V2 = V1 * ratio
    const V3 = V2 * (Th / Tc) ** (1 / (GAMMA - 1)), V4 = V1 * (Th / Tc) ** (1 / (GAMMA - 1))
    iso(V1, V2, Th); adi(V2, Th, V3); iso(V3, V4, Tc); adi(V4, Tc, V1)
    const Qin = R * Th * Math.log(V2 / V1), Qout = R * Tc * Math.log(V3 / V4)
    return { states: [{ V: V1, T: Th, P: pv(V1, Th) }, { V: V2, T: Th, P: pv(V2, Th) }, { V: V3, T: Tc, P: pv(V3, Tc) }, { V: V4, T: Tc, P: pv(V4, Tc) }], path, Qin, Qout, W: Qin - Qout, eta: (Qin - Qout) / Qin, etaCarnot, strokes: ['Isothermal expansion at T_H (heat in)', 'Adiabatic expansion', 'Isothermal compression at T_C (heat out)', 'Adiabatic compression'] }
  }
  if (id === 'otto') {
    // 1→2 adiabatic compression from Tc by ratio r, 2→3 constant-volume heating to Th, 3→4 adiabatic expansion, 4→1 cooling.
    const V1 = 1e-3 * ratio, V2 = 1e-3
    const T1 = Tc, T2 = adiabat(V1, T1, V2)
    const T3 = Math.max(Th, T2 + 1), T4 = adiabat(V2, T3, V1)
    adi(V1, T1, V2); isoV(V2, T2, T3); adi(V2, T3, V1); isoV(V1, T4, T1)
    const Qin = Cv * (T3 - T2), Qout = Cv * (T4 - T1)
    return { states: [{ V: V1, T: T1, P: pv(V1, T1) }, { V: V2, T: T2, P: pv(V2, T2) }, { V: V2, T: T3, P: pv(V2, T3) }, { V: V1, T: T4, P: pv(V1, T4) }], path, Qin, Qout, W: Qin - Qout, eta: 1 - (Qout / Qin), etaCarnot, strokes: ['Compression stroke (adiabatic)', 'Ignition (constant-volume heat in)', 'Power stroke (adiabatic expansion)', 'Exhaust (constant-volume heat out)'] }
  }
  // Stirling with ideal regenerator: isothermal expansion/compression and two isochoric regeneration steps.
  const V1 = 1e-3, V2 = V1 * ratio
  iso(V1, V2, Th); isoV(V2, Th, Tc); iso(V2, V1, Tc); isoV(V1, Tc, Th)
  const Qin = R * Th * Math.log(ratio), Qout = R * Tc * Math.log(ratio)
  return { states: [{ V: V1, T: Th, P: pv(V1, Th) }, { V: V2, T: Th, P: pv(V2, Th) }, { V: V2, T: Tc, P: pv(V2, Tc) }, { V: V1, T: Tc, P: pv(V1, Tc) }], path, Qin, Qout, W: Qin - Qout, eta: (Qin - Qout) / Qin, etaCarnot, strokes: ['Isothermal expansion at T_H', 'Constant-volume cooling (heat stored in regenerator)', 'Isothermal compression at T_C', 'Constant-volume heating (from regenerator)'] }
}
