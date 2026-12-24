/** University modern-physics laboratory models. SI units unless stated. */
export const Q_E = 1.602176634e-19
export const H_PLANCK = 6.62607015e-34
export const C_LIGHT = 299792458
export const K_BOLTZ = 1.380649e-23
const HC_EV_NM = 1239.84198

/** Deterministic pseudo-random generator (mulberry32) so curves are reproducible between renders. */
export function rng(seed: number) {
  let a = seed >>> 0
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}

/* ───── Franck–Hertz ───── */
export const FH_GASES = {
  hg: { name: 'Mercury vapour', E1: 4.67, Eexc: 4.89, glow: null as string | null, sigmaScale: 1 },
  ne: { name: 'Neon', E1: 16.6, Eexc: 18.7, glow: '#fb923c', sigmaScale: 0.35 },
} as const
export type FhGasId = keyof typeof FH_GASES
/**
 * One-dimensional kinetic Monte Carlo of electrons crossing the tube. Electrons accelerate in the uniform field
 * (gain eV over the gap), travel exponentially distributed free paths (mean λ), and at each collision with energy
 * above E_exc are inelastically excited with probability p (losing E_exc); elastic collisions only reduce
 * the forward component. Electrons with final energy above e·V_r reach the anode.
 */
export function franckHertzCurrent(Va: number, o: { gas: FhGasId; lambdaFrac: number; Vr: number; contact?: number; n?: number; seed?: number; pExc?: number }) {
  const g = FH_GASES[o.gas]
  const Veff = Math.max(0, Va - (o.contact ?? 2.0))
  const N = o.n ?? 600
  const rand = rng(o.seed ?? 7)
  const pExc = (o.pExc ?? 0.55) * g.sigmaScale + (1 - g.sigmaScale) * 0.25
  let collected = 0
  for (let i = 0; i < N; i++) {
    let x = 0, E = 0.1 * rand() // initial thermal energy (eV), x in units of the gap
    while (x < 1) {
      const step = -o.lambdaFrac * Math.log(1 - rand() + 1e-12)
      const nx = Math.min(1, x + step)
      E += Veff * (nx - x)
      x = nx
      if (x >= 1) break
      if (E >= g.Eexc && rand() < pExc) E -= g.Eexc
    }
    if (E >= o.Vr) collected++
  }
  return (collected / N) * Math.min(1, Veff / 4 + 0.05) // space-charge-limited emission rises at low voltage
}

/* ───── Soldering (lumped thermal model) ───── */
export const SOLDERS = {
  sn63: { name: 'Sn63/Pb37 (eutectic)', solidus: 183, liquidus: 183 },
  sac305: { name: 'SAC305 (lead-free)', solidus: 217, liquidus: 220 },
  sn60: { name: 'Sn60/Pb40', solidus: 183, liquidus: 190 },
} as const
export type SolderId = keyof typeof SOLDERS
/**
 * Two-node model. The iron tip (C_t, set-point T_set, heater P_max with proportional control) touches the joint
 * (C_j) through contact conductance G_c (much higher once solder wets: a "heat bridge"). The joint loses heat
 * to the board through G_b.
 */
export function solderStep(s: { Tt: number; Tj: number }, dt: number, o: { Tset: number; Pmax: number; Ct: number; Cj: number; Gc: number; Gb: number; Ta: number; touching: boolean; bridge: boolean }) {
  const P = Math.max(0, Math.min(o.Pmax, (o.Tset - s.Tt) * 2.0))
  const G = o.touching ? o.Gc * (o.bridge ? 4 : 1) : 0
  const q = G * (s.Tt - s.Tj)
  const tipLoss = 0.012 * (s.Tt - o.Ta)
  return { Tt: s.Tt + ((P - q - tipLoss) / o.Ct) * dt, Tj: s.Tj + ((q - o.Gb * (s.Tj - o.Ta)) / o.Cj) * dt, P }
}

