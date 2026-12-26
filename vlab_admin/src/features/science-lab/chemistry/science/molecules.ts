/**
 * Molecule library. Single-centre molecules carry VSEPR data and their measured gas-phase
 * geometry; multi-centre molecules are built from internal coordinates (Z-matrix).
 * Sources: CRC Handbook "Structure of Free Molecules in the Gas Phase", NIST CCCBDB.
 * Lengths in Å, angles in degrees, dipole moments in debye.
 */
import { covalent, en, molarMass } from './elements.ts'
import { angleBetween, idealDomains, ligandLonePairs, relax, type Domain, type Ligand, type Vec } from './vsepr.ts'

export type RealGeometry =
  | { kind: 'ideal' }
  | { kind: 'bent'; angle: number }
  | { kind: 'pyramidal'; angle: number }
  | { kind: 'planarAX2Y'; angle: number } // CH2O: unique ligand first, then the pair (pair angle given)
  | { kind: 'seesaw'; axial: number; equatorial: number }
  | { kind: 'tshape'; axialEq: number }
  | { kind: 'sqpyramid'; apicalBasal: number }

export type VseprEntry = {
  id: string; formula: string; name: string; central: string; ligands: Ligand[]; lone: number; charge: number
  lengths: number[]; geometry: RealGeometry; dipole: number | null; note?: string; resonance?: boolean
}

const L = (el: string, order = 1): Ligand => ({ el, order })
const rep = (n: number, l: Ligand) => Array.from({ length: n }, () => ({ ...l }))

