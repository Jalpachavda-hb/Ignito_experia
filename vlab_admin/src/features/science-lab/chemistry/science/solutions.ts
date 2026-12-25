/**
 * Solubility curves (g solute per 100 g water, 0–100 °C every 10 °C; CRC Handbook / standard
 * solubility tables) and the dissolution / crystallisation model.
 */
export type Solute = { id: string; name: string; formula: string; molarMass: number; curve: number[]; crystal: string; solution: string; note?: string }

export const SOLUTES: Solute[] = [
  { id: 'KNO3', name: 'Potassium nitrate', formula: 'KNO3', molarMass: 101.1, curve: [13.3, 20.9, 31.6, 45.8, 63.9, 85.5, 110, 138, 169, 202, 246], crystal: '#f8fafc', solution: '#e0f2fe' },
  { id: 'NaCl', name: 'Sodium chloride', formula: 'NaCl', molarMass: 58.44, curve: [35.7, 35.8, 36.0, 36.3, 36.6, 37.0, 37.3, 37.8, 38.4, 39.0, 39.8], crystal: '#ffffff', solution: '#e0f2fe' },
  { id: 'KCl', name: 'Potassium chloride', formula: 'KCl', molarMass: 74.55, curve: [28.0, 31.2, 34.2, 37.2, 40.1, 42.6, 45.8, 48.8, 51.3, 53.9, 56.3], crystal: '#ffffff', solution: '#e0f2fe' },
  { id: 'NH4Cl', name: 'Ammonium chloride', formula: 'NH4Cl', molarMass: 53.49, curve: [29.4, 33.3, 37.2, 41.4, 45.8, 50.4, 55.2, 60.2, 65.6, 71.3, 77.3], crystal: '#ffffff', solution: '#e0f2fe' },
  { id: 'CuSO4', name: 'Copper(II) sulfate (anhydrous basis)', formula: 'CuSO4', molarMass: 159.61, curve: [14.2, 16.8, 20.0, 23.9, 28.5, 34.0, 40.4, 47.9, 57.0, 67.5, 77.0], crystal: '#2b7bd8', solution: '#3b8fe0', note: 'Crystallises from water as blue CuSO₄·5H₂O; the hydrated [Cu(H₂O)₆]²⁺ ion gives the blue colour.' },
  { id: 'sucrose', name: 'Sucrose', formula: 'C12H22O11', molarMass: 342.3, curve: [179, 190, 204, 219, 238, 260, 287, 320, 362, 415, 487], crystal: '#fffbeb', solution: '#f1f5f9' },
]

/** Solubility at T (°C), linear interpolation in the 10 °C table. */
export function solubility(s: Solute, T: number): number {
  const t = Math.max(0, Math.min(100, T)) / 10
  const i = Math.min(9, Math.floor(t)), f = t - i
  return s.curve[i] * (1 - f) + s.curve[i + 1] * f
}

export type SolutionState = { dissolved: number; solid: number; crystallising: boolean }
export type SaturationState = 'unsaturated' | 'saturated' | 'supersaturated'

/** Saturation state: within 0.5 % of the limit counts as saturated. */
export function saturation(dissolved: number, capacity: number): SaturationState {
  if (dissolved > capacity * 1.005) return 'supersaturated'
  if (dissolved >= capacity * 0.995) return 'saturated'
  return 'unsaturated'
}

/**
 * Advances dissolution/crystallisation by dt seconds. Dissolution approaches saturation with a
 * first-order rate scaled by stirring and by the amount of solid present. A supersaturated
 * solution stays metastable unless seeded (or the excess exceeds 40 %), then crystallises.
 */
export function stepSolution(st: SolutionState, capacity: number, stir: number, seeded: boolean, dt: number): SolutionState {
  let { dissolved, solid, crystallising } = st
  if (dissolved < capacity && solid > 0) {
    const rate = (0.15 + 0.5 * stir) * Math.min(1, solid / 5 + 0.2)
    const d = Math.min(solid, (capacity - dissolved) * (1 - Math.exp(-rate * dt)) + 1e-4)
    dissolved += d; solid -= d
  } else if (dissolved > capacity) {
    if (seeded || solid > 0.01 || dissolved > capacity * 1.4) crystallising = true
    if (crystallising) {
      const d = (dissolved - capacity) * (1 - Math.exp(-0.6 * dt))
      dissolved -= d; solid += d
    }
  }
  if (dissolved <= capacity * 1.001) crystallising = false
  return { dissolved: Math.max(0, dissolved), solid: Math.max(0, solid), crystallising }
}

/** Molarity using the water volume (1 g ≈ 1 mL) as the solution volume (stated approximation). */
export const molarity = (dissolved: number, molarMass: number, waterG: number) => dissolved / molarMass / (waterG / 1000)
export const massPercent = (dissolved: number, waterG: number) => (100 * dissolved) / (dissolved + waterG)
