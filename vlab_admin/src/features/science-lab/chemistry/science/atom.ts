/** Electron configurations, shells, valence electrons, ions and isotopes. */
import { BY_Z, ELEMENTS } from './elements.ts'

export type Subshell = { n: number; l: number; electrons: number }
const L = 'spdf'
export const CAPACITY = [2, 6, 10, 14]
/** Madelung (Aufbau) filling order. */
export const AUFBAU: [number, number][] = [[1, 0], [2, 0], [2, 1], [3, 0], [3, 1], [4, 0], [3, 2], [4, 1], [5, 0], [4, 2], [5, 1], [6, 0], [4, 3], [5, 2], [6, 1], [7, 0], [5, 3], [6, 2], [7, 1]]
const NOBLE: Record<string, number> = { He: 2, Ne: 10, Ar: 18, Kr: 36, Xe: 54, Rn: 86 }

export const subshellName = (s: { n: number; l: number }) => `${s.n}${L[s.l]}`

function parseConfig(text: string): Subshell[] {
  const out: Subshell[] = []
  for (const tok of text.trim().split(/\s+/)) {
    const core = tok.match(/^\[(\w+)\]$/)
    if (core) { out.push(...neutralConfig(NOBLE[core[1]])); continue }
    const m = tok.match(/^(\d)([spdf])(\d+)$/)
    if (m) out.push({ n: Number(m[1]), l: L.indexOf(m[2]), electrons: Number(m[3]) })
  }
  return out
}

/** Measured ground-state configuration of the neutral atom (includes Cr, Cu, Pd … exceptions). */
export function neutralConfig(z: number): Subshell[] {
  if (z <= 0) return []
  return sortShells(parseConfig(BY_Z(z).electronConfiguration))
}

const sortShells = (c: Subshell[]) => [...c].sort((a, b) => a.n - b.n || a.l - b.l)

/** Pure Aufbau filling for `count` electrons (used when adding electrons beyond the neutral atom). */
export function aufbau(count: number): Subshell[] {
  const out: Subshell[] = []
  let left = count
  for (const [n, l] of AUFBAU) {
    if (left <= 0) break
    const e = Math.min(left, CAPACITY[l])
    out.push({ n, l, electrons: e })
    left -= e
  }
  return sortShells(out)
}

/**
 * Configuration of an atom/ion with `z` protons and `electrons` electrons. Cations lose electrons
 * from the highest n first (then highest l), so transition metals lose 4s before 3d. Anions add
 * electrons in Aufbau order after the neutral configuration.
 */
export function configuration(z: number, electrons: number): Subshell[] {
  if (electrons <= 0) return []
  let c = neutralConfig(z).map((s) => ({ ...s }))
  let have = c.reduce((a, s) => a + s.electrons, 0)
  while (have > electrons) {
    const occ = c.filter((s) => s.electrons > 0).sort((a, b) => b.n - a.n || b.l - a.l)[0]
    occ.electrons--; have--
  }
  if (have < electrons) {
    for (const [n, l] of AUFBAU) {
      if (have >= electrons) break
      let s = c.find((x) => x.n === n && x.l === l)
      if (!s) { s = { n, l, electrons: 0 }; c.push(s) }
      const add = Math.min(CAPACITY[l] - s.electrons, electrons - have)
      s.electrons += add; have += add
    }
  }
  c = c.filter((s) => s.electrons > 0)
  return sortShells(c)
}

export const configString = (c: Subshell[]) => c.map((s) => `${subshellName(s)}${s.electrons}`).join(' ')

/** Configuration with a noble-gas core abbreviation, when the core is fully present. */
export function shortConfig(c: Subshell[]): string {
  const total = c.reduce((a, s) => a + s.electrons, 0)
  const core = Object.entries(NOBLE).filter(([, n]) => n < total).sort((a, b) => b[1] - a[1])
  for (const [sym, n] of core) {
    const coreShells = neutralConfig(n)
    const ok = coreShells.every((cs) => (c.find((s) => s.n === cs.n && s.l === cs.l)?.electrons ?? 0) >= cs.electrons)
    if (!ok) continue
    const rest = c.map((s) => ({ ...s, electrons: s.electrons - (coreShells.find((cs) => cs.n === s.n && cs.l === s.l)?.electrons ?? 0) })).filter((s) => s.electrons > 0)
    return `[${sym}] ${configString(rest)}`.trim()
  }
  return configString(c)
}

/** Electrons per principal shell n = 1..7. */
export function shells(c: Subshell[]): number[] {
  const out: number[] = []
  for (const s of c) out[s.n - 1] = (out[s.n - 1] ?? 0) + s.electrons
  return Array.from({ length: out.length }, (_, i) => out[i] ?? 0)
}

/**
 * Valence electrons: outer-shell s+p electrons for main-group atoms; for d- and f-block atoms the
 * outer s plus the unfilled (n−1)d / (n−2)f electrons (the usual teaching convention).
 */