export const VSEPR_LIBRARY: VseprEntry[] = [
  { id: 'BeCl2', formula: 'BeCl2', name: 'Beryllium chloride (gas)', central: 'Be', ligands: rep(2, L('Cl')), lone: 0, charge: 0, lengths: [1.79, 1.79], geometry: { kind: 'ideal' }, dipole: 0, note: 'Be has only four valence electrons around it: an incomplete octet.' },
  { id: 'CO2', formula: 'CO2', name: 'Carbon dioxide', central: 'C', ligands: rep(2, L('O', 2)), lone: 0, charge: 0, lengths: [1.162, 1.162], geometry: { kind: 'ideal' }, dipole: 0 },
  { id: 'HCN', formula: 'HCN', name: 'Hydrogen cyanide', central: 'C', ligands: [L('H'), L('N', 3)], lone: 0, charge: 0, lengths: [1.064, 1.156], geometry: { kind: 'ideal' }, dipole: 2.98 },
  { id: 'BF3', formula: 'BF3', name: 'Boron trifluoride', central: 'B', ligands: rep(3, L('F')), lone: 0, charge: 0, lengths: [1.307, 1.307, 1.307], geometry: { kind: 'ideal' }, dipole: 0, note: 'Boron has an incomplete octet (six electrons).' },
  { id: 'SO3', formula: 'SO3', name: 'Sulfur trioxide', central: 'S', ligands: rep(3, L('O', 2)), lone: 0, charge: 0, lengths: [1.4198, 1.4198, 1.4198], geometry: { kind: 'ideal' }, dipole: 0, note: 'Drawn with the expanded-octet structure that gives zero formal charges.' },
  { id: 'NO3-', formula: 'NO3^-', name: 'Nitrate ion', central: 'N', ligands: [L('O', 2), L('O'), L('O')], lone: 0, charge: -1, lengths: [1.25, 1.25, 1.25], geometry: { kind: 'ideal' }, dipole: 0, resonance: true, note: 'One of three equivalent resonance structures; all N–O bonds are identical (bond order 4/3).' },
  { id: 'CO3-2', formula: 'CO3^2-', name: 'Carbonate ion', central: 'C', ligands: [L('O', 2), L('O'), L('O')], lone: 0, charge: -2, lengths: [1.29, 1.29, 1.29], geometry: { kind: 'ideal' }, dipole: 0, resonance: true, note: 'Three equivalent resonance structures (bond order 4/3).' },
  { id: 'CH2O', formula: 'CH2O', name: 'Formaldehyde', central: 'C', ligands: [L('O', 2), L('H'), L('H')], lone: 0, charge: 0, lengths: [1.205, 1.111, 1.111], geometry: { kind: 'planarAX2Y', angle: 116.5 }, dipole: 2.33 },
  { id: 'SO2', formula: 'SO2', name: 'Sulfur dioxide', central: 'S', ligands: rep(2, L('O', 2)), lone: 1, charge: 0, lengths: [1.4308, 1.4308], geometry: { kind: 'bent', angle: 119.33 }, dipole: 1.63 },
  { id: 'O3', formula: 'O3', name: 'Ozone', central: 'O', ligands: [L('O', 2), L('O')], lone: 1, charge: 0, lengths: [1.278, 1.278], geometry: { kind: 'bent', angle: 116.8 }, dipole: 0.53, resonance: true, note: 'Two resonance structures; both O–O bonds are identical (bond order 1.5).' },
  { id: 'CH4', formula: 'CH4', name: 'Methane', central: 'C', ligands: rep(4, L('H')), lone: 0, charge: 0, lengths: [1.087, 1.087, 1.087, 1.087], geometry: { kind: 'ideal' }, dipole: 0 },
  { id: 'CCl4', formula: 'CCl4', name: 'Carbon tetrachloride', central: 'C', ligands: rep(4, L('Cl')), lone: 0, charge: 0, lengths: [1.766, 1.766, 1.766, 1.766], geometry: { kind: 'ideal' }, dipole: 0 },
  { id: 'NH4+', formula: 'NH4^+', name: 'Ammonium ion', central: 'N', ligands: rep(4, L('H')), lone: 0, charge: 1, lengths: [1.03, 1.03, 1.03, 1.03], geometry: { kind: 'ideal' }, dipole: 0 },
  { id: 'SO4-2', formula: 'SO4^2-', name: 'Sulfate ion', central: 'S', ligands: [L('O', 2), L('O', 2), L('O'), L('O')], lone: 0, charge: -2, lengths: [1.49, 1.49, 1.49, 1.49], geometry: { kind: 'ideal' }, dipole: 0, resonance: true, note: 'Expanded-octet resonance structure; all four S–O bonds are equivalent.' },
  { id: 'NH3', formula: 'NH3', name: 'Ammonia', central: 'N', ligands: rep(3, L('H')), lone: 1, charge: 0, lengths: [1.012, 1.012, 1.012], geometry: { kind: 'pyramidal', angle: 106.67 }, dipole: 1.47 },
  { id: 'NF3', formula: 'NF3', name: 'Nitrogen trifluoride', central: 'N', ligands: rep(3, L('F')), lone: 1, charge: 0, lengths: [1.365, 1.365, 1.365], geometry: { kind: 'pyramidal', angle: 102.4 }, dipole: 0.234, note: 'Bond dipoles point away from the lone pair and nearly cancel it: compare with NH₃.' },
  { id: 'PH3', formula: 'PH3', name: 'Phosphine', central: 'P', ligands: rep(3, L('H')), lone: 1, charge: 0, lengths: [1.42, 1.42, 1.42], geometry: { kind: 'pyramidal', angle: 93.5 }, dipole: 0.574 },
  { id: 'H2O', formula: 'H2O', name: 'Water', central: 'O', ligands: rep(2, L('H')), lone: 2, charge: 0, lengths: [0.9572, 0.9572], geometry: { kind: 'bent', angle: 104.52 }, dipole: 1.855 },
  { id: 'H2S', formula: 'H2S', name: 'Hydrogen sulfide', central: 'S', ligands: rep(2, L('H')), lone: 2, charge: 0, lengths: [1.336, 1.336], geometry: { kind: 'bent', angle: 92.1 }, dipole: 0.97 },
  { id: 'PCl5', formula: 'PCl5', name: 'Phosphorus pentachloride', central: 'P', ligands: rep(5, L('Cl')), lone: 0, charge: 0, lengths: [2.124, 2.124, 2.02, 2.02, 2.02], geometry: { kind: 'ideal' }, dipole: 0, note: 'Axial bonds (2.12 Å) are longer than equatorial bonds (2.02 Å).' },
  { id: 'SF4', formula: 'SF4', name: 'Sulfur tetrafluoride', central: 'S', ligands: rep(4, L('F')), lone: 1, charge: 0, lengths: [1.646, 1.646, 1.545, 1.545], geometry: { kind: 'seesaw', axial: 173.1, equatorial: 101.6 }, dipole: 0.632 },
  { id: 'ClF3', formula: 'ClF3', name: 'Chlorine trifluoride', central: 'Cl', ligands: rep(3, L('F')), lone: 2, charge: 0, lengths: [1.698, 1.698, 1.598], geometry: { kind: 'tshape', axialEq: 87.5 }, dipole: 0.6 },
  { id: 'XeF2', formula: 'XeF2', name: 'Xenon difluoride', central: 'Xe', ligands: rep(2, L('F')), lone: 3, charge: 0, lengths: [1.977, 1.977], geometry: { kind: 'ideal' }, dipole: 0 },
  { id: 'I3-', formula: 'I3^-', name: 'Triiodide ion', central: 'I', ligands: rep(2, L('I')), lone: 3, charge: -1, lengths: [2.92, 2.92], geometry: { kind: 'ideal' }, dipole: 0 },
  { id: 'SF6', formula: 'SF6', name: 'Sulfur hexafluoride', central: 'S', ligands: rep(6, L('F')), lone: 0, charge: 0, lengths: Array(6).fill(1.561), geometry: { kind: 'ideal' }, dipole: 0 },
  { id: 'BrF5', formula: 'BrF5', name: 'Bromine pentafluoride', central: 'Br', ligands: rep(5, L('F')), lone: 1, charge: 0, lengths: [1.689, 1.774, 1.774, 1.774, 1.774], geometry: { kind: 'sqpyramid', apicalBasal: 84.8 }, dipole: 1.51 },
  { id: 'XeF4', formula: 'XeF4', name: 'Xenon tetrafluoride', central: 'Xe', ligands: rep(4, L('F')), lone: 2, charge: 0, lengths: Array(4).fill(1.953), geometry: { kind: 'ideal' }, dipole: 0 },
]

