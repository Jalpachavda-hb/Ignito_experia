/** Solid-state laboratory models: Zener diode, thermistor, four-probe semiconductor resistivity, Hall effect, Cornu fringes, crystal lattices. */
const Q = 1.602176634e-19
const KB = 1.380649e-23

/* ───── Zener diode ───── */
export const ZENERS = {
  z33: { name: '1N4728A (3.3 V)', Vz: 3.3, rz: 10, Pmax: 1 },
  z51: { name: '1N4733A (5.1 V)', Vz: 5.1, rz: 7, Pmax: 1 },
  z62: { name: '1N4735A (6.2 V)', Vz: 6.2, rz: 2, Pmax: 1 },
  z91: { name: '1N4739A (9.1 V)', Vz: 9.1, rz: 5, Pmax: 1 },
  z12: { name: '1N4742A (12 V)', Vz: 12, rz: 9, Pmax: 1 },
} as const
export type ZenerId = keyof typeof ZENERS
/**
 * Diode current at voltage V (anode − cathode). Forward: Shockley with Is = 1 nA, n = 1.8, plus 0.5 Ω bulk resistance.
 * Reverse: a smooth knee at −Vz with dynamic resistance rz (soft-plus over 0.1 V), plus a tiny leakage.
 */
export function zenerI(V: number, id: ZenerId, T = 300) {
  const z = ZENERS[id]
  const nVt = (1.8 * KB * T) / Q
  const fwd = V > 0 ? Math.min(1e-9 * Math.expm1(V / nVt), V / 0.5 + 10) : 1e-9 * Math.expm1(V / nVt)
  const s = 0.1
  const x = (-V - z.Vz) / s
  const rev = (s / z.rz) * (x > 40 ? x : Math.log1p(Math.exp(x)))
  return fwd - rev
}
/**
 * Operating point of source Vs → series resistor R → node V → diode to ground, with optional load RL from the node to ground.
 * reversed = true connects the cathode to the node (regulator orientation), so the diode current from the node is −I(−V).
 */
export function zenerCircuit(Vs: number, R: number, id: ZenerId, RL = Infinity, reversed = true) {
  const dI = (V: number) => (reversed ? -zenerI(-V, id) : zenerI(V, id))
  const f = (V: number) => (Vs - V) / R - dI(V) - (Number.isFinite(RL) ? V / RL : 0)
  let lo = Math.min(Vs, -Math.abs(Vs)) - 1, hi = Math.max(Vs, Math.abs(Vs)) + 1
  for (let k = 0; k < 100; k++) { const m = (lo + hi) / 2; if (f(m) > 0) lo = m; else hi = m }
  const V = (lo + hi) / 2
  const Id = dI(V)
  return { V, Id, Is: (Vs - V) / R, IL: Number.isFinite(RL) ? V / RL : 0, Pz: Math.abs(V * Id) }
}

/* ───── Thermistor ───── */
export const THERMISTORS = {
  ntc10k: { name: 'NTC 10 kΩ, B = 3950 K', R25: 10000, B: 3950, delta: 1.5e-3 },
  ntc2k: { name: 'NTC 2.2 kΩ, B = 3470 K', R25: 2200, B: 3470, delta: 2.0e-3 },
  ntc100k: { name: 'NTC 100 kΩ, B = 4250 K', R25: 100000, B: 4250, delta: 1.2e-3 },
} as const
export type ThermistorId = keyof typeof THERMISTORS
/** β-model: R(T) = R₂₅·exp(B(1/T − 1/298.15)), T in kelvin. */
export const thermR = (id: ThermistorId, Tk: number) => THERMISTORS[id].R25 * Math.exp(THERMISTORS[id].B * (1 / Tk - 1 / 298.15))
/** Self-heating: with a constant measuring current I, the bead settles where I²R(T) = δ(T − T_bath). */
export function thermSelfHeated(id: ThermistorId, Tbath: number, I: number) {
  const d = THERMISTORS[id].delta
  let T = Tbath
  for (let k = 0; k < 60; k++) T = Tbath + (I * I * thermR(id, T)) / d
  return { T, R: thermR(id, T) }
}

