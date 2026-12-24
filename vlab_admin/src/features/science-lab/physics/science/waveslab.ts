/** University waves and oscillator laboratory models. SI units. */

/* ───── Strings: Melde and sonometer ───── */
/** Frequency of the n-th mode of a string of length l, tension T and linear density μ: f = (n/2l)√(T/μ). */
export const stringFreq = (n: number, l: number, T: number, mu: number) => (n / (2 * l)) * Math.sqrt(T / mu)
/** Melde: transverse arrangement — the string vibrates at the fork frequency; longitudinal — at half of it. */
export const meldeStringFreq = (fFork: number, arrangement: 'transverse' | 'longitudinal') => (arrangement === 'transverse' ? fFork : fFork / 2)
/**
 * Steady-state amplitude envelope of a string driven at one end (small amplitude a₀) at frequency f.
 * Damped standing waves use complex wavenumber k = ω/v − iγ/(2v). |y(x)| = a₀ |sin k(l − x)| / |sin kl|.
 */
export function drivenEnvelope(x: number, l: number, f: number, v: number, a0: number, gamma: number) {
  const kr = (2 * Math.PI * f) / v, ki = -gamma / (2 * v)
  const sinAbs = (re: number, im: number) => Math.sqrt(Math.sin(re) ** 2 * Math.cosh(im) ** 2 + Math.cos(re) ** 2 * Math.sinh(im) ** 2)
  return (a0 * sinAbs(kr * (l - x), ki * (l - x))) / Math.max(1e-12, sinAbs(kr * l, ki * l))
}
export const STRING_WIRES = {
  steel: { name: 'Steel wire (0.3 mm)', mu: 5.55e-4, magnetic: true },
  brass: { name: 'Brass wire (0.3 mm)', mu: 6.0e-4, magnetic: false },
  copper: { name: 'Copper wire (0.25 mm)', mu: 4.38e-4, magnetic: false },
  thread: { name: 'Cotton thread', mu: 2.0e-4, magnetic: false },
} as const
export type StringWireId = keyof typeof STRING_WIRES

/* ───── Kundt's tube ───── */
export const RODS = {
  brass: { name: 'Brass', Y: 1.0e11, rho: 8500 },
  steel: { name: 'Steel', Y: 2.0e11, rho: 7850 },
  aluminium: { name: 'Aluminium', Y: 6.9e10, rho: 2700 },
  glass: { name: 'Glass', Y: 6.5e10, rho: 2500 },
  copper: { name: 'Copper', Y: 1.17e11, rho: 8960 },
} as const
export type RodId = keyof typeof RODS
export const GASES = {
  air: { name: 'Air', gamma: 1.4, M: 0.028965 },
  co2: { name: 'Carbon dioxide', gamma: 1.289, M: 0.04401 },
  helium: { name: 'Helium', gamma: 1.667, M: 0.004003 },
  argon: { name: 'Argon', gamma: 1.667, M: 0.039948 },
} as const
export type GasId = keyof typeof GASES
/** Speed of sound in an ideal gas: v = √(γRT/M). */
export const gasSound = (id: GasId, T: number) => Math.sqrt((GASES[id].gamma * 8.314462618 * (T + 273.15)) / GASES[id].M)
/** Longitudinal speed in a thin rod: v = √(Y/ρ). */
export const rodSound = (id: RodId) => Math.sqrt(RODS[id].Y / RODS[id].rho)
/** Rod clamped at its middle: fundamental f = v/(2L). */
export const rodFreq = (id: RodId, L: number) => rodSound(id) / (2 * L)
/**
 * Pressure amplitude of the air column (rod end acts as a pressure antinode source, piston is rigid) of length d at wavenumber k,
 * with a small attenuation α: ∝ 1/|sin(kd − iαd)|.
 */
export function columnResponse(d: number, k: number, alpha = 0.6) {
  const re = k * d, im = alpha * d
  return 1 / Math.sqrt(Math.sin(re) ** 2 * Math.cosh(im) ** 2 + Math.cos(re) ** 2 * Math.sinh(im) ** 2)
}