const r = (d: number) => (d * Math.PI) / 180

/** Measured bond and lone-pair directions for a library molecule (same ligand order as the entry). */
export function realDirections(m: VseprEntry): { bonds: Vec[]; lones: Vec[] } {
  const g = m.geometry
  const half = (a: number) => r(a / 2)
  switch (g.kind) {
    case 'bent': {
      const b: Vec[] = [[Math.sin(half(g.angle)), -Math.cos(half(g.angle)), 0], [-Math.sin(half(g.angle)), -Math.cos(half(g.angle)), 0]]
      const lones: Vec[] = m.lone === 1 ? [[0, 1, 0]] : [[0, Math.cos(r(57.5)), Math.sin(r(57.5))], [0, Math.cos(r(57.5)), -Math.sin(r(57.5))]]
      return { bonds: b, lones }
    }
    case 'pyramidal': {
      const s = (2 / Math.sqrt(3)) * Math.sin(half(g.angle)), h = Math.sqrt(1 - s * s)
      return { bonds: [90, 210, 330].map((a) => [s * Math.cos(r(a)), -h, s * Math.sin(r(a))] as Vec), lones: [[0, 1, 0]] }
    }
    case 'planarAX2Y': {
      const a = half(g.angle)
      return { bonds: [[0, 1, 0], [Math.sin(a), -Math.cos(a), 0], [-Math.sin(a), -Math.cos(a), 0]], lones: [] }
    }
    case 'seesaw': {
      // Lone pair equatorial along +x; axial bonds bend away from it.
      const d = r((180 - g.axial) / 2), e = half(g.equatorial)
      return { bonds: [[-Math.sin(d), Math.cos(d), 0], [-Math.sin(d), -Math.cos(d), 0], [-Math.cos(e), 0, Math.sin(e)], [-Math.cos(e), 0, -Math.sin(e)]], lones: [[1, 0, 0]] }
    }
    case 'tshape': {
      const c = Math.cos(r(g.axialEq)), s = Math.sin(r(g.axialEq))
      return { bonds: [[-c, s, 0], [-c, -s, 0], [-1, 0, 0]], lones: [[0.5, 0, Math.sqrt(3) / 2], [0.5, 0, -Math.sqrt(3) / 2]] }
    }
    case 'sqpyramid': {
      const t = r(g.apicalBasal)
      return { bonds: [[0, 1, 0], ...[0, 90, 180, 270].map((p) => [Math.sin(t) * Math.cos(r(p)), Math.cos(t), Math.sin(t) * Math.sin(r(p))] as Vec)], lones: [[0, -1, 0]] }
    }
    default: {
      const d = idealDomains(m.ligands, m.lone)
      return { bonds: d.filter((x) => x.kind === 'bond').map((x) => x.dir), lones: d.filter((x) => x.kind === 'lone').map((x) => x.dir) }
    }
  }
}

/** Domains for the repulsion model (relaxed from ideal sites). */
export function modelDomains(ligands: Ligand[], lone: number): Domain[] {
  return relax(idealDomains(ligands, lone))
}

