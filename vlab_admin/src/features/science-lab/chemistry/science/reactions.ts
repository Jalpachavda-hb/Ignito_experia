/**
 * Reaction library. Standard enthalpies of formation ΔHf° (kJ/mol, 298 K) from the NIST-JANAF /
 * CRC tables; balance is verified from the formulas, not asserted.
 */
import { parseFormula } from './elements.ts'

export type ReactionType = 'combination' | 'decomposition' | 'single-displacement' | 'double-displacement' | 'combustion' | 'neutralization' | 'precipitation' | 'redox' | 'exothermic' | 'endothermic'
export const TYPE_LABEL: Record<ReactionType, string> = {
  combination: 'Combination', decomposition: 'Decomposition', 'single-displacement': 'Single displacement', 'double-displacement': 'Double displacement', combustion: 'Combustion', neutralization: 'Neutralisation', precipitation: 'Precipitation', redox: 'Redox', exothermic: 'Exothermic', endothermic: 'Endothermic',
}

export type Term = { n: number; f: string; state: 's' | 'l' | 'g' | 'aq'; dHf: number; colour?: string; display?: string }
export type Reaction = {
  id: string; name: string; types: ReactionType[]; reactants: Term[]; products: Term[]
  conditions: string; observations: string[]; vessel: 'beaker' | 'tube' | 'crucible' | 'jar'
  /** Mass of solution (g) per mole of the first reactant, for the ΔT estimate in aqueous reactions. */
  solutionGPerMol?: number
  gas?: string; precipitate?: { f: string; colour: string }; startColour?: string; endColour?: string; light?: boolean
  redox?: { oxidised: string; reduced: string }
}

const T = (n: number, f: string, state: Term['state'], dHf: number, extra: Partial<Term> = {}): Term => ({ n, f, state, dHf, ...extra })

