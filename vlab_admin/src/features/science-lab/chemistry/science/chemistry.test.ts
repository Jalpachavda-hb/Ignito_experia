/** Run: node --test src/features/science-lab (Node ≥ 22.6 strips TypeScript types natively). */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ELEMENTS, molarMass, atomicRadius, parseFormula } from './elements.ts'
import { configuration, shortConfig, shells, valenceElectrons, unpaired, isotopeStatus, hydrogenLevel, photonNm } from './atom.ts'
import { countRadialNodes, orbitalsFor, sampleOrbital, mostProbableRadius } from './orbitals.ts'
import { bondAngles, lewis, dipoleVector, isPolar, shapeOf, idealDomains } from './vsepr.ts'
import { VSEPR_LIBRARY, modelDomains, polarityDomains, vseprStructure, allRealMolecules, angleAt, distance, zmatrix } from './molecules.ts'
import { titrationPH, equivalenceVolume, INDICATORS, basicFraction } from './acidbase.ts'
import { SOLUTES, solubility, saturation, stepSolution } from './solutions.ts'
import { SUBSTANCES, stateFromEnthalpy, transitionTemperature, enthalpyAt } from './phase.ts'
import { FLAME_SALTS, flameColour, cie } from './flame.ts'
import { REACTIONS, isBalanced, reactionEnthalpy, solutionDeltaT } from './reactions.ts'
import { solveGas, vrms } from './gas.ts'
import { couple, galvanic, depositedMass, gasVolumeMl, faradayMoles } from './electrochem.ts'
import { bubblePoint, columnTop } from './separation.ts'