/* ───── Semiconductor resistivity (four-probe) and Hall effect ───── */
export const SEMIS = {
  nGe: { name: 'n-type germanium', Eg0: 0.744, alpha: 4.77e-4, beta: 235, mun300: 0.39, mup300: 0.19, Nd: 1e21, Na: 0, type: 'n' as const, NcNv300: 1.04e25 * 6.0e24 },
  pGe: { name: 'p-type germanium', Eg0: 0.744, alpha: 4.77e-4, beta: 235, mun300: 0.39, mup300: 0.19, Nd: 0, Na: 1e21, type: 'p' as const, NcNv300: 1.04e25 * 6.0e24 },
  nSi: { name: 'n-type silicon', Eg0: 1.17, alpha: 4.73e-4, beta: 636, mun300: 0.135, mup300: 0.048, Nd: 1e21, Na: 0, type: 'n' as const, NcNv300: 2.8e25 * 1.04e25 },
} as const
export type SemiId = keyof typeof SEMIS
/** Varshni band gap Eg(T) = Eg0 − αT²/(T + β). */
export const bandGap = (id: SemiId, T: number) => SEMIS[id].Eg0 - (SEMIS[id].alpha * T * T) / (T + SEMIS[id].beta)
/** Carrier densities (m⁻³) and mobilities (m²/Vs, lattice scattering ∝ T^−1.5) at temperature T (K). */
export function carriers(id: SemiId, T: number) {
  const s = SEMIS[id]
  const ni = Math.sqrt(s.NcNv300 * (T / 300) ** 3) * Math.exp((-bandGap(id, T) * Q) / (2 * KB * T))
  const net = (s.Nd - s.Na) / 2
  const maj = Math.abs(net) + Math.sqrt(net * net + ni * ni)
  const min = (ni * ni) / maj
  const n = s.Nd >= s.Na ? maj : min, p = s.Nd >= s.Na ? min : maj
  const mun = s.mun300 * (T / 300) ** -1.5, mup = s.mup300 * (T / 300) ** -1.5
  return { ni, n, p, mun, mup }
}
export const resistivity = (id: SemiId, T: number) => { const c = carriers(id, T); return 1 / (Q * (c.n * c.mun + c.p * c.mup)) }
/** Four-probe on a thin slice (thickness w, probe spacing s, non-conducting base): ρ = ρ₀/G₇(w/s), where ρ₀ = 2πs·V/I and G₇ ≈ (2s/w)·ln 2 for w ≪ s. */
export const fourProbeV = (rho: number, I: number, s: number, w: number) => {
  const G7 = w / s < 0.5 ? (2 * s / w) * Math.LN2 : 1
  return (rho * I * G7) / (2 * Math.PI * s)
}
export const fourProbeRho = (V: number, I: number, s: number, w: number) => {
  const G7 = w / s < 0.5 ? (2 * s / w) * Math.LN2 : 1
  return ((2 * Math.PI * s * V) / I) / G7
}
/** Hall coefficient for two carrier types: R_H = (p μp² − n μn²) / (q(p μp + n μn)²). */
export const hallCoefficient = (id: SemiId, T: number) => {
  const c = carriers(id, T)
  return (c.p * c.mup ** 2 - c.n * c.mun ** 2) / (Q * (c.p * c.mup + c.n * c.mun) ** 2)
}
/** Hall voltage V_H = R_H·I·B/t. */
export const hallVoltage = (RH: number, I: number, B: number, t: number) => (RH * I * B) / t

/* ───── Cornu's method (anticlastic bending) ───── */
export const CORNU_MATERIALS = {
  glass: { name: 'Glass', sigma: 0.22, E: 7.0e10 },
  perspex: { name: 'Perspex', sigma: 0.37, E: 3.2e9 },
  steel: { name: 'Steel', sigma: 0.29, E: 2.0e11 },
  aluminium: { name: 'Aluminium', sigma: 0.33, E: 6.9e10 },
} as const
export type CornuId = keyof typeof CORNU_MATERIALS
/** Air-film thickness over the bent beam: t(x,y) = t₀ + x²/(2R) − σy²/(2R) (longitudinal curvature 1/R, transverse −σ/R). */
export const cornuGap = (x: number, y: number, R: number, sigma: number, t0: number) => t0 + (x * x - sigma * y * y) / (2 * R)
/** Beam under symmetric four-point bending: R = E·I_A/M, where M = W·a and I_A = b d³/12. */
export const cornuRadius = (E: number, b: number, d: number, W: number, a: number) => (E * (b * d ** 3) / 12) / (W * a)