export const REACTIONS: Reaction[] = [
  { id: 'h2-o2', name: 'Hydrogen burns in oxygen', types: ['combination', 'combustion', 'redox', 'exothermic'], reactants: [T(2, 'H2', 'g', 0), T(1, 'O2', 'g', 0)], products: [T(2, 'H2O', 'l', -285.83)], conditions: 'Ignition (spark)', observations: ['Squeaky pop / pale blue flame', 'Water droplets condense'], vessel: 'jar', light: true, redox: { oxidised: 'H (0 → +1)', reduced: 'O (0 → −2)' } },
  { id: 'mg-o2', name: 'Magnesium burns in air', types: ['combination', 'redox', 'exothermic'], reactants: [T(2, 'Mg', 's', 0), T(1, 'O2', 'g', 0)], products: [T(2, 'MgO', 's', -601.6, { colour: '#f8fafc' })], conditions: 'Heated in a Bunsen flame', observations: ['Brilliant white light', 'White powder (MgO) forms'], vessel: 'crucible', light: true, redox: { oxidised: 'Mg (0 → +2)', reduced: 'O (0 → −2)' } },
  { id: 'h2o2', name: 'Catalytic decomposition of hydrogen peroxide', types: ['decomposition', 'redox', 'exothermic'], reactants: [T(2, 'H2O2', 'aq', -191.17)], products: [T(2, 'H2O', 'l', -285.83), T(1, 'O2', 'g', 0)], conditions: 'MnO₂ catalyst, room temperature', observations: ['Vigorous effervescence', 'Gas relights a glowing splint (O₂)', 'Flask warms'], vessel: 'beaker', gas: 'O2', solutionGPerMol: 1000, redox: { oxidised: 'O (−1 → 0)', reduced: 'O (−1 → −2)' } },
  { id: 'caco3', name: 'Thermal decomposition of limestone', types: ['decomposition', 'endothermic'], reactants: [T(1, 'CaCO3', 's', -1207.6, { colour: '#f5f5f4' })], products: [T(1, 'CaO', 's', -634.9, { colour: '#fafaf9' }), T(1, 'CO2', 'g', -393.51)], conditions: 'Strong heating above about 825 °C', observations: ['Solid glows white-hot', 'Gas turns limewater milky (CO₂)'], vessel: 'crucible', gas: 'CO2' },
  { id: 'zn-cuso4', name: 'Zinc displaces copper', types: ['single-displacement', 'redox', 'exothermic'], reactants: [T(1, 'Zn', 's', 0, { colour: '#a1a1aa' }), T(1, 'CuSO4', 'aq', -844.5)], products: [T(1, 'ZnSO4', 'aq', -1063.2), T(1, 'Cu', 's', 0, { colour: '#b45309' })], conditions: 'Room temperature', observations: ['Blue colour fades', 'Reddish-brown copper coats the zinc', 'Solution warms'], vessel: 'beaker', startColour: '#3b8fe0', endColour: '#e0f2fe', solutionGPerMol: 1000, redox: { oxidised: 'Zn (0 → +2)', reduced: 'Cu (+2 → 0)' } },
  { id: 'agno3-nacl', name: 'Silver chloride precipitate', types: ['double-displacement', 'precipitation', 'exothermic'], reactants: [T(1, 'AgNO3', 'aq', -101.8), T(1, 'NaCl', 'aq', -407.3)], products: [T(1, 'AgCl', 's', -127.0, { colour: '#f8fafc' }), T(1, 'NaNO3', 'aq', -447.5)], conditions: 'Room temperature, mix solutions', observations: ['White curdy precipitate forms immediately', 'Precipitate darkens slowly in light'], vessel: 'tube', precipitate: { f: 'AgCl', colour: '#f8fafc' }, solutionGPerMol: 2000 },
  { id: 'bacl2-na2so4', name: 'Barium sulfate precipitate', types: ['double-displacement', 'precipitation', 'exothermic'], reactants: [T(1, 'BaCl2', 'aq', -871.95), T(1, 'Na2SO4', 'aq', -1389.5)], products: [T(1, 'BaSO4', 's', -1473.2, { colour: '#ffffff' }), T(2, 'NaCl', 'aq', -407.3)], conditions: 'Room temperature (test for sulfate ions)', observations: ['Dense white precipitate'], vessel: 'tube', precipitate: { f: 'BaSO4', colour: '#ffffff' }, solutionGPerMol: 2000 },
  { id: 'pbno3-ki', name: 'Lead iodide "golden rain"', types: ['double-displacement', 'precipitation'], reactants: [T(1, 'Pb(NO3)2', 'aq', NaN), T(2, 'KI', 'aq', NaN)], products: [T(1, 'PbI2', 's', -175.5, { colour: '#facc15' }), T(2, 'KNO3', 'aq', NaN)], conditions: 'Room temperature', observations: ['Bright yellow precipitate'], vessel: 'tube', precipitate: { f: 'PbI2', colour: '#facc15' } },
  { id: 'ch4-o2', name: 'Combustion of methane', types: ['combustion', 'redox', 'exothermic'], reactants: [T(1, 'CH4', 'g', -74.87), T(2, 'O2', 'g', 0)], products: [T(1, 'CO2', 'g', -393.51), T(2, 'H2O', 'l', -285.83)], conditions: 'Ignition in excess oxygen', observations: ['Blue flame', 'Water condenses on a cold surface', 'Gas turns limewater milky'], vessel: 'jar', light: true, gas: 'CO2', redox: { oxidised: 'C (−4 → +4)', reduced: 'O (0 → −2)' } },
  { id: 'hcl-naoh', name: 'Neutralisation of hydrochloric acid', types: ['neutralization', 'double-displacement', 'exothermic'], reactants: [T(1, 'HCl', 'aq', -167.2), T(1, 'NaOH', 'aq', -470.1)], products: [T(1, 'NaCl', 'aq', -407.3), T(1, 'H2O', 'l', -285.83)], conditions: '50 mL of 1.0 M acid + 50 mL of 1.0 M base', observations: ['No visible change', 'Temperature rises by several degrees'], vessel: 'beaker', solutionGPerMol: 2000 },
  { id: 'na-cl2', name: 'Sodium burns in chlorine', types: ['combination', 'redox', 'exothermic'], reactants: [T(2, 'Na', 's', 0, { colour: '#d4d4d8' }), T(1, 'Cl2', 'g', 0)], products: [T(2, 'NaCl', 's', -411.2, { colour: '#ffffff' })], conditions: 'Warm sodium lowered into chlorine', observations: ['Bright yellow-orange flame', 'White solid forms', 'Green-yellow gas is used up'], vessel: 'jar', light: true, redox: { oxidised: 'Na (0 → +1)', reduced: 'Cl (0 → −1)' } },
  { id: 'thermite', name: 'Thermite reaction', types: ['single-displacement', 'redox', 'exothermic'], reactants: [T(2, 'Al', 's', 0, { colour: '#d4d4d8' }), T(1, 'Fe2O3', 's', -824.2, { colour: '#7f1d1d' })], products: [T(1, 'Al2O3', 's', -1675.7, { colour: '#f5f5f4' }), T(2, 'Fe', 'l', 0, { colour: '#f97316' })], conditions: 'Ignited with a magnesium fuse', observations: ['Intense heat and light', 'Molten iron flows out'], vessel: 'crucible', light: true, redox: { oxidised: 'Al (0 → +3)', reduced: 'Fe (+3 → 0)' } },
  { id: 'photosynthesis', name: 'Photosynthesis (overall)', types: ['endothermic', 'redox'], reactants: [T(6, 'CO2', 'g', -393.51), T(6, 'H2O', 'l', -285.83)], products: [T(1, 'C6H12O6', 's', -1273.3), T(6, 'O2', 'g', 0)], conditions: 'Light energy absorbed by chlorophyll', observations: ['Oxygen bubbles from pondweed in light'], vessel: 'beaker', gas: 'O2', redox: { oxidised: 'O (−2 → 0)', reduced: 'C (+4 → 0)' } },
]

