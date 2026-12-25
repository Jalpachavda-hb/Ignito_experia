/** Ideal-gas relations and Maxwell–Boltzmann sampling. SI units internally: Pa, m³, K, mol. */
export const R = 8.314462618

export const GASES = [
  { id: 'He', name: 'Helium', M: 4.0026, colour: '#a5f3fc' },
  { id: 'N2', name: 'Nitrogen', M: 28.014, colour: '#93c5fd' },
  { id: 'O2', name: 'Oxygen', M: 31.998, colour: '#fca5a5' },
  { id: 'Ar', name: 'Argon', M: 39.948, colour: '#c4b5fd' },
  { id: 'CO2', name: 'Carbon dioxide', M: 44.009, colour: '#d4d4d8' },
] as const

export type GasLaw = 'boyle' | 'charles' | 'gay-lussac' | 'avogadro' | 'ideal' | 'combined'
/** Which quantity is held constant (locked) and which one the law solves for. */
export const LAWS: Record<GasLaw, { name: string; constant: ('P' | 'V' | 'T' | 'n')[]; free: ('P' | 'V' | 'T' | 'n')[]; dependent: 'P' | 'V' | 'T' | 'n'; x: 'P' | 'V' | 'T' | 'n'; y: 'P' | 'V' | 'T' | 'n' }> = {
  boyle: { name: "Boyle's law", constant: ['T', 'n'], free: ['V'], dependent: 'P', x: 'V', y: 'P' },
  charles: { name: "Charles's law", constant: ['P', 'n'], free: ['T'], dependent: 'V', x: 'T', y: 'V' },
  'gay-lussac': { name: "Gay-Lussac's law", constant: ['V', 'n'], free: ['T'], dependent: 'P', x: 'T', y: 'P' },
  avogadro: { name: "Avogadro's law", constant: ['P', 'T'], free: ['n'], dependent: 'V', x: 'n', y: 'V' },
  ideal: { name: 'Ideal gas law', constant: [], free: ['V', 'T', 'n'], dependent: 'P', x: 'V', y: 'P' },
  combined: { name: 'Combined gas law', constant: ['n'], free: ['V', 'T'], dependent: 'P', x: 'V', y: 'P' },
}

/** Solves PV = nRT for the dependent variable. P in kPa, V in L, T in K, n in mol. */
export function solveGas(s: { P: number; V: number; T: number; n: number }, dependent: 'P' | 'V' | 'T' | 'n') {
  const o = { ...s }
  if (dependent === 'P') o.P = (o.n * R * o.T) / o.V // kPa·L = J
  else if (dependent === 'V') o.V = (o.n * R * o.T) / o.P
  else if (dependent === 'T') o.T = (o.P * o.V) / (o.n * R)
  else o.n = (o.P * o.V) / (R * o.T)
  return o
}

export const vrms = (T: number, Mgmol: number) => Math.sqrt((3 * R * T) / (Mgmol / 1000))
export const vmean = (T: number, Mgmol: number) => Math.sqrt((8 * R * T) / (Math.PI * (Mgmol / 1000)))

/** Gaussian sample (Box–Muller) — each velocity component of an ideal gas is normal with σ² = kT/m. */
export function gaussian(rand: () => number) {
  const u = Math.max(1e-12, rand()), v = rand()
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
}