/**
 * Domains used to judge polarity. Resonance species have equivalent bonds, so their polarity is
 * judged on the symmetric ideal geometry rather than on one resonance structure.
 */
export function polarityDomains(m: { ligands: Ligand[]; lone: number; resonance?: boolean }): Domain[] {
  return m.resonance ? idealDomains(m.ligands, m.lone) : modelDomains(m.ligands, m.lone)
}

/** Model bond length from covalent radii, shortened for multiple bonds (≈ −0.10 Å double, −0.18 Å triple). */
export const modelLength = (a: string, b: string, order: number) => covalent(a) + covalent(b) - (order === 2 ? 0.1 : order === 3 ? 0.18 : 0)

// ——— Multi-centre molecules ———

export type Atom3 = { el: string; pos: Vec }
export type Structure = { atoms: Atom3[]; bonds: { a: number; b: number; order: number }[]; lonePairs?: { atom: number; dir: Vec }[] }
export type RealMolecule = { id: string; formula: string; name: string; dipole: number | null; note?: string; build: () => Structure }

type ZRow = [string] | [string, number, number] | [string, number, number, number, number] | [string, number, number, number, number, number, number]
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const mul = (a: Vec, s: number): Vec => [a[0] * s, a[1] * s, a[2] * s]
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = (a: Vec): Vec => { const l = Math.hypot(...a); return l < 1e-9 ? [0, 0, 0] : mul(a, 1 / l) }