export function valenceElectrons(c: Subshell[]): number {
  if (c.length === 0) return 0
  const nMax = Math.max(...c.map((s) => s.n))
  const outer = c.filter((s) => s.n === nMax && s.l <= 1).reduce((a, s) => a + s.electrons, 0)
  const d = c.find((s) => s.n === nMax - 1 && s.l === 2)
  const f = c.find((s) => s.n === nMax - 2 && s.l === 3)
  const partial = (s?: Subshell) => (s && s.electrons < CAPACITY[s.l] ? s.electrons : 0)
  return outer + partial(d) + partial(f)
}

/** Unpaired electrons by Hund's rule. */
export function unpaired(c: Subshell[]): number {
  return c.reduce((a, s) => { const orbitals = 2 * s.l + 1; return a + (s.electrons <= orbitals ? s.electrons : 2 * orbitals - s.electrons) }, 0)
}

/** Naturally occurring isotopes (mass number → abundance %) and notable radioisotopes (half-life). IUPAC/NUBASE. */
export const ISOTOPES: Record<number, { stable: Record<number, number>; radioactive?: Record<number, string> }> = {
  1: { stable: { 1: 99.9885, 2: 0.0115 }, radioactive: { 3: '12.32 y' } },
  2: { stable: { 3: 0.000134, 4: 99.999866 } },
  3: { stable: { 6: 7.59, 7: 92.41 } },
  4: { stable: { 9: 100 }, radioactive: { 10: '1.39 My' } },
  5: { stable: { 10: 19.9, 11: 80.1 } },
  6: { stable: { 12: 98.93, 13: 1.07 }, radioactive: { 11: '20.4 min', 14: '5730 y' } },
  7: { stable: { 14: 99.636, 15: 0.364 }, radioactive: { 13: '9.97 min' } },
  8: { stable: { 16: 99.757, 17: 0.038, 18: 0.205 }, radioactive: { 15: '122 s' } },
  9: { stable: { 19: 100 }, radioactive: { 18: '109.8 min' } },
  10: { stable: { 20: 90.48, 21: 0.27, 22: 9.25 } },
  11: { stable: { 23: 100 }, radioactive: { 22: '2.60 y', 24: '14.96 h' } },
  12: { stable: { 24: 78.99, 25: 10.0, 26: 11.01 } },
  13: { stable: { 27: 100 }, radioactive: { 26: '0.717 My' } },
  14: { stable: { 28: 92.223, 29: 4.685, 30: 3.092 } },
  15: { stable: { 31: 100 }, radioactive: { 32: '14.27 d' } },
  16: { stable: { 32: 94.99, 33: 0.75, 34: 4.25, 36: 0.01 }, radioactive: { 35: '87.4 d' } },
  17: { stable: { 35: 75.76, 37: 24.24 }, radioactive: { 36: '301 ky' } },
  18: { stable: { 36: 0.3336, 38: 0.0629, 40: 99.6035 } },
  19: { stable: { 39: 93.2581, 41: 6.7302 }, radioactive: { 40: '1.25 Gy (0.0117 % natural)' } },
  20: { stable: { 40: 96.941, 42: 0.647, 43: 0.135, 44: 2.086, 46: 0.004, 48: 0.187 } },
  26: { stable: { 54: 5.845, 56: 91.754, 57: 2.119, 58: 0.282 }, radioactive: { 59: '44.5 d' } },
  27: { stable: { 59: 100 }, radioactive: { 60: '5.27 y' } },
  29: { stable: { 63: 69.15, 65: 30.85 } },
  53: { stable: { 127: 100 }, radioactive: { 131: '8.02 d' } },
  55: { stable: { 133: 100 }, radioactive: { 137: '30.08 y' } },
  82: { stable: { 204: 1.4, 206: 24.1, 207: 22.1, 208: 52.4 } },
  88: { stable: {}, radioactive: { 226: '1600 y' } },
  92: { stable: {}, radioactive: { 234: '245.5 ky', 235: '704 My', 238: '4.468 Gy' } },
}

export type IsotopeStatus = { kind: 'stable'; abundance: number } | { kind: 'radioactive'; halfLife: string } | { kind: 'unknown' }
export function isotopeStatus(z: number, a: number): IsotopeStatus {
  const d = ISOTOPES[z]
  if (d?.stable[a] != null) return { kind: 'stable', abundance: d.stable[a] }
  if (d?.radioactive?.[a]) return { kind: 'radioactive', halfLife: d.radioactive[a] }
  return { kind: 'unknown' }
}
/** Most abundant (or most common) mass number for Z. */
export function commonMassNumber(z: number): number {
  const d = ISOTOPES[z]
  if (d && Object.keys(d.stable).length) return Number(Object.entries(d.stable).sort((a, b) => b[1] - a[1])[0][0])
  return Math.round(ELEMENTS[z - 1].atomicMass)
}

/** Hydrogen-like energy level, eV (exact for one-electron species). */
export const hydrogenLevel = (n: number, z = 1) => (-13.605693 * z * z) / (n * n)
/** Photon wavelength (nm) for an energy difference (eV). */
export const photonNm = (deltaEv: number) => 1239.84198 / Math.abs(deltaEv)
