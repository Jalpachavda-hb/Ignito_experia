/**
 * VSEPR: electron-domain geometry, molecular shape, domain directions, repulsion relaxation,
 * hybridisation, Lewis electron bookkeeping (lone pairs, formal charges) and polarity.
 */
import { BY_SYMBOL } from './elements.ts'

export type Vec = [number, number, number]
export type Ligand = { el: string; order: number }
export type Domain = { kind: 'bond' | 'lone'; ligand?: number; order?: number; dir: Vec }

const s3 = Math.sqrt(3), r89 = Math.sqrt(8 / 9)
const rad = (d: number) => (d * Math.PI) / 180
export const deg = (r: number) => (r * 180) / Math.PI

export const ELECTRON_GEOMETRY: Record<number, string> = { 2: 'Linear', 3: 'Trigonal planar', 4: 'Tetrahedral', 5: 'Trigonal bipyramidal', 6: 'Octahedral' }
export const HYBRIDIZATION: Record<number, string> = { 2: 'sp', 3: 'sp²', 4: 'sp³', 5: 'sp³d', 6: 'sp³d²' }
const SHAPES: Record<string, { name: string; angles: string }> = {
  '2,0': { name: 'Linear', angles: '180°' },
  '3,0': { name: 'Trigonal planar', angles: '120°' }, '3,1': { name: 'Bent', angles: '< 120°' },
  '4,0': { name: 'Tetrahedral', angles: '109.5°' }, '4,1': { name: 'Trigonal pyramidal', angles: '< 109.5°' }, '4,2': { name: 'Bent', angles: '< 109.5°' }, '4,3': { name: 'Linear', angles: '—' },
  '5,0': { name: 'Trigonal bipyramidal', angles: '90°, 120°, 180°' }, '5,1': { name: 'Seesaw', angles: '< 90°, < 120°, < 180°' }, '5,2': { name: 'T-shaped', angles: '< 90°, < 180°' }, '5,3': { name: 'Linear', angles: '180°' },
  '6,0': { name: 'Octahedral', angles: '90°, 180°' }, '6,1': { name: 'Square pyramidal', angles: '< 90°' }, '6,2': { name: 'Square planar', angles: '90°, 180°' }, '6,3': { name: 'T-shaped', angles: '< 90°, < 180°' }, '6,4': { name: 'Linear', angles: '180°' },
}
export const shapeOf = (bonded: number, lone: number) => SHAPES[`${bonded + lone},${lone}`] ?? { name: bonded + lone === 1 ? 'Diatomic' : 'Unsupported', angles: '—' }
export const axe = (bonded: number, lone: number) => `AX${bonded > 1 ? bonded : bonded === 1 ? '' : '₀'}${lone ? `E${lone > 1 ? lone : ''}` : ''}`.replace(/(\d)/g, (d) => '₀₁₂₃₄₅₆'[Number(d)])

/**
 * Ideal domain sites for steric number SN, listed with lone-pair-preferred sites first
 * (equatorial in a trigonal bipyramid, trans pairs in an octahedron).
 */
export function idealSites(sn: number): { lpOrder: number[]; dirs: Vec[] } {
  switch (sn) {
    case 1: return { lpOrder: [], dirs: [[0, -1, 0]] }
    case 2: return { lpOrder: [], dirs: [[1, 0, 0], [-1, 0, 0]] }
    case 3: return { lpOrder: [0], dirs: [[0, 1, 0], [s3 / 2, -0.5, 0], [-s3 / 2, -0.5, 0]] }
    case 4: return { lpOrder: [0, 1], dirs: [[0, 1, 0], [0, -1 / 3, r89], [r89 * Math.cos(rad(-30)), -1 / 3, r89 * Math.sin(rad(-30))], [r89 * Math.cos(rad(210)), -1 / 3, r89 * Math.sin(rad(210))]] }
    case 5: return { lpOrder: [2, 3, 4], dirs: [[0, 1, 0], [0, -1, 0], [1, 0, 0], [-0.5, 0, s3 / 2], [-0.5, 0, -s3 / 2]] }
    case 6: return { lpOrder: [2, 3, 0, 1], dirs: [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] }
    default: throw new Error(`Steric number ${sn} not supported`)
  }
}

/** Assigns lone pairs to their preferred sites and bonds to the rest. */
export function idealDomains(ligands: Ligand[], lone: number): Domain[] {
  const sn = ligands.length + lone
  if (sn === 0) return []
  const { lpOrder, dirs } = idealSites(sn)
  // For SN 4 with 3 lone pairs (e.g. HF) the order list is extended with the remaining sites.
  const order = [...lpOrder, ...dirs.map((_, i) => i).filter((i) => !lpOrder.includes(i))]
  const lpSites = order.slice(0, lone)
  const bondSites = dirs.map((_, i) => i).filter((i) => !lpSites.includes(i))
  // Put bonds in the classic order: for SN 5, axial first; for SN 4 lone-pair-free, top first.
  const out: Domain[] = []
  lpSites.forEach((i) => out.push({ kind: 'lone', dir: [...dirs[i]] as Vec }))
  bondSites.forEach((i, k) => out.push({ kind: 'bond', ligand: k, order: ligands[k]?.order ?? 1, dir: [...dirs[i]] as Vec }))
  return out
}

