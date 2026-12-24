/** Standard reduction potentials (V vs SHE, 25 °C; CRC / Bard), Nernst equation, Faraday's laws. */
export const F = 96485.33212
export const R = 8.314462618

export type Couple = { metal: string; ion: string; z: number; E0: number; M: number; ionColour: string; metalColour: string }
export const COUPLES: Couple[] = [
  { metal: 'Mg', ion: 'Mg²⁺', z: 2, E0: -2.372, M: 24.305, ionColour: '#e0f2fe', metalColour: '#d4d4d8' },
  { metal: 'Al', ion: 'Al³⁺', z: 3, E0: -1.662, M: 26.982, ionColour: '#e0f2fe', metalColour: '#e5e7eb' },
  { metal: 'Zn', ion: 'Zn²⁺', z: 2, E0: -0.762, M: 65.38, ionColour: '#e0f2fe', metalColour: '#a1a1aa' },
  { metal: 'Fe', ion: 'Fe²⁺', z: 2, E0: -0.447, M: 55.845, ionColour: '#d9f99d', metalColour: '#71717a' },
  { metal: 'Ni', ion: 'Ni²⁺', z: 2, E0: -0.257, M: 58.693, ionColour: '#86efac', metalColour: '#a8a29e' },
  { metal: 'Pb', ion: 'Pb²⁺', z: 2, E0: -0.126, M: 207.2, ionColour: '#e0f2fe', metalColour: '#64748b' },
  { metal: 'Cu', ion: 'Cu²⁺', z: 2, E0: 0.342, M: 63.546, ionColour: '#3b8fe0', metalColour: '#b45309' },
  { metal: 'Ag', ion: 'Ag⁺', z: 1, E0: 0.7996, M: 107.87, ionColour: '#e0f2fe', metalColour: '#d1d5db' },
]
export const couple = (m: string) => COUPLES.find((c) => c.metal === m)!

const lcm = (a: number, b: number) => { const g = (x: number, y: number): number => (y ? g(y, x % y) : x); return (a * b) / g(a, b) }

/**
 * Galvanic cell from two metal/ion half-cells. The couple with the lower E° is the anode.
 * Overall: b·A + a·Bᵇ⁺… with n = lcm(zA, zB) electrons; Q = [anode ion]^(n/zA) / [cathode ion]^(n/zB).
 */
export function galvanic(a: Couple, cA: number, b: Couple, cB: number, T = 298.15) {
  const [an, can, cat, ccat] = a.E0 <= b.E0 ? [a, cA, b, cB] : [b, cB, a, cA]
  const n = lcm(an.z, cat.z)
  const E0 = cat.E0 - an.E0
  const Q = can ** (n / an.z) / ccat ** (n / cat.z)
  const E = E0 - ((R * T) / (n * F)) * Math.log(Q)
  return { anode: an, cathode: cat, n, E0, E, Q, anodeConc: can, cathodeConc: ccat }
}

/** Moles of electrons, product moles and mass for charge Q = I t. */
export const faradayMoles = (I: number, t: number, z: number) => (I * t) / (z * F)
export const depositedMass = (I: number, t: number, z: number, M: number) => faradayMoles(I, t, z) * M
/** Gas volume (mL) at T (K) and 101.325 kPa. */
export const gasVolumeMl = (mol: number, T = 298.15) => ((mol * R * T) / 101325) * 1e6

export type ElectrolysisSystem = { id: string; name: string; electrolyte: string; electrodes: string; cathode: { eq: string; product: string; z: number; gas: boolean; M?: number; colour: string }; anode: { eq: string; product: string; z: number; gas: boolean; M?: number; colour: string }; minVoltage: number; solutionColour: string; note: string }
export const ELECTROLYSIS: ElectrolysisSystem[] = [
  { id: 'water', name: 'Acidified water', electrolyte: 'H₂SO₄(aq), dilute', electrodes: 'Platinum', cathode: { eq: '2H⁺ + 2e⁻ → H₂', product: 'H₂', z: 2, gas: true, colour: '#e0f2fe' }, anode: { eq: '2H₂O → O₂ + 4H⁺ + 4e⁻', product: 'O₂', z: 4, gas: true, colour: '#e0f2fe' }, minVoltage: 1.8, solutionColour: '#e0f2fe', note: 'Thermodynamic minimum 1.23 V; about 1.8 V is needed in practice because of overpotential. H₂ and O₂ form in a 2 : 1 volume ratio.' },
  { id: 'cuso4', name: 'Copper(II) sulfate, copper electrodes', electrolyte: 'CuSO₄(aq)', electrodes: 'Copper', cathode: { eq: 'Cu²⁺ + 2e⁻ → Cu', product: 'Cu', z: 2, gas: false, M: 63.546, colour: '#b45309' }, anode: { eq: 'Cu → Cu²⁺ + 2e⁻', product: 'Cu²⁺ (anode dissolves)', z: 2, gas: false, M: -63.546, colour: '#b45309' }, minVoltage: 0.05, solutionColour: '#3b8fe0', note: 'Copper is transferred from anode to cathode (electrorefining); the blue colour stays constant.' },
  { id: 'brine', name: 'Concentrated brine', electrolyte: 'NaCl(aq), concentrated', electrodes: 'Graphite / titanium', cathode: { eq: '2H₂O + 2e⁻ → H₂ + 2OH⁻', product: 'H₂', z: 2, gas: true, colour: '#e0f2fe' }, anode: { eq: '2Cl⁻ → Cl₂ + 2e⁻', product: 'Cl₂', z: 2, gas: true, colour: '#d9f99d' }, minVoltage: 2.2, solutionColour: '#e0f2fe', note: 'Chlorine is produced at the anode (chlor-alkali process); the solution around the cathode becomes alkaline.' },
]
