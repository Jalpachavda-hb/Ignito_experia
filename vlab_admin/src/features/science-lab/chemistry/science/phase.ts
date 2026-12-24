/**
 * Heating/cooling with phase changes. The sample's state is its specific enthalpy h (J/g) measured
 * from the solid at T_ref; temperature and phase fractions follow from h, so energy is conserved
 * exactly and plateaus appear wherever latent heat is absorbed or released.
 */
export type Substance = {
  id: string; name: string; M: number; Tref: number; Tmax: number
  mp: number | null; bp: number; cS: number; cL: number; cG: number; Lf: number; Lv: number
  /** Antoine constants, P in mmHg, T in °C (with validity ranges); else Clausius–Clapeyron from L and M. */
  antoine?: { A: number; B: number; C: number; max: number }[]
  sublimes?: boolean
  note?: string
}

export const SUBSTANCES: Substance[] = [
  { id: 'water', name: 'Water / ice', M: 18.015, Tref: -40, Tmax: 160, mp: 0, bp: 100, cS: 2.09, cL: 4.18, cG: 2.01, Lf: 334, Lv: 2257, antoine: [{ A: 8.07131, B: 1730.63, C: 233.426, max: 100 }, { A: 8.14019, B: 1810.94, C: 244.485, max: 374 }] },
  { id: 'ethanol', name: 'Ethanol', M: 46.07, Tref: -130, Tmax: 120, mp: -114.1, bp: 78.37, cS: 0.97, cL: 2.44, cG: 1.42, Lf: 108, Lv: 841, antoine: [{ A: 8.20417, B: 1642.89, C: 230.3, max: 250 }] },
  { id: 'naphthalene', name: 'Naphthalene', M: 128.17, Tref: 20, Tmax: 260, mp: 80.26, bp: 217.9, cS: 1.3, cL: 1.72, cG: 1.3, Lf: 147, Lv: 337 },
  { id: 'co2', name: 'Carbon dioxide (dry ice)', M: 44.01, Tref: -120, Tmax: 30, mp: null, bp: -78.46, cS: 1.2, cL: 0, cG: 0.8, Lf: 0, Lv: 571, sublimes: true, note: 'Below its triple point pressure (518 kPa) CO₂ has no liquid phase: solid turns straight to gas (sublimation), and gas straight to solid (deposition).' },
]

const R = 8.314462618
const mmHg = (kPa: number) => kPa * 7.50062

/** Boiling (or sublimation) temperature at pressure P (kPa). */
export function transitionTemperature(s: Substance, PkPa: number): number {
  const P = mmHg(PkPa)
  if (s.antoine) {
    for (const a of s.antoine) {
      const T = a.B / (a.A - Math.log10(P)) - a.C
      if (T <= a.max) return T
    }
    const a = s.antoine[s.antoine.length - 1]
    return a.B / (a.A - Math.log10(P)) - a.C
  }
  const T0 = s.bp + 273.15, L = s.Lv * s.M // J/mol
  return 1 / (1 / T0 - (R / L) * Math.log(PkPa / 101.325)) - 273.15
}

/** Vapour pressure (kPa) at T (°C). */
export function vapourPressure(s: Substance, T: number): number {
  if (s.antoine) {
    const a = s.antoine.find((x) => T <= x.max) ?? s.antoine[s.antoine.length - 1]
    return 10 ** (a.A - a.B / (a.C + T)) / 7.50062
  }
  const L = s.Lv * s.M
  return 101.325 * Math.exp((-L / R) * (1 / (T + 273.15) - 1 / (s.bp + 273.15)))
}

export type PhaseState = { T: number; solid: number; liquid: number; gas: number; phase: string }

/** Temperature and phase fractions from specific enthalpy h (J/g) at pressure P (kPa). */
export function stateFromEnthalpy(s: Substance, h: number, PkPa: number): PhaseState {
  const Tb = transitionTemperature(s, PkPa)
  const segs: { kind: 'heat' | 'melt' | 'boil' | 'sub'; T0: number; T1?: number; c?: number; L?: number }[] = []
  if (s.sublimes) {
    segs.push({ kind: 'heat', T0: s.Tref, T1: Tb, c: s.cS }, { kind: 'sub', T0: Tb, L: s.Lv }, { kind: 'heat', T0: Tb, T1: Infinity, c: s.cG })
  } else {
    segs.push({ kind: 'heat', T0: s.Tref, T1: s.mp!, c: s.cS }, { kind: 'melt', T0: s.mp!, L: s.Lf }, { kind: 'heat', T0: s.mp!, T1: Tb, c: s.cL }, { kind: 'boil', T0: Tb, L: s.Lv }, { kind: 'heat', T0: Tb, T1: Infinity, c: s.cG })
  }
  let left = Math.max(0, h)
  let phaseIdx = 0 // 0 solid, 1 liquid, 2 gas
  for (const g of segs) {
    if (g.kind === 'heat') {
      const cap = g.c! * (g.T1! - g.T0)
      if (left <= cap) {
        const T = g.T0 + left / g.c!
        return { T, solid: phaseIdx === 0 ? 1 : 0, liquid: phaseIdx === 1 ? 1 : 0, gas: phaseIdx === 2 ? 1 : 0, phase: ['Solid', 'Liquid', 'Gas'][phaseIdx] }
      }
      left -= cap
    } else {
      if (left <= g.L!) {
        const f = left / g.L!
        if (g.kind === 'melt') return { T: g.T0, solid: 1 - f, liquid: f, gas: 0, phase: 'Melting / freezing' }
        if (g.kind === 'boil') return { T: g.T0, solid: 0, liquid: 1 - f, gas: f, phase: 'Boiling / condensing' }
        return { T: g.T0, solid: 1 - f, liquid: 0, gas: f, phase: 'Subliming / depositing' }
      }
      left -= g.L!
      phaseIdx = g.kind === 'melt' ? 1 : 2
    }
  }
  return { T: s.Tmax, solid: 0, liquid: 0, gas: 1, phase: 'Gas' }
}

/** Specific enthalpy (J/g) of a single-phase sample at temperature T. */
export function enthalpyAt(s: Substance, T: number, PkPa = 101.325): number {
  let lo = 0, hi = 20000
  for (let i = 0; i < 80; i++) { const mid = (lo + hi) / 2; const st = stateFromEnthalpy(s, mid, PkPa); if (st.T < T) lo = mid; else hi = mid }
  return lo
}

/** Thermal decomposition systems (empirical onset temperatures in an open crucible). */
export const DECOMPOSITIONS = [
  { id: 'CuCO3', equation: 'CuCO3(s) → CuO(s) + CO2(g)', reactant: 'Copper(II) carbonate', product: 'Copper(II) oxide', Mr: 123.56, Mp: 79.55, onset: 290, from: '#3fa66b', to: '#1c1c1c', dH: 46.5, note: 'Green solid turns black; the gas turns limewater milky.' },
  { id: 'CaCO3', equation: 'CaCO3(s) → CaO(s) + CO2(g)', reactant: 'Calcium carbonate', product: 'Calcium oxide', Mr: 100.09, Mp: 56.08, onset: 825, from: '#f5f5f4', to: '#fafaf9', dH: 178.3, note: 'Needs strong heating (above about 825 °C). The white solid glows (limelight) and stays white.' },
] as const

/** First-order decomposition rate constant (1/s) above the onset temperature (Arrhenius-like rise). */
export const decompositionRate = (T: number, onset: number) => (T <= onset ? 0 : 0.02 * Math.expm1((T - onset) / 40))