/** Z-matrix → Cartesian (natural extension reference frame). Indices are 1-based as in a Z-matrix. */
export function zmatrix(rows: ZRow[]): Atom3[] {
  const pos: Vec[] = []
  rows.forEach((row, i) => {
    if (i === 0) { pos.push([0, 0, 0]); return }
    const [, ia, rr] = row as [string, number, number]
    const A = pos[ia - 1]
    if (i === 1) { pos.push([rr, 0, 0]); return }
    const [, , , ib, theta] = row as [string, number, number, number, number]
    const B = pos[ib - 1]
    const phi = (row as number[])[6] ?? 0
    const C: Vec = (row as number[])[5] != null ? pos[(row as number[])[5] - 1] : add(B, [0, 1, 0.3])
    const bc = unit(sub(A, B))
    let n = unit(cross(sub(B, C), bc))
    if (Math.hypot(...n) < 1e-6) n = unit(cross(bc, Math.abs(bc[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]))
    const m = cross(n, bc)
    const t = r(theta), p = r(phi)
    const d: Vec = [-rr * Math.cos(t), rr * Math.sin(t) * Math.cos(p), rr * Math.sin(t) * Math.sin(p)]
    pos.push(add(A, add(mul(bc, d[0]), add(mul(m, d[1]), mul(n, d[2])))))
  })
  return rows.map((row, i) => ({ el: row[0], pos: pos[i] }))
}

/** Centres a structure on its centroid. */
export function centre(s: Structure): Structure {
  const c = s.atoms.reduce<Vec>((acc, a) => add(acc, a.pos), [0, 0, 0]).map((v) => v / s.atoms.length) as Vec
  return { ...s, atoms: s.atoms.map((a) => ({ ...a, pos: sub(a.pos, c) })) }
}

const bonds = (list: [number, number, number?][]) => list.map(([a, b, o]) => ({ a: a - 1, b: b - 1, order: o ?? 1 }))

export const REAL_MOLECULES: RealMolecule[] = [
  { id: 'H2', formula: 'H2', name: 'Hydrogen', dipole: 0, build: () => ({ atoms: zmatrix([['H'], ['H', 1, 0.741]]), bonds: bonds([[1, 2]]) }) },
  { id: 'N2', formula: 'N2', name: 'Nitrogen', dipole: 0, build: () => ({ atoms: zmatrix([['N'], ['N', 1, 1.098]]), bonds: bonds([[1, 2, 3]]) }) },
  { id: 'O2', formula: 'O2', name: 'Oxygen', dipole: 0, note: 'The Lewis structure shows O=O, but O₂ is paramagnetic with two unpaired electrons; molecular-orbital theory explains this.', build: () => ({ atoms: zmatrix([['O'], ['O', 1, 1.208]]), bonds: bonds([[1, 2, 2]]) }) },
  { id: 'Cl2', formula: 'Cl2', name: 'Chlorine', dipole: 0, build: () => ({ atoms: zmatrix([['Cl'], ['Cl', 1, 1.988]]), bonds: bonds([[1, 2]]) }) },
  { id: 'HCl', formula: 'HCl', name: 'Hydrogen chloride', dipole: 1.109, build: () => ({ atoms: zmatrix([['H'], ['Cl', 1, 1.275]]), bonds: bonds([[1, 2]]) }) },
  { id: 'HF', formula: 'HF', name: 'Hydrogen fluoride', dipole: 1.826, build: () => ({ atoms: zmatrix([['H'], ['F', 1, 0.917]]), bonds: bonds([[1, 2]]) }) },
  { id: 'H2O2', formula: 'H2O2', name: 'Hydrogen peroxide', dipole: 1.57, build: () => ({ atoms: zmatrix([['O'], ['O', 1, 1.475], ['H', 1, 0.95, 2, 94.8], ['H', 2, 0.95, 1, 94.8, 3, 111.5]]), bonds: bonds([[1, 2], [1, 3], [2, 4]]) }) },
  { id: 'C2H6', formula: 'C2H6', name: 'Ethane (staggered)', dipole: 0, build: () => ({ atoms: zmatrix([['C'], ['C', 1, 1.535], ['H', 1, 1.094, 2, 111.2], ['H', 1, 1.094, 2, 111.2, 3, 120], ['H', 1, 1.094, 2, 111.2, 3, -120], ['H', 2, 1.094, 1, 111.2, 3, 180], ['H', 2, 1.094, 1, 111.2, 3, 60], ['H', 2, 1.094, 1, 111.2, 3, -60]]), bonds: bonds([[1, 2], [1, 3], [1, 4], [1, 5], [2, 6], [2, 7], [2, 8]]) }) },
  { id: 'C2H4', formula: 'C2H4', name: 'Ethene', dipole: 0, build: () => ({ atoms: zmatrix([['C'], ['C', 1, 1.339], ['H', 1, 1.087, 2, 121.3], ['H', 1, 1.087, 2, 121.3, 3, 180], ['H', 2, 1.087, 1, 121.3, 3, 0], ['H', 2, 1.087, 1, 121.3, 3, 180]]), bonds: bonds([[1, 2, 2], [1, 3], [1, 4], [2, 5], [2, 6]]) }) },
  { id: 'C2H2', formula: 'C2H2', name: 'Ethyne (acetylene)', dipole: 0, build: () => ({ atoms: zmatrix([['C'], ['C', 1, 1.203], ['H', 1, 1.063, 2, 180], ['H', 2, 1.063, 1, 180, 3, 0]]), bonds: bonds([[1, 2, 3], [1, 3], [2, 4]]) }) },
  { id: 'CH3OH', formula: 'CH3OH', name: 'Methanol', dipole: 1.7, build: () => ({ atoms: zmatrix([['C'], ['O', 1, 1.427], ['H', 2, 0.956, 1, 108.5], ['H', 1, 1.094, 2, 109.5, 3, 180], ['H', 1, 1.094, 2, 109.5, 3, 60], ['H', 1, 1.094, 2, 109.5, 3, -60]]), bonds: bonds([[1, 2], [2, 3], [1, 4], [1, 5], [1, 6]]) }) },
  { id: 'C2H5OH', formula: 'C2H5OH', name: 'Ethanol', dipole: 1.69, note: 'Representative anti conformer; C–H torsions idealised.', build: () => ({ atoms: zmatrix([['C'], ['C', 1, 1.512], ['O', 2, 1.431, 1, 107.8], ['H', 3, 0.971, 2, 108.5, 1, 180], ['H', 2, 1.098, 3, 110, 1, 120], ['H', 2, 1.098, 3, 110, 1, -120], ['H', 1, 1.091, 2, 110.5, 3, 180], ['H', 1, 1.091, 2, 110.5, 3, 60], ['H', 1, 1.091, 2, 110.5, 3, -60]]), bonds: bonds([[1, 2], [2, 3], [3, 4], [2, 5], [2, 6], [1, 7], [1, 8], [1, 9]]) }) },
  { id: 'CH3COOH', formula: 'CH3COOH', name: 'Acetic acid', dipole: 1.74, note: 'Syn conformer (O–H on the C=O side), the stable gas-phase form.', build: () => ({ atoms: zmatrix([['C'], ['C', 1, 1.517], ['O', 2, 1.214, 1, 126.6], ['O', 2, 1.364, 1, 110.6, 3, 180], ['H', 4, 0.97, 2, 106.3, 1, 180], ['H', 1, 1.09, 2, 109.5, 3, 0], ['H', 1, 1.09, 2, 109.5, 3, 120], ['H', 1, 1.09, 2, 109.5, 3, -120]]), bonds: bonds([[1, 2], [2, 3, 2], [2, 4], [4, 5], [1, 6], [1, 7], [1, 8]]) }) },
  {
    id: 'C6H6', formula: 'C6H6', name: 'Benzene', dipole: 0, note: 'All six C–C bonds are 1.397 Å (bond order 1.5); alternating single/double bonds is one Kekulé resonance form.',
    build: () => {
      const atoms: Atom3[] = []
      for (let i = 0; i < 6; i++) atoms.push({ el: 'C', pos: [1.397 * Math.cos(r(60 * i)), 0, 1.397 * Math.sin(r(60 * i))] })
      for (let i = 0; i < 6; i++) atoms.push({ el: 'H', pos: [2.481 * Math.cos(r(60 * i)), 0, 2.481 * Math.sin(r(60 * i))] })
      return { atoms, bonds: [...Array.from({ length: 6 }, (_, i) => ({ a: i, b: (i + 1) % 6, order: 1.5 })), ...Array.from({ length: 6 }, (_, i) => ({ a: i, b: i + 6, order: 1 }))] }
    },
  },
]

/** Full 3D structure of a single-centre library molecule. */
export function vseprStructure(m: VseprEntry, mode: 'real' | 'model'): Structure {
  const atoms: Atom3[] = [{ el: m.central, pos: [0, 0, 0] }]
  const lonePairs: { atom: number; dir: Vec }[] = []
  if (mode === 'real') {
    const { bonds: dirs, lones } = realDirections(m)
    m.ligands.forEach((l, i) => atoms.push({ el: l.el, pos: mul(dirs[i], m.lengths[i]) }))
    lones.forEach((d) => lonePairs.push({ atom: 0, dir: d }))
  } else {
    const dom = modelDomains(m.ligands, m.lone)
    dom.forEach((d) => {
      if (d.kind === 'bond') atoms.push({ el: m.ligands[d.ligand!].el, pos: mul(d.dir, modelLength(m.central, m.ligands[d.ligand!].el, d.order!)) })
      else lonePairs.push({ atom: 0, dir: d.dir })
    })
  }
  return { atoms, bonds: m.ligands.map((l, i) => ({ a: 0, b: i + 1, order: l.order })), lonePairs }
}

/** All library molecules as real structures (single- and multi-centre). */
export function allRealMolecules(): { id: string; formula: string; name: string; dipole: number | null; note?: string; structure: () => Structure }[] {
  return [
    ...VSEPR_LIBRARY.map((m) => ({ id: m.id, formula: m.formula, name: m.name, dipole: m.dipole, note: m.note, structure: () => vseprStructure(m, 'real') })),
    ...REAL_MOLECULES.map((m) => ({ id: m.id, formula: m.formula, name: m.name, dipole: m.dipole, note: m.note, structure: () => centre(m.build()) })),
  ]
}

/** Lone pairs per atom for a neutral multi-centre structure: (valence − Σ bond orders) / 2. */
export function structureLonePairs(s: Structure, valenceOf: (el: string) => number, charge = 0): number[] {
  const orders = s.atoms.map(() => 0)
  s.bonds.forEach((b) => { orders[b.a] += b.order; orders[b.b] += b.order })
  return s.atoms.map((a, i) => (charge === 0 ? Math.max(0, Math.round((valenceOf(a.el) - Math.round(orders[i])) / 2)) : 0))
}

export const distance = (a: Vec, b: Vec) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
export const angleAt = (a: Vec, centreP: Vec, b: Vec) => angleBetween(sub(a, centreP), sub(b, centreP))

/** Qualitative partial charges from Pauling electronegativity differences along each bond. */
export function partialCharges(s: Structure): number[] {
  const q = s.atoms.map(() => 0)
  s.bonds.forEach(({ a, b, order }) => {
    const ca = en(s.atoms[a].el) ?? 2.2, cb = en(s.atoms[b].el) ?? 2.2
    const d = 0.25 * Math.min(order, 2) * (cb - ca)
    q[a] += d; q[b] -= d
  })
  return q
}

export const formulaMass = (f: string) => molarMass(f.replace(/\^.*$/, ''))
export { ligandLonePairs }
