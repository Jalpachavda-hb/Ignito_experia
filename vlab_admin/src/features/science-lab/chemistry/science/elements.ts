/**
 * Element data for the science laboratory. The 118-element table (IUPAC/CRC) is the one the existing
 * chemistry engine uses; this module adds radii and model colours.
 */
import { ELEMENTS as RAW, ELEMENT_CATEGORIES } from '../../../../../../backend/chemistry/data/elements.js'

export type Element = {
  atomicNumber: number; symbol: string; name: string; atomicMass: number; massIsMostStable: boolean
  category: string; categoryLabel: string; electronConfiguration: string; group: number | null; period: number; state: string
  meltingPointC: number | null; boilingPointC: number | null; densityGcm3: number | null; electronegativity: number | null
  oxidationStates: string[]; compounds: string[]; applications: string[]
}

export const ELEMENTS = RAW as unknown as Element[]
export const CATEGORIES = ELEMENT_CATEGORIES as Record<string, { label: string; color: string }>
export const BY_SYMBOL: Record<string, Element> = Object.fromEntries(ELEMENTS.map((e) => [e.symbol, e]))
export const BY_Z = (z: number) => ELEMENTS[z - 1]

/** Empirical atomic radii, pm (J. C. Slater, J. Chem. Phys. 41, 3199 (1964)). null where not given. */
const SLATER = '25,,145,105,85,70,65,60,50,,180,150,125,110,100,100,100,,220,180,160,140,135,140,140,140,135,135,135,135,130,125,115,115,115,,235,200,180,155,145,145,135,130,135,140,160,155,155,145,145,140,140,,260,215,195,185,185,185,185,185,185,180,175,175,175,175,175,175,175,155,145,135,135,130,135,135,135,150,190,180,160,190,,,,215,195,180,180,175,175,175,175'
export const ATOMIC_RADIUS_PM: (number | null)[] = SLATER.split(',').map((v) => (v ? Number(v) : null))
export const atomicRadius = (z: number): number | null => ATOMIC_RADIUS_PM[z - 1] ?? null

/** Single-bond covalent radii, pm (Cordero et al., Dalton Trans. 2008). */
export const COVALENT_PM: Record<string, number> = { H: 31, He: 28, Li: 128, Be: 96, B: 84, C: 76, N: 71, O: 66, F: 57, Ne: 58, Na: 166, Mg: 141, Al: 121, Si: 111, P: 107, S: 105, Cl: 102, Ar: 106, K: 203, Ca: 176, Fe: 132, Cu: 132, Zn: 122, Br: 120, I: 139, Xe: 140, Ag: 145 }
/** van der Waals radii, pm (Bondi 1964; Mantina et al. 2009 for B, Be, Ca). */
export const VDW_PM: Record<string, number> = { H: 120, He: 140, Li: 182, Be: 153, B: 192, C: 170, N: 155, O: 152, F: 147, Ne: 154, Na: 227, Mg: 173, Al: 184, Si: 210, P: 180, S: 180, Cl: 175, Ar: 188, K: 275, Ca: 231, Cu: 140, Zn: 139, Br: 185, Kr: 202, Ag: 172, I: 198, Xe: 216 }
/** CPK / Jmol model colours (model convention, not the substance's real colour). */
export const CPK: Record<string, string> = {
  H: '#ffffff', He: '#d9ffff', Li: '#cc80ff', Be: '#c2ff00', B: '#ffb5b5', C: '#909090', N: '#3050f8', O: '#ff0d0d', F: '#90e050', Ne: '#b3e3f5', Na: '#ab5cf2', Mg: '#8aff00', Al: '#bfa6a6', Si: '#f0c8a0', P: '#ff8000', S: '#ffff30', Cl: '#1ff01f', Ar: '#80d1e3',
  K: '#8f40d4', Ca: '#3dff00', Fe: '#e06633', Cu: '#c88033', Zn: '#7d80b0', Br: '#a62929', Kr: '#5cb8d1', Ag: '#c0c0c0', I: '#940094', Xe: '#429eb0', Ba: '#00c900', Sr: '#00ff00',
}
export const cpk = (s: string) => CPK[s] ?? CATEGORIES[BY_SYMBOL[s]?.category]?.color ?? '#ff1493'
export const vdw = (s: string) => (VDW_PM[s] ?? 180) / 100
export const covalent = (s: string) => (COVALENT_PM[s] ?? 120) / 100
export const en = (s: string) => BY_SYMBOL[s]?.electronegativity ?? null

/** Molar mass of a formula such as "Ca(OH)2", "CuSO4" or "C6H12O6" (g/mol). */
export function parseFormula(f: string): Record<string, number> {
  const s = f.replace(/\^.*$/, '').replace(/·/g, '.')
  const parts = s.split('.')
  const out: Record<string, number> = {}
  for (const part of parts) {
    const m = part.match(/^(\d+)(.*)$/)
    const mult = m ? Number(m[1]) : 1
    const body = m ? m[2] : part
    const stack: Record<string, number>[] = [{}]
    const re = /([A-Z][a-z]?|\(|\)|\[|\])(\d*)/g
    let t: RegExpExecArray | null
    while ((t = re.exec(body))) {
      const [, tok, n] = t
      const k = n ? Number(n) : 1
      if (tok === '(' || tok === '[') stack.push({})
      else if (tok === ')' || tok === ']') {
        const top = stack.pop()!
        for (const [el, c] of Object.entries(top)) stack[stack.length - 1][el] = (stack[stack.length - 1][el] ?? 0) + c * k
      } else stack[stack.length - 1][tok] = (stack[stack.length - 1][tok] ?? 0) + k
    }
    for (const [el, c] of Object.entries(stack[0])) out[el] = (out[el] ?? 0) + c * mult
  }
  return out
}
export function molarMass(f: string): number {
  return Object.entries(parseFormula(f)).reduce((sum, [el, n]) => {
    const e = BY_SYMBOL[el]
    if (!e) throw new Error(`Unknown element ${el} in ${f}`)
    return sum + e.atomicMass * n
  }, 0)
}