/* ───── Solar panel (single-diode model) ───── */
/** 36-cell module: I_sc(STC) and V_oc(STC); temperature coefficients typical for c-Si. */
export function solarModule(G: number, Tc: number, o = { Isc: 5.0, Voc: 21.6, Ns: 36, n: 1.3, Rs: 0.25, Rsh: 300 }) {
  const Vt = (K_BOLTZ * (Tc + 273.15)) / Q_E
  const IL = o.Isc * (G / 1000) * (1 + 0.0005 * (Tc - 25))
  const VocT = o.Voc * (1 - 0.0033 * (Tc - 25))
  const nVt = o.n * o.Ns * Vt
  const I0 = (o.Isc * (1 + 0.0005 * (Tc - 25))) / Math.expm1(VocT / nVt)
  /** Current at terminal voltage V (Newton iteration on the implicit equation). */
  const current = (V: number) => {
    let I = Math.max(0, IL)
    for (let k = 0; k < 60; k++) {
      const e = Math.exp((V + I * o.Rs) / nVt)
      const f = IL - I0 * (e - 1) - (V + I * o.Rs) / o.Rsh - I
      const df = -I0 * e * (o.Rs / nVt) - o.Rs / o.Rsh - 1
      const d = f / df
      I -= d
      if (Math.abs(d) < 1e-10) break
    }
    return I
  }
  let Voc = 0, hi = VocT * 1.3
  for (let k = 0; k < 60; k++) { const m = (Voc + hi) / 2; if (current(m) > 0) Voc = m; else hi = m }
  return { current, IL, Voc, Isc: current(0), nVt }
}
/** Operating point with a resistive load R: solve V = I(V)·R by bisection on V ∈ [0, Voc]. */
export function solarLoad(mod: ReturnType<typeof solarModule>, R: number) {
  let lo = 0, hi = mod.Voc
  for (let k = 0; k < 70; k++) { const m = (lo + hi) / 2; if (mod.current(m) * R > m) lo = m; else hi = m }
  const V = (lo + hi) / 2
  return { V, I: mod.current(V), P: V * mod.current(V) }
}
export function solarMpp(mod: ReturnType<typeof solarModule>) {
  let best = { V: 0, I: 0, P: 0 }
  for (let i = 0; i <= 400; i++) { const V = (mod.Voc * i) / 400; const I = mod.current(V); if (V * I > best.P) best = { V, I, P: V * I } }
  return best
}

/* ───── Planck's constant from LEDs ───── */
export const LEDS = {
  ir: { name: 'Infrared', nm: 940, colour: '#7f1d1d' },
  red: { name: 'Red', nm: 630, colour: '#ef4444' },
  orange: { name: 'Orange', nm: 605, colour: '#f97316' },
  yellow: { name: 'Yellow', nm: 590, colour: '#eab308' },
  green: { name: 'Green', nm: 525, colour: '#22c55e' },
  blue: { name: 'Blue', nm: 470, colour: '#3b82f6' },
  violet: { name: 'Violet', nm: 405, colour: '#8b5cf6' },
} as const
export type LedId = keyof typeof LEDS
/**
 * LED I–V: I = (n·V_T/R_s)·ln(1 + exp((V − V_g)/(n·V_T))), with V_g = hc/(eλ). Above V_g the current is
 * ohmic (slope 1/R_s), so extrapolating the linear part to I = 0 recovers V_g (smooth diode knee model).
 */
export const ledCurrent = (V: number, nm: number, Rs = 18, n = 2, T = 300) => {
  const nVt = (n * K_BOLTZ * T) / Q_E
  const Vg = HC_EV_NM / nm
  const x = (V - Vg) / nVt
  return (nVt / Rs) * (x > 40 ? x : Math.log1p(Math.exp(x)))
}

/* ───── Abbe refractometer ───── */
export const ABBE_SAMPLES = {
  water: { name: 'Distilled water', nD: 1.333, dndT: -1.0e-4, V: 55.7 },
  ethanol: { name: 'Ethanol', nD: 1.3611, dndT: -4.0e-4, V: 57.0 },
  glycerol: { name: 'Glycerol', nD: 1.473, dndT: -2.3e-4, V: 49.0 },
  olive: { name: 'Olive oil', nD: 1.4677, dndT: -3.6e-4, V: 50.0 },
  sugar: { name: 'Sugar solution', nD: 1.333, dndT: -1.2e-4, V: 54.0 },
  benzene: { name: 'Benzene', nD: 1.5011, dndT: -6.4e-4, V: 30.1 },
} as const
export type AbbeId = keyof typeof ABBE_SAMPLES
/** Sugar (sucrose) solutions: n_D ≈ 1.3330 + 0.001427·Brix + 4.6×10⁻⁶·Brix² (20 °C). */
export const abbeN = (id: AbbeId, T: number, brix = 0) => {
  const s = ABBE_SAMPLES[id]
  const base = id === 'sugar' ? 1.333 + 0.001427 * brix + 4.6e-6 * brix * brix : s.nD
  return base + s.dndT * (T - 20)
}
/** Critical angle inside the measuring prism (n_p = 1.75): sin θc = n/n_p. */
export const abbeCritical = (n: number, nPrism = 1.75) => (Math.asin(Math.min(1, n / nPrism)) * 180) / Math.PI

