/** Separation science: Raoult's-law distillation of ethanol–water, chromatography, liquid densities. */
import { SUBSTANCES, vapourPressure } from './phase.ts'

const water = SUBSTANCES.find((s) => s.id === 'water')!
const ethanol = SUBSTANCES.find((s) => s.id === 'ethanol')!

/** Bubble-point temperature (°C) of an ethanol mole fraction x at P (kPa), ideal Raoult's law. */
export function bubblePoint(x: number, P = 101.325): number {
  let lo = 60, hi = 110
  for (let i = 0; i < 60; i++) {
    const T = (lo + hi) / 2
    const p = x * vapourPressure(ethanol, T) + (1 - x) * vapourPressure(water, T)
    if (p > P) hi = T; else lo = T
  }
  return (lo + hi) / 2
}
/** Vapour mole fraction of ethanol in equilibrium with liquid x. */
export function vapourFraction(x: number, P = 101.325): number {
  const T = bubblePoint(x, P)
  return Math.min(1, (x * vapourPressure(ethanol, T)) / P)
}
/** Vapour leaving a column with `plates` equilibrium stages at total reflux (simple distillation = 1). */
export function columnTop(x: number, plates: number, P = 101.325): number {
  let y = x
  for (let i = 0; i < plates; i++) y = vapourFraction(y, P)
  return y
}

/** Molar enthalpy of vaporisation (kJ/mol) of the mixture, linear in composition. */
export const mixHvap = (x: number) => x * ((ethanol.Lv * ethanol.M) / 1000) + (1 - x) * ((water.Lv * water.M) / 1000)
export const ETHANOL_M = ethanol.M
export const WATER_M = water.M

/** Paper chromatography of a black water-soluble ink (water/ethanol solvent). Representative Rf. */
export const INK_DYES = [
  { name: 'Yellow dye', colour: '#eab308', rf: 0.82 },
  { name: 'Red / magenta dye', colour: '#db2777', rf: 0.56 },
  { name: 'Blue dye', colour: '#2563eb', rf: 0.31 },
]
export const REFERENCE_DYES = [
  { name: 'Reference A (blue)', colour: '#2563eb', rf: 0.31 },
  { name: 'Reference B (yellow)', colour: '#eab308', rf: 0.82 },
]

/** Immiscible liquid pairs for the separating funnel (densities at 20 °C, g/mL). */
export const LIQUID_PAIRS = [
  { id: 'hexane-water', top: { name: 'Hexane', density: 0.655, colour: '#fef9c3' }, bottom: { name: 'Water (with dissolved salt dye)', density: 0.998, colour: '#93c5fd' } },
  { id: 'water-dcm', top: { name: 'Water', density: 0.998, colour: '#bfdbfe' }, bottom: { name: 'Dichloromethane', density: 1.326, colour: '#e9d5ff' } },
  { id: 'oil-water', top: { name: 'Vegetable oil', density: 0.92, colour: '#fde047' }, bottom: { name: 'Water', density: 0.998, colour: '#bfdbfe' } },
]

/** Iodine: sublimes appreciably on gentle heating (vapour pressure ~0.04 kPa at 25 °C, ~6 kPa at 100 °C). */
export const iodineVapourKPa = (T: number) => 101.325 * Math.exp((-62420 / 8.314462618) * (1 / (T + 273.15) - 1 / (184.3 + 273.15)))
