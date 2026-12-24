/** University heat-laboratory models: Stefan's law (filament lamp), Newton cooling, Lee's disc, thermocouples, natural convection. SI units. */
export const SIGMA_SB = 5.670374419e-8
const K_B = 1.380649e-23
const H_P = 6.62607015e-34
const C_L = 299792458

/* ───── Black body / Stefan's constant ───── */
/** Planck spectral radiance B(λ,T) in W·sr⁻¹·m⁻³. */
export function planck(lambdaM: number, T: number) {
  const a = (2 * H_P * C_L * C_L) / lambdaM ** 5
  const x = (H_P * C_L) / (lambdaM * K_B * T)
  return x > 700 ? 0 : a / Math.expm1(x)
}
export const wienPeakNm = (T: number) => 2.897771955e6 / T
/** Tungsten resistance ratio R(T)/R(293 K) ≈ (T/293)^1.215 (a good fit from 300 to 3000 K). */
export const tungstenRatio = (T: number) => (T / 293.15) ** 1.215
export const tungstenTempFromRatio = (ratio: number) => 293.15 * Math.max(ratio, 1e-6) ** (1 / 1.215)
/**
 * Filament lamp in vacuum at steady state: V²/R(T) = εσA(T⁴ − T₀⁴) + G(T − T₀), where the small
 * conduction term G represents the leads. Solved for T by bisection.
 */
export function filamentSteady(V: number, R0: number, area: number, eps: number, T0 = 293.15, Gleads = 2e-4) {
  const f = (T: number) => (V * V) / (R0 * tungstenRatio(T)) - eps * SIGMA_SB * area * (T ** 4 - T0 ** 4) - Gleads * (T - T0)
  let lo = T0, hi = 3700
  if (f(hi) > 0) return { T: hi, I: V / (R0 * tungstenRatio(hi)), P: (V * V) / (R0 * tungstenRatio(hi)), R: R0 * tungstenRatio(hi) }
  for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (f(m) > 0) lo = m; else hi = m }
  const T = (lo + hi) / 2
  const R = R0 * tungstenRatio(T)
  return { T, R, I: V / R, P: (V * V) / R }
}
/** Least-squares slope and intercept of y on x. */
export function linfit(pts: [number, number][]) {
  const n = pts.length
  if (n < 2) return null
  let sx = 0, sy = 0, sxx = 0, sxy = 0
  for (const [x, y] of pts) { sx += x; sy += y; sxx += x * x; sxy += x * y }
  const den = n * sxx - sx * sx
  if (Math.abs(den) < 1e-30) return null
  const m = (n * sxy - sx * sy) / den
  const c = (sy - m * sx) / n
  const mean = sy / n
  let ssr = 0, sst = 0
  for (const [x, y] of pts) { ssr += (y - (m * x + c)) ** 2; sst += (y - mean) ** 2 }
  return { m, c, r2: sst > 0 ? 1 - ssr / sst : 1 }
}

/* ───── Newton's law of cooling ───── */
export const LIQUIDS = {
  water: { name: 'Water', c: 4186, rho: 998 },
  turpentine: { name: 'Turpentine', c: 1800, rho: 870 },
  kerosene: { name: 'Kerosene', c: 2010, rho: 810 },
  glycerine: { name: 'Glycerine', c: 2410, rho: 1260 },
  milk: { name: 'Milk', c: 3930, rho: 1030 },
} as const
export type LiquidId = keyof typeof LIQUIDS
/**
 * Calorimeter (mass mc, specific heat cc) with liquid (ml, cl), surface A, heat-transfer coefficient h:
 * T(t) = Ta + (T0 − Ta) e^(−t/τ), where τ = (ml·cl + mc·cc) / (h·A).
 */
export const coolingTau = (ml: number, cl: number, mc: number, cc: number, h: number, A: number) => (ml * cl + mc * cc) / (h * A)
export const coolingT = (t: number, T0: number, Ta: number, tau: number) => Ta + (T0 - Ta) * Math.exp(-t / tau)