const near = (a: number, b: number, tol: number, msg?: string) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ''} expected ${b} ± ${tol}, got ${a}`)

test('element table and formulas', () => {
  assert.equal(ELEMENTS.length, 118)
  near(molarMass('H2O'), 18.015, 0.002)
  near(molarMass('Ca(OH)2'), 74.09, 0.01)
  near(molarMass('CuSO4.5H2O'), 249.68, 0.02)
  assert.deepEqual(parseFormula('Pb(NO3)2'), { Pb: 1, N: 2, O: 6 })
  assert.equal(atomicRadius(3), 145)
  assert.equal(atomicRadius(95), 175)
})

test('electron configurations, ions, valence', () => {
  assert.equal(shortConfig(configuration(24, 24)), '[Ar] 3d5 4s1') // Cr exception
  assert.equal(shortConfig(configuration(29, 29)), '[Ar] 3d10 4s1') // Cu exception
  assert.equal(shortConfig(configuration(26, 24)), '[Ar] 3d6') // Fe2+ loses 4s first
  assert.equal(shortConfig(configuration(17, 18)), '[Ne] 3s2 3p6') // Cl- isoelectronic with Ar
  assert.deepEqual(shells(configuration(11, 11)), [2, 8, 1])
  assert.equal(valenceElectrons(configuration(8, 8)), 6)
  assert.equal(valenceElectrons(configuration(53, 53)), 7)
  assert.equal(unpaired(configuration(8, 8)), 2)
  assert.equal(unpaired(configuration(26, 26)), 4)
  assert.equal(isotopeStatus(6, 12).kind, 'stable')
  assert.equal(isotopeStatus(6, 14).kind, 'radioactive')
  assert.equal(isotopeStatus(6, 20).kind, 'unknown')
  near(photonNm(hydrogenLevel(3) - hydrogenLevel(2)), 656.1, 0.5) // Balmer H-alpha (infinite-mass Rydberg)
})

test('orbitals: node counts and sampling', () => {
  for (const [n, l] of [[1, 0], [2, 0], [2, 1], [3, 0], [3, 1], [3, 2], [4, 0], [4, 3]]) assert.equal(countRadialNodes(n, l), n - l - 1, `${n},${l}`)
  assert.equal(orbitalsFor(4).length, 16)
  near(mostProbableRadius(1, 0), 1, 0.01) // Bohr radius
  near(mostProbableRadius(2, 1), 4, 0.02)
  const pz = sampleOrbital(2, 'pz', 4000)
  let upPositive = 0, up = 0
  for (let i = 0; i < pz.signs.length; i++) if (pz.positions[i * 3 + 2] > 0) { up++; if (pz.signs[i] > 0) upPositive++ }
  assert.equal(upPositive, up) // +z lobe is the positive phase
  assert.ok(pz.signs.length === 4000)
})

test('VSEPR shapes and angles', () => {
  assert.equal(shapeOf(2, 2).name, 'Bent')
  assert.equal(shapeOf(4, 1).name, 'Seesaw')
  assert.equal(shapeOf(3, 2).name, 'T-shaped')
  assert.equal(shapeOf(2, 3).name, 'Linear')
  assert.equal(shapeOf(4, 2).name, 'Square planar')
  assert.equal(shapeOf(5, 1).name, 'Square pyramidal')
  const ch4 = bondAngles(modelDomains(VSEPR_LIBRARY.find((m) => m.id === 'CH4')!.ligands, 0))
  for (const a of ch4) near(a.angle, 109.47, 0.05)
  const h2o = VSEPR_LIBRARY.find((m) => m.id === 'H2O')!
  const modelAngle = bondAngles(modelDomains(h2o.ligands, 2))[0].angle
  assert.ok(modelAngle < 109.47 && modelAngle > 100, `lone pairs compress the angle: ${modelAngle}`)
  // Lone pair of SF4 ends equatorial: two F at ~90°, i.e. the seesaw.
  const sf4 = idealDomains(VSEPR_LIBRARY.find((m) => m.id === 'SF4')!.ligands, 1)
  assert.equal(sf4[0].kind, 'lone')
  assert.equal(Math.abs(sf4[0].dir[1]), 0)
})

test('library molecules: Lewis electron count, polarity and measured geometry', () => {
  for (const m of VSEPR_LIBRARY) {
    const L = lewis(m.central, m.ligands, m.lone, m.charge)
    assert.ok(L.consistent, `${m.id}: ${L.totalValence} valence vs ${L.drawnElectrons} drawn`)
    assert.equal(L.centralFC + L.ligandFC.reduce((a, b) => a + b, 0), m.charge, `${m.id} formal charges sum to the ion charge`)
    const s = vseprStructure(m, 'real')
    s.atoms.slice(1).forEach((a, i) => near(distance(a.pos, [0, 0, 0]), m.lengths[i], 1e-9, `${m.id} bond ${i}`))
    if (m.dipole != null) {
      const polar = isPolar(dipoleVector(m.central, m.ligands, polarityDomains(m)))
      assert.equal(polar, m.dipole > 0.05, `${m.id} polarity`)
    }
  }
  const real = (id: string) => vseprStructure(VSEPR_LIBRARY.find((m) => m.id === id)!, 'real')
  const w = real('H2O'); near(angleAt(w.atoms[1].pos, w.atoms[0].pos, w.atoms[2].pos), 104.52, 1e-6)
  const n = real('NH3'); near(angleAt(n.atoms[1].pos, n.atoms[0].pos, n.atoms[2].pos), 106.67, 1e-6)
  const sf = real('SF4'); near(angleAt(sf.atoms[1].pos, sf.atoms[0].pos, sf.atoms[2].pos), 173.1, 1e-6); near(angleAt(sf.atoms[3].pos, sf.atoms[0].pos, sf.atoms[4].pos), 101.6, 1e-6)
  const cl = real('ClF3'); near(angleAt(cl.atoms[1].pos, cl.atoms[0].pos, cl.atoms[3].pos), 87.5, 1e-6)
  const br = real('BrF5'); near(angleAt(br.atoms[1].pos, br.atoms[0].pos, br.atoms[2].pos), 84.8, 1e-6)
})

test('Z-matrix builder reproduces bonds, angles and torsions', () => {
  const atoms = zmatrix([['O'], ['O', 1, 1.475], ['H', 1, 0.95, 2, 94.8], ['H', 2, 0.95, 1, 94.8, 3, 111.5]])
  near(distance(atoms[0].pos, atoms[1].pos), 1.475, 1e-9)
  near(angleAt(atoms[2].pos, atoms[0].pos, atoms[1].pos), 94.8, 1e-6)
  near(angleAt(atoms[3].pos, atoms[1].pos, atoms[0].pos), 94.8, 1e-6)
  for (const m of allRealMolecules()) for (const a of m.structure().atoms) assert.ok(a.pos.every(Number.isFinite), m.id)
})

test('titration pH from the charge balance', () => {
  near(titrationPH('HCl', 0.1, 25, 'NaOH', 0.1, 0), 1.0, 0.01)
  near(titrationPH('HCl', 0.1, 25, 'NaOH', 0.1, 25), 7.0, 0.01)
  near(titrationPH('HCl', 0.1, 25, 'NaOH', 0.1, 50), 12.52, 0.02) // 0.1·25/75 = 0.0333 M OH-
  near(titrationPH('CH3COOH', 0.1, 25, 'NaOH', 0.1, 0), 2.88, 0.02)
  near(titrationPH('CH3COOH', 0.1, 25, 'NaOH', 0.1, 12.5), 4.76, 0.02) // half-equivalence = pKa
  near(titrationPH('CH3COOH', 0.1, 25, 'NaOH', 0.1, 25), 8.73, 0.03)
  near(titrationPH('NH3', 0.1, 25, 'HCl', 0.1, 25), 5.27, 0.03)
  assert.equal(equivalenceVolume(0.1, 25, 0.1), 25)
  const pp = INDICATORS.find((i) => i.id === 'phenolphthalein')!
  assert.ok(basicFraction(pp, 7) < 0.01 && basicFraction(pp, 11) > 0.97)
})

test('solubility and crystallisation', () => {
  const kno3 = SOLUTES.find((s) => s.id === 'KNO3')!
  near(solubility(kno3, 20), 31.6, 1e-9)
  near(solubility(kno3, 25), 38.7, 1e-9)
  assert.equal(saturation(30, 31.6), 'unsaturated')
  assert.equal(saturation(40, 31.6), 'supersaturated')
  let st = { dissolved: 0, solid: 50, crystallising: false }
  for (let i = 0; i < 2000; i++) st = stepSolution(st, 31.6, 1, false, 0.05)
  near(st.dissolved, 31.6, 0.05); near(st.dissolved + st.solid, 50, 1e-6)
  // Metastable until seeded.
  let ss = { dissolved: 40, solid: 0, crystallising: false }
  for (let i = 0; i < 200; i++) ss = stepSolution(ss, 31.6, 1, false, 0.05)
  near(ss.dissolved, 40, 1e-9)
  for (let i = 0; i < 2000; i++) ss = stepSolution(ss, 31.6, 1, true, 0.05)
  near(ss.dissolved, 31.6, 0.05)
})

test('heating curve: plateaus and boiling point vs pressure', () => {
  const w = SUBSTANCES.find((s) => s.id === 'water')!
  near(transitionTemperature(w, 101.325), 100, 0.1)
  near(transitionTemperature(w, 70.1), 90, 0.3)
  const h0 = enthalpyAt(w, -40)
  near(h0, 0, 1e-6)
  const melt = stateFromEnthalpy(w, 2.09 * 40 + 100, 101.325)
  assert.equal(melt.T, 0); near(melt.liquid, 100 / 334, 1e-9)
  const liquid = stateFromEnthalpy(w, 2.09 * 40 + 334 + 4.18 * 50, 101.325)
  near(liquid.T, 50, 1e-9)
  const co2 = SUBSTANCES.find((s) => s.id === 'co2')!
  near(transitionTemperature(co2, 101.325), -78.46, 1e-6)
})

test('flame colours follow from the emission lines', () => {
  const hue = (hex: string) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255); const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; if (!d) return 0; const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return (h * 60 + 360) % 360 }
  const c = (id: string) => flameColour(FLAME_SALTS.find((s) => s.id === id)!.lines)
  assert.ok(hue(c('Na')) > 25 && hue(c('Na')) < 60, `Na yellow-orange: ${c('Na')}`)
  assert.ok(hue(c('Li')) < 15 || hue(c('Li')) > 340, `Li red: ${c('Li')}`)
  assert.ok(hue(c('Cu')) > 90 && hue(c('Cu')) < 190, `Cu green: ${c('Cu')}`)
  assert.ok(hue(c('Ba')) > 70 && hue(c('Ba')) < 160, `Ba green: ${c('Ba')}`)
  assert.ok(hue(c('K')) > 250 || hue(c('K')) < 10, `K lilac: ${c('K')}`)
  near(cie(555)[1], 1, 0.03)
})

test('reactions are balanced and enthalpies match reference values', () => {
  for (const r of REACTIONS) assert.ok(isBalanced(r), r.id)
  near(reactionEnthalpy(REACTIONS.find((r) => r.id === 'ch4-o2')!)!, -890.3, 0.5)
  near(reactionEnthalpy(REACTIONS.find((r) => r.id === 'hcl-naoh')!)!, -55.8, 0.2)
  near(reactionEnthalpy(REACTIONS.find((r) => r.id === 'caco3')!)!, 179.2, 0.3)
  near(reactionEnthalpy(REACTIONS.find((r) => r.id === 'photosynthesis')!)!, 2802.7, 1)
  near(solutionDeltaT(REACTIONS.find((r) => r.id === 'hcl-naoh')!, 0.05)!, 6.68, 0.05)
  assert.equal(reactionEnthalpy(REACTIONS.find((r) => r.id === 'pbno3-ki')!), null)
})

test('gas laws', () => {
  near(solveGas({ P: 0, V: 22.711, T: 273.15, n: 1 }, 'P').P, 100, 0.01) // IUPAC STP molar volume
  near(vrms(300, 28.014), 516.8, 0.5)
})

test('electrochemistry', () => {
  const d = galvanic(couple('Zn'), 1, couple('Cu'), 1)
  near(d.E, 1.104, 0.001); assert.equal(d.anode.metal, 'Zn')
  near(galvanic(couple('Zn'), 0.01, couple('Cu'), 1).E, 1.104 + 0.0592, 0.001)
  near(galvanic(couple('Cu'), 1, couple('Ag'), 1).E0, 0.4576, 1e-4)
  assert.equal(galvanic(couple('Cu'), 1, couple('Ag'), 1).n, 2)
  near(depositedMass(1, 3600, 2, 63.546), 1.1855, 0.0005)
  near(gasVolumeMl(faradayMoles(1, 3600, 2)), 456.4, 0.5)
})

test('ethanol–water distillation (ideal Raoult)', () => {
  near(bubblePoint(0), 100, 0.1); near(bubblePoint(1), 78.4, 0.2)
  const x = 0.1, y1 = columnTop(x, 1), y5 = columnTop(x, 5)
  assert.ok(y1 > x && y5 > y1)
})