/* ───── Ultrasonic interferometer ───── */
export const ULTRA_LIQUIDS = {
  water: { name: 'Water', v: 1497, rho: 997 },
  kerosene: { name: 'Kerosene', v: 1324, rho: 810 },
  benzene: { name: 'Benzene', v: 1295, rho: 874 },
  ethanol: { name: 'Ethanol', v: 1144, rho: 789 },
  ccl4: { name: 'Carbon tetrachloride', v: 926, rho: 1586 },
  glycerol: { name: 'Glycerol', v: 1904, rho: 1261 },
} as const
export type UltraId = keyof typeof ULTRA_LIQUIDS
/** Temperature dependence near 25 °C for water (dv/dT ≈ +2.5 m/s/K); other liquids ≈ −3.5 m/s/K. */
export const ultraSpeed = (id: UltraId, T: number) => ULTRA_LIQUIDS[id].v + (id === 'water' ? 2.5 : id === 'glycerol' ? -1.8 : -3.5) * (T - 25)
/** Crystal anode current against reflector distance d: standing-wave loading of the crystal (Fabry–Pérot-like). */
export const ultraCurrent = (d: number, lambda: number, att: number, I0 = 60, swing = 40) => {
  const k = (2 * Math.PI) / lambda
  return I0 - swing * Math.exp(-att * d) / (1 + 25 * Math.sin(k * d) ** 2)
}
export const adiabaticCompressibility = (v: number, rho: number) => 1 / (rho * v * v)

/* ───── Electronic oscillators ───── */
/** Two-transistor astable: each half period t = RC·ln((2Vcc − Vbe)/(Vcc − Vbe)). */
export const astableHalf = (R: number, C: number, Vcc: number, Vbe = 0.6) => R * C * Math.log((2 * Vcc - Vbe) / (Vcc - Vbe))
/** Waveforms of the astable at time t (s): collector and base voltages of Q1, with collector edge time constant Rc·C. */
export function astableWave(t: number, o: { R1: number; C1: number; R2: number; C2: number; Rc: number; Vcc: number; Vsat?: number }) {
  const Vbe = 0.6, Vsat = o.Vsat ?? 0.2
  const t1 = astableHalf(o.R2, o.C2, o.Vcc, Vbe) // Q1 OFF time: C2 recharges through R2 into Q1's base
  const t2 = astableHalf(o.R1, o.C1, o.Vcc, Vbe) // Q1 ON time
  const T = t1 + t2
  const s = ((t % T) + T) % T
  if (s < t1) {
    // Q1 off: its base recovers from −(Vcc − Vbe) toward Vcc (same model as astableHalf); its collector rises through Rc charging C1.
    const vb = o.Vcc - (2 * o.Vcc - Vbe) * Math.exp(-s / (o.R2 * o.C2))
    const vc = o.Vcc - (o.Vcc - Vsat) * Math.exp(-s / (o.Rc * o.C1))
    return { vc1: vc, vb1: Math.min(vb, Vbe), T, duty: t2 / T }
  }
  return { vc1: Vsat, vb1: Vbe, T, duty: t2 / T }
}
/** Colpitts: f = 1/(2π√(L·C₁C₂/(C₁+C₂))), start-up requires amplifier gain ≥ C₂/C₁. */
export const colpitts = (L: number, C1: number, C2: number) => ({ f: 1 / (2 * Math.PI * Math.sqrt((L * C1 * C2) / (C1 + C2))), gainNeeded: C2 / C1 })
/** Hartley: f = 1/(2π√((L₁+L₂+2M)C)), start-up requires gain ≥ (L₁+M)/(L₂+M). */
export const hartley = (L1: number, L2: number, M: number, C: number) => ({ f: 1 / (2 * Math.PI * Math.sqrt((L1 + L2 + 2 * M) * C)), gainNeeded: (L1 + M) / (L2 + M) })
/**
 * Envelope of a feedback LC oscillator: the amplitude grows at σ = (ω/2Q)(G/Gneeded − 1) and saturates at the
 * supply-limited amplitude Amax (logistic growth from the noise floor a0). For G below the threshold it decays.
 */
export function oscEnvelope(t: number, f: number, Q: number, G: number, Gneeded: number, Amax: number, a0 = 1e-3) {
  const sigma = ((2 * Math.PI * f) / (2 * Q)) * (G / Gneeded - 1)
  if (sigma <= 0) return a0 * Math.exp(sigma * t)
  const e = Math.exp(sigma * t)
  return (Amax * a0 * e) / (Amax + a0 * (e - 1))
}