/* ───── Lee's disc ───── */
export const BAD_CONDUCTORS = {
  cardboard: { name: 'Cardboard', k: 0.21 },
  ebonite: { name: 'Ebonite', k: 0.17 },
  glass: { name: 'Glass', k: 0.8 },
  bakelite: { name: 'Bakelite', k: 0.23 },
  rubber: { name: 'Rubber', k: 0.16 },
} as const
export type BadConductorId = keyof typeof BAD_CONDUCTORS
/** Heat lost per second by the lower disc (radius r, thickness h) at temperature T: convection from the exposed surfaces. */
export const discLoss = (T: number, Ta: number, hc: number, r: number, hDisc: number, exposedTop: boolean) =>
  hc * (Math.PI * r * r * (exposedTop ? 2 : 1) + 2 * Math.PI * r * hDisc) * (T - Ta)
/** Standard Lee's-disc result: k = m c (dT/dt) d (r + 2h) / [π r² (T₁ − T₂) · 2(r + h)]. */
export const leesK = (m: number, c: number, slope: number, d: number, r: number, h: number, T1: number, T2: number) =>
  (m * c * slope * d * (r + 2 * h)) / (Math.PI * r * r * (T1 - T2) * 2 * (r + h))

/* ───── Thermocouples (two-term fits to the NIST tables, 0–300 °C, reference 0 °C) ───── */
export const THERMOCOUPLES = {
  T: { name: 'Type T (Cu–constantan)', a: 39.14, b: 0.0365 },
  K: { name: 'Type K (chromel–alumel)', a: 41.23, b: -0.0027 },
  J: { name: 'Type J (Fe–constantan)', a: 51.49, b: 0.01205 },
  CuFe: { name: 'Copper–iron (demonstration)', a: 13.6, b: -0.0255 },
} as const
export type CoupleId = keyof typeof THERMOCOUPLES
/** EMF in µV of a junction at T relative to 0 °C. */
export const tcE = (id: CoupleId, T: number) => THERMOCOUPLES[id].a * T + THERMOCOUPLES[id].b * T * T
/** Thermo-emf for a hot junction at Th and a cold junction at Tc (µV). */
export const thermoEmf = (id: CoupleId, Th: number, Tc: number) => tcE(id, Th) - tcE(id, Tc)
/** Neutral temperature (dE/dT = 0) when the curve is parabolic; null if there is none. */
export const neutralTemp = (id: CoupleId) => (THERMOCOUPLES[id].b < 0 ? -THERMOCOUPLES[id].a / (2 * THERMOCOUPLES[id].b) : null)

/* ───── Natural convection from a vertical heated cylinder ───── */
/** Dry-air properties at film temperature Tf (K): ν (m²/s), k (W/m·K), Pr. Power-law fits, 250–400 K. */
export const airProps = (Tf: number) => ({ nu: 1.568e-5 * (Tf / 300) ** 1.75, k: 0.02624 * (Tf / 300) ** 0.81, Pr: 0.707 })
/** Churchill–Chu correlation for a vertical surface of height L: mean h (W/m²K). */
export function naturalH(Ts: number, Ta: number, L: number, g = 9.81) {
  const Tf = (Ts + Ta) / 2 + 273.15
  const { nu, k, Pr } = airProps(Tf)
  const beta = 1 / Tf
  const Ra = Math.max(1e-9, (g * beta * Math.abs(Ts - Ta) * L ** 3) / (nu * nu)) * Pr
  const Nu = (0.825 + (0.387 * Ra ** (1 / 6)) / (1 + (0.492 / Pr) ** (9 / 16)) ** (8 / 27)) ** 2
  return { h: (Nu * k) / L, Nu, Ra, Gr: Ra / Pr }
}
/** Radiative coefficient εσ(Ts⁴ − Ta⁴)/(Ts − Ta). */
export const radH = (Ts: number, Ta: number, eps: number) => {
  const a = Ts + 273.15, b = Ta + 273.15
  return Math.abs(a - b) < 1e-6 ? 4 * eps * SIGMA_SB * a ** 3 : (eps * SIGMA_SB * (a ** 4 - b ** 4)) / (a - b)
}