/* ───── Crystal lattices ───── */
export type Lattice = { id: string; name: string; basis: [number, number, number, number][]; cn: number; apf: number; rOverA: number; hex?: boolean; extinction: (h: number, k: number, l: number) => boolean; example: string; a: number; M: number }
const allSameParity = (h: number, k: number, l: number) => (h % 2 === 0) === (k % 2 === 0) && (k % 2 === 0) === (l % 2 === 0)
const FCC_BASIS: [number, number, number, number][] = [[0, 0, 0, 0], [0.5, 0.5, 0, 0], [0.5, 0, 0.5, 0], [0, 0.5, 0.5, 0]]
export const LATTICES: Lattice[] = [
  { id: 'sc', name: 'Simple cubic', basis: [[0, 0, 0, 0]], cn: 6, apf: Math.PI / 6, rOverA: 0.5, extinction: () => true, example: 'Polonium (α-Po)', a: 3.352e-10, M: 0.209 },
  { id: 'bcc', name: 'Body-centred cubic', basis: [[0, 0, 0, 0], [0.5, 0.5, 0.5, 0]], cn: 8, apf: (Math.PI * Math.sqrt(3)) / 8, rOverA: Math.sqrt(3) / 4, extinction: (h, k, l) => (h + k + l) % 2 === 0, example: 'Iron (α-Fe)', a: 2.8665e-10, M: 0.055845 },
  { id: 'fcc', name: 'Face-centred cubic', basis: FCC_BASIS, cn: 12, apf: Math.PI / (3 * Math.sqrt(2)), rOverA: Math.sqrt(2) / 4, extinction: allSameParity, example: 'Copper', a: 3.6149e-10, M: 0.063546 },
  { id: 'diamond', name: 'Diamond cubic', basis: [...FCC_BASIS, ...FCC_BASIS.map(([x, y, z]) => [x + 0.25, y + 0.25, z + 0.25, 0] as [number, number, number, number])], cn: 4, apf: (Math.PI * Math.sqrt(3)) / 16, rOverA: Math.sqrt(3) / 8, extinction: (h, k, l) => allSameParity(h, k, l) && !((h % 2 === 0) && (h + k + l) % 4 === 2), example: 'Silicon', a: 5.431e-10, M: 0.0280855 },
  { id: 'nacl', name: 'Rock salt (NaCl)', basis: [...FCC_BASIS, ...FCC_BASIS.map(([x, y, z]) => [x + 0.5, y, z, 1] as [number, number, number, number])], cn: 6, apf: 0.667, rOverA: 0.25, extinction: allSameParity, example: 'Sodium chloride', a: 5.64e-10, M: 0.05844 },
  { id: 'cscl', name: 'Caesium chloride', basis: [[0, 0, 0, 0], [0.5, 0.5, 0.5, 1]], cn: 8, apf: 0.68, rOverA: 0.43, extinction: () => true, example: 'Caesium chloride', a: 4.12e-10, M: 0.16836 },
  { id: 'hcp', name: 'Hexagonal close-packed', basis: [[0, 0, 0, 0], [1 / 3, 2 / 3, 0.5, 0]], cn: 12, apf: Math.PI / (3 * Math.sqrt(2)), rOverA: 0.5, hex: true, extinction: () => true, example: 'Magnesium (c/a = 1.624)', a: 3.209e-10, M: 0.024305 },
]
/** Atoms (formula units for binary lattices) per conventional cell. */
export const atomsPerCell = (L: Lattice) => (L.hex ? 6 : L.basis.filter((b) => b[3] === 0).length)
export const latticeDensity = (L: Lattice) => {
  const NA = 6.02214076e23
  const V = L.hex ? ((3 * Math.sqrt(3)) / 2) * L.a * L.a * (1.624 * L.a) : L.a ** 3
  return (atomsPerCell(L) * L.M) / (NA * V)
}
/** Cubic interplanar spacing d = a/√(h² + k² + l²) and Bragg angle 2θ for a wavelength λ (m). */
export const bragg2Theta = (a: number, h: number, k: number, l: number, lambda = 1.5406e-10) => {
  const d = a / Math.sqrt(h * h + k * k + l * l)
  const s = lambda / (2 * d)
  return s > 1 ? null : { d, twoTheta: (2 * Math.asin(s) * 180) / Math.PI }
}
/** Allowed reflections up to (hkl) index sum of squares ≤ 20 for a cubic lattice. */
export function reflections(L: Lattice, lambda = 1.5406e-10) {
  const out: { hkl: string; d: number; twoTheta: number }[] = []
  const seen = new Set<number>()
  for (let h = 0; h <= 4; h++) for (let k = 0; k <= h; k++) for (let l = 0; l <= k; l++) {
    const s = h * h + k * k + l * l
    if (!s || s > 20 || seen.has(s) || !L.extinction(h, k, l)) continue
    const b = bragg2Theta(L.a, h, k, l, lambda)
    if (b) { out.push({ hkl: `${h}${k}${l}`, ...b }); seen.add(s) }
  }
  return out.sort((x, y) => x.twoTheta - y.twoTheta)
}