/* ───── Discharge-lamp spectra (visible lines, nm, relative intensity; NIST ASD) ───── */
export const LAMPS: Record<string, { name: string; lines: [number, number][] }> = {
  H: { name: 'Hydrogen', lines: [[656.28, 100], [486.13, 35], [434.05, 15], [410.17, 8]] },
  He: { name: 'Helium', lines: [[706.52, 30], [667.82, 40], [587.56, 100], [501.57, 30], [492.19, 12], [471.31, 10], [447.15, 35]] },
  Hg: { name: 'Mercury', lines: [[579.07, 60], [576.96, 60], [546.07, 100], [491.6, 10], [435.83, 80], [407.78, 15], [404.66, 40]] },
  Na: { name: 'Sodium', lines: [[589.59, 90], [588.99, 100], [568.82, 8], [498.28, 4]] },
  Ne: { name: 'Neon', lines: [[703.24, 40], [692.95, 50], [667.83, 50], [640.22, 100], [633.44, 50], [626.65, 45], [621.73, 30], [614.31, 60], [609.62, 40], [594.48, 50], [585.25, 70], [540.06, 20]] },
  Cd: { name: 'Cadmium', lines: [[643.85, 100], [508.58, 90], [479.99, 70], [467.82, 40]] },
}
/** Grating equation: d sin θ = mλ, where d = 1/N (lines per metre). */
export const gratingAngle = (nm: number, linesPerMm: number, m: number) => {
  const s = (m * nm * 1e-9 * linesPerMm * 1000)
  return Math.abs(s) > 1 ? null : (Math.asin(s) * 180) / Math.PI
}

/* ───── Millikan oil drop ───── */
export const AIR_ETA = 1.827e-5 // Pa·s at 23 °C
/** Stokes terminal speed with the Cunningham slip correction (b = 8.2×10⁻³ Pa·m). */
export function millikanVelocity(r: number, q: number, E: number, o = { rhoOil: 886, rhoAir: 1.2, eta: AIR_ETA, p: 101325 }) {
  const corr = 1 + 8.2e-3 / (o.p * r)
  const W = (4 / 3) * Math.PI * r ** 3 * (o.rhoOil - o.rhoAir) * 9.81
  return ((q * E - W) * corr) / (6 * Math.PI * o.eta * r) // upward positive
}
/** Radius from the field-free fall speed (no slip correction, the classroom formula): r = √(9ηv/(2(ρ−σ)g)). */
export const millikanRadius = (vFall: number, rhoOil = 886, rhoAir = 1.2, eta = AIR_ETA) => Math.sqrt((9 * eta * vFall) / (2 * (rhoOil - rhoAir) * 9.81))
/** Radius including the Cunningham slip correction (iterated): v_f = 2(ρ−σ)g r²·(1 + b/(p r)) / (9η). */
export function millikanRadiusCorrected(vFall: number, rhoOil = 886, rhoAir = 1.2, eta = AIR_ETA, p = 101325) {
  let r = millikanRadius(vFall, rhoOil, rhoAir, eta)
  for (let k = 0; k < 40; k++) r = Math.sqrt((9 * eta * vFall) / (2 * (rhoOil - rhoAir) * 9.81 * (1 + 8.2e-3 / (p * r))))
  return r
}
/** Charge with the slip correction: q = 6πη r (v_f + v_r) / (E (1 + b/(p r))). */
export function millikanChargeCorrected(vFall: number, vRise: number, E: number, eta = AIR_ETA, p = 101325) {
  const r = millikanRadiusCorrected(vFall, 886, 1.2, eta, p)
  return (6 * Math.PI * eta * r * (vFall + vRise)) / (E * (1 + 8.2e-3 / (p * r)))
}
/** Charge from fall and rise speeds (classroom formula, no slip correction): q = 6πηr(v_f + v_r)/E. */
export const millikanCharge = (vFall: number, vRise: number, E: number, eta = AIR_ETA) => (6 * Math.PI * eta * millikanRadius(vFall) * (vFall + vRise)) / E