/** Relative repulsion weights: lone pairs > triple > double > single bonds (VSEPR ordering). */
export const domainWeight = (d: Domain) => (d.kind === 'lone' ? 1.3 : d.order === 3 ? 1.25 : d.order === 2 ? 1.15 : 1)

const norm = (v: Vec): Vec => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l] }
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const angleBetween = (a: Vec, b: Vec) => deg(Math.acos(Math.max(-1, Math.min(1, dot(norm(a), norm(b))))))

/**
 * One gradient step of the repulsion model E = Σ wᵢwⱼ / |rᵢ − rⱼ|ᵖ for unit vectors on a sphere.
 * `pinned` (index) is held where the user is dragging it. Returns the largest movement.
 */
export function relaxStep(domains: Domain[], step = 0.05, pinned = -1, p = 3): number {
  const forces: Vec[] = domains.map(() => [0, 0, 0])
  for (let i = 0; i < domains.length; i++) for (let j = i + 1; j < domains.length; j++) {
    const a = domains[i].dir, b = domains[j].dir
    const d: Vec = [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
    const r = Math.max(1e-3, Math.hypot(...d))
    const f = (p * domainWeight(domains[i]) * domainWeight(domains[j])) / r ** (p + 2)
    for (let k = 0; k < 3; k++) { forces[i][k] += f * d[k]; forces[j][k] -= f * d[k] }
  }
  let moved = 0
  domains.forEach((dm, i) => {
    if (i === pinned) return
    const F = forces[i], rr = dm.dir
    const radial = dot(F, rr)
    const t: Vec = [F[0] - radial * rr[0], F[1] - radial * rr[1], F[2] - radial * rr[2]]
    const mag = Math.hypot(...t)
    const s = Math.min(step, step * mag)
    const nd = norm([rr[0] + (t[0] / (mag || 1)) * s, rr[1] + (t[1] / (mag || 1)) * s, rr[2] + (t[2] / (mag || 1)) * s])
    moved = Math.max(moved, Math.hypot(nd[0] - rr[0], nd[1] - rr[1], nd[2] - rr[2]))
    dm.dir = nd
  })
  return moved
}

export function relax(domains: Domain[], iterations = 3000): Domain[] {
  for (let i = 0; i < iterations; i++) if (relaxStep(domains, 0.02) < 1e-7) break
  return domains
}

/** Bond angles between bonded domains (unique pairs), sorted ascending. */
export function bondAngles(domains: Domain[]): { a: number; b: number; angle: number }[] {
  const bonds = domains.map((d, i) => ({ d, i })).filter((x) => x.d.kind === 'bond')
  const out: { a: number; b: number; angle: number }[] = []
  for (let i = 0; i < bonds.length; i++) for (let j = i + 1; j < bonds.length; j++) out.push({ a: bonds[i].i, b: bonds[j].i, angle: angleBetween(bonds[i].d.dir, bonds[j].d.dir) })
  return out.sort((x, y) => x.angle - y.angle)
}

export const valence = (el: string): number => {
  const e = BY_SYMBOL[el]
  if (!e) return 0
  const g = e.group ?? 0
  return g <= 2 ? g : g >= 13 ? g - 10 : g
}

/** Lone pairs on a terminal ligand completing its octet (duet for H). */
export const ligandLonePairs = (l: Ligand) => (l.el === 'H' ? 0 : Math.max(0, (8 - 2 * l.order) / 2))

export type LewisInfo = { totalValence: number; drawnElectrons: number; centralFC: number; ligandFC: number[]; ligandLP: number[]; consistent: boolean }
export function lewis(central: string, ligands: Ligand[], lone: number, charge: number): LewisInfo {
  const totalValence = valence(central) + ligands.reduce((a, l) => a + valence(l.el), 0) - charge
  const ligandLP = ligands.map(ligandLonePairs)
  const bondE = ligands.reduce((a, l) => a + 2 * l.order, 0)
  const drawnElectrons = bondE + 2 * lone + 2 * ligandLP.reduce((a, b) => a + b, 0)
  const centralFC = valence(central) - 2 * lone - ligands.reduce((a, l) => a + l.order, 0)
  const ligandFC = ligands.map((l, i) => valence(l.el) - 2 * ligandLP[i] - l.order)
  return { totalValence, drawnElectrons, centralFC, ligandFC, ligandLP, consistent: totalValence === drawnElectrons }
}

/**
 * Qualitative dipole: bond dipoles point towards the more electronegative atom (scaled by Δχ);
 * lone pairs add a component along their direction. Units are arbitrary (Δχ units).
 */
export function dipoleVector(central: string, ligands: Ligand[], domains: Domain[]): Vec {
  const chiC = BY_SYMBOL[central]?.electronegativity ?? 2
  const out: Vec = [0, 0, 0]
  for (const d of domains) {
    const w = d.kind === 'lone' ? 0.45 : (BY_SYMBOL[ligands[d.ligand!].el]?.electronegativity ?? chiC) - chiC
    for (let k = 0; k < 3; k++) out[k] += w * d.dir[k]
  }
  return out
}
export const isPolar = (v: Vec) => Math.hypot(...v) > 0.05