/** Atom count on each side; balanced when every element matches. */
export function atomBalance(rx: Reaction): { element: string; left: number; right: number }[] {
  const tally = (side: Term[]) => side.reduce<Record<string, number>>((acc, t) => {
    for (const [el, k] of Object.entries(parseFormula(t.f))) acc[el] = (acc[el] ?? 0) + k * t.n
    return acc
  }, {})
  const L = tally(rx.reactants), R = tally(rx.products)
  return [...new Set([...Object.keys(L), ...Object.keys(R)])].sort().map((el) => ({ element: el, left: L[el] ?? 0, right: R[el] ?? 0 }))
}
export const isBalanced = (rx: Reaction) => atomBalance(rx).every((r) => r.left === r.right)

/** ΔH° (kJ per mole of reaction as written), or null if a formation enthalpy is not tabulated here. */
export function reactionEnthalpy(rx: Reaction): number | null {
  const sum = (side: Term[]) => side.reduce((a, t) => a + t.n * t.dHf, 0)
  const v = sum(rx.products) - sum(rx.reactants)
  return Number.isFinite(v) ? v : null
}

/** Temperature change of the solution for `molesOfReaction` (c = 4.18 J/g·K, no heat loss). */
export function solutionDeltaT(rx: Reaction, molesOfReaction: number): number | null {
  const dH = reactionEnthalpy(rx)
  if (dH == null || !rx.solutionGPerMol) return null
  const massG = rx.solutionGPerMol * molesOfReaction * rx.reactants[0].n
  return (-dH * 1000 * molesOfReaction) / (massG * 4.18)
}

export const termText = (t: Term) => `${t.n > 1 ? t.n : ''}${t.f}(${t.state})`
export const equationText = (rx: Reaction) => `${rx.reactants.map(termText).join(' + ')} → ${rx.products.map(termText).join(' + ')}`