/* ───── Preisach hysteresis (shared by B–H, hysteresis characterisation and Barkhausen) ───── */
export const MAG_MATERIALS = {
  softIron: { name: 'Soft iron', Ms: 1.6e6, Hc: 80, spread: 40, inter: 60 },
  steel: { name: 'Hard steel', Ms: 1.4e6, Hc: 4000, spread: 1500, inter: 2500 },
  ferrite: { name: 'Ferrite', Ms: 3.8e5, Hc: 20, spread: 12, inter: 15 },
  nickel: { name: 'Nickel', Ms: 4.85e5, Hc: 150, spread: 70, inter: 120 },
} as const
export type MagId = keyof typeof MAG_MATERIALS
/**
 * Preisach model: N independent bistable domains (hysterons), each switching up at α and down at β ≤ α.
 * Their half-widths (α−β)/2 are log-normally distributed around H_c, and their centres (interaction fields) are
 * Gaussian with width "inter". M = M_s × mean state. Finite N gives the discrete Barkhausen jumps.
 */
export class Preisach {
  id: MagId; N: number; alpha: Float32Array; beta: Float32Array; s: Int8Array
  constructor(id: MagId, N = 3000, seed = 11) {
    this.id = id; this.N = N
    const m = MAG_MATERIALS[id]
    const r = rng(seed)
    const gauss = () => Math.sqrt(-2 * Math.log(1 - r() + 1e-12)) * Math.cos(2 * Math.PI * r())
    this.alpha = new Float32Array(N); this.beta = new Float32Array(N); this.s = new Int8Array(N).fill(-1)
    for (let i = 0; i < N; i++) {
      const half = m.Hc * Math.exp(gauss() * (m.spread / m.Hc) * 0.8)
      const centre = gauss() * m.inter
      this.alpha[i] = centre + half; this.beta[i] = centre - half
    }
  }
  /** Demagnetise (alternating, decaying field) and return to H = 0. */
  demagnetise() { for (let i = 0; i < this.N; i++) this.s[i] = i % 2 ? 1 : -1 }
  /** Apply field H; returns the number of domains that flipped (Barkhausen jump size). */
  apply(H: number) {
    let flips = 0
    for (let i = 0; i < this.N; i++) {
      if (this.s[i] < 0 && H >= this.alpha[i]) { this.s[i] = 1; flips++ }
      else if (this.s[i] > 0 && H <= this.beta[i]) { this.s[i] = -1; flips++ }
    }
    return flips
  }
  m() { let t = 0; for (let i = 0; i < this.N; i++) t += this.s[i]; return t / this.N }
  M() { return MAG_MATERIALS[this.id].Ms * this.m() }
}
/** B = μ₀(H + M). */
export const fluxDensity = (H: number, M: number) => 4e-7 * Math.PI * (H + M)
/** Loop properties from a closed (H, B) loop: remanence, coercivity and area (energy loss per cycle per unit volume). */
export function loopProps(pts: [number, number][]) {
  let Br = 0, Hc = 0, area = 0
  for (let i = 1; i < pts.length; i++) {
    const [h0, b0] = pts[i - 1], [h1, b1] = pts[i]
    area += (h1 - h0) * (b0 + b1) / 2
    if ((h0 <= 0 && h1 > 0) || (h0 >= 0 && h1 < 0)) { const b = b0 + ((b1 - b0) * (0 - h0)) / (h1 - h0 || 1); Br = Math.max(Br, Math.abs(b)) }
    if ((b0 <= 0 && b1 > 0) || (b0 >= 0 && b1 < 0)) { const h = h0 + ((h1 - h0) * (0 - b0)) / (b1 - b0 || 1); Hc = Math.max(Hc, Math.abs(h)) }
  }
  return { Br, Hc, loss: Math.abs(area) }
}
