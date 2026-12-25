/** Molecular Shapes (VSEPR) lab: build AXmEn molecules, drag domains, compare ideal/model/real geometry. */
import { useMemo, useRef, useState } from 'react'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import * as THREE from 'three'
import { Plus, Minus, Trash2 } from 'lucide-react'
import { SimLayout } from '../../engine/Shell'
import { useOnReset, useSim, formula, fmt } from '../../engine/core'
import { Note, Readout, Segmented, Select, Toggle, Btn } from '../../engine/ui'
import { Arrow, Label, type V3 } from '../../engine/three'
import { MoleculeView, AngleArc, LonePair, type MolStyle } from '../scene/Molecule'
import { LewisDiagram } from '../scene/Lewis'
import { BY_SYMBOL, molarMass } from '../science/elements'
import { VSEPR_LIBRARY, modelLength, realDirections, type VseprEntry } from '../science/molecules'
import { ELECTRON_GEOMETRY, HYBRIDIZATION, angleBetween, axe, dipoleVector, idealDomains, isPolar, lewis, relaxStep, shapeOf, type Domain, type Ligand, type Vec } from '../science/vsepr'

type Mode = 'ideal' | 'model' | 'real'
const CENTRALS = ['Be', 'B', 'C', 'N', 'O', 'Si', 'P', 'S', 'Cl', 'Br', 'I', 'Xe']
const LIGANDS = ['H', 'F', 'Cl', 'Br', 'I', 'O', 'N', 'C']

const norm = (v: Vec): Vec => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l] }
const scale = (v: Vec, s: number): V3 => [v[0] * s, v[1] * s, v[2] * s]

type Mol = { central: string; ligands: Ligand[]; lone: number; charge: number; lib?: VseprEntry }
const fromLib = (m: VseprEntry): Mol => ({ central: m.central, ligands: m.ligands.map((l) => ({ ...l })), lone: m.lone, charge: m.charge, lib: m })

function formulaOf(m: Mol) {
  if (m.lib) return m.lib.formula
  const counts: Record<string, number> = {}
  m.ligands.forEach((l) => { counts[l.el] = (counts[l.el] ?? 0) + 1 })
  return m.central + Object.entries(counts).map(([el, n]) => `${el}${n > 1 ? n : ''}`).join('') + (m.charge ? `^${Math.abs(m.charge) > 1 ? Math.abs(m.charge) : ''}${m.charge > 0 ? '+' : '-'}` : '')
}

function Scene({ mol, mode, domainsRef, version, bump, style, showLP, showAngles, showDipole, showGroups }: {
  mol: Mol; mode: Mode; domainsRef: React.MutableRefObject<Domain[]>; version: number; bump: () => void; style: MolStyle; showLP: boolean; showAngles: boolean; showDipole: boolean; showGroups: boolean
}) {
  const { overlays } = useSim()
  const drag = useRef<number>(-1)
  const sphere = useMemo(() => new THREE.Sphere(new THREE.Vector3(), 1), [])
  const hit = useMemo(() => new THREE.Vector3(), [])
  const controls = useRef<{ enabled: boolean } | null>(null)

  // Relax after editing or dragging (VSEPR model mode only).
  useFrame((state) => {
    controls.current = state.controls as unknown as { enabled: boolean }
    if (mode !== 'model') return
    let moved = 0
    for (let i = 0; i < 6; i++) moved = Math.max(moved, relaxStep(domainsRef.current, 0.03, drag.current))
    if (moved > 2e-5) bump()
  })

  const real = mode === 'real' && mol.lib ? realDirections(mol.lib) : null
  const domains: Domain[] = real
    ? [...real.lones.map((d) => ({ kind: 'lone' as const, dir: d })), ...real.bonds.map((d, i) => ({ kind: 'bond' as const, ligand: i, order: mol.ligands[i].order, dir: d }))]
    : domainsRef.current
  const length = (d: Domain) => (real ? mol.lib!.lengths[d.ligand!] : modelLength(mol.central, mol.ligands[d.ligand!].el, d.order ?? 1))
  const bonds = domains.filter((d) => d.kind === 'bond')
  const structure = {
    atoms: [{ el: mol.central, pos: [0, 0, 0] as V3 }, ...bonds.map((d) => ({ el: mol.ligands[d.ligand!].el, pos: scale(d.dir, length(d)) }))],
    bonds: bonds.map((d, i) => ({ a: 0, b: i + 1, order: d.order ?? 1 })),
  }
  const lps = domains.map((d, i) => ({ d, i })).filter((x) => x.d.kind === 'lone')
  const dip = dipoleVector(mol.central, mol.ligands, domains)

  const startDrag = (domainIndex: number) => (e: ThreeEvent<PointerEvent>) => {
    if (mode !== 'model') return
    e.stopPropagation()
    drag.current = domainIndex
    if (controls.current) controls.current.enabled = false
    ;(e.target as unknown as Element).setPointerCapture?.(e.pointerId)
  }
  const move = (e: ThreeEvent<PointerEvent>) => {
    if (drag.current < 0) return
    const d = domainsRef.current[drag.current]
    sphere.radius = d.kind === 'bond' ? length(d) : 0.55
    if (e.ray.intersectSphere(sphere, hit)) { d.dir = norm([hit.x, hit.y, hit.z]); bump() }
  }
  const end = (e: ThreeEvent<PointerEvent>) => {
    if (drag.current < 0) return
    drag.current = -1
    if (controls.current) controls.current.enabled = true
    ;(e.target as unknown as Element).releasePointerCapture?.(e.pointerId)
  }

  // Unique bond angles to annotate: smallest set of pairs (adjacent pairs only for large SN).
  const arcs: { a: V3; b: V3 }[] = []
  if (showAngles && overlays.measure) {
    const seen = new Set<string>()
    for (let i = 0; i < bonds.length; i++) for (let j = i + 1; j < bonds.length; j++) {
      const ang = angleBetween(bonds[i].dir, bonds[j].dir)
      const key = ang.toFixed(0)
      if (seen.has(key) || seen.size >= 3) continue
      seen.add(key)
      arcs.push({ a: structure.atoms[i + 1].pos, b: structure.atoms[j + 1].pos })
    }
  }
  void version
  return (
    <group onPointerMove={move} onPointerUp={end} onPointerLeave={end}>
      <MoleculeView s={structure} style={style} labels={overlays.labels} lonePairs={false} onAtomDown={(i, e) => { if (i > 0) startDrag(domains.indexOf(bonds[i - 1]))(e) }} />
      {showLP && style !== 'space' && lps.map(({ d, i }) => (
        <group key={i} onPointerDown={startDrag(i)}><LonePair origin={[0, 0, 0]} dir={d.dir} scale={1.3} /></group>
      ))}
      {showGroups && style !== 'space' && bonds.map((d, i) => {
        const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...d.dir))
        return <mesh key={i} position={scale(d.dir, length(d) * 0.45)} quaternion={q} scale={[0.22, length(d) * 0.42, 0.22]}><sphereGeometry args={[1, 18, 14]} /><meshStandardMaterial color='#5eead4' transparent opacity={0.22} depthWrite={false} /></mesh>
      })}
      {arcs.map((a, i) => <AngleArc key={i} centre={[0, 0, 0]} a={a.a} b={a.b} radius={0.5} />)}
      {showDipole && (() => {
        const chiC = BY_SYMBOL[mol.central]?.electronegativity ?? 2
        return <>
          {bonds.map((d, i) => {
            const dx = (BY_SYMBOL[mol.ligands[d.ligand!].el]?.electronegativity ?? chiC) - chiC
            if (Math.abs(dx) < 0.05) return null
            const L = length(d)
            const from = scale(d.dir, dx > 0 ? L * 0.2 : L * 0.8)
            return <Arrow key={i} from={[from[0] + 0.12, from[1] + 0.12, from[2]]} vec={scale(d.dir, Math.sign(dx) * L * 0.6)} color='#f59e0b' radius={0.012} />
          })}
          {isPolar(dip) ? <Arrow from={[0, 0, 0]} vec={scale(norm(dip), 1.6)} color='#e11d48' radius={0.035} label={overlays.labels ? 'μ (net, towards δ−)' : undefined} /> : <Label position={[0, -1.9, 0]} color='#475569' small>Bond dipoles cancel: μ = 0</Label>}
        </>
      })()}
    </group>
  )
}

export default function MolecularShapes() {
  const [libId, setLibId] = useState('H2O')
  const [mol, setMol] = useState<Mol>(() => fromLib(VSEPR_LIBRARY.find((m) => m.id === 'H2O')!))
  const [mode, setMode] = useState<Mode>('model')
  const [style, setStyle] = useState<MolStyle>('ball')
  const [showLP, setShowLP] = useState(true)
  const [showAngles, setShowAngles] = useState(true)
  const [showDipole, setShowDipole] = useState(false)
  const [showGroups, setShowGroups] = useState(false)
  const [showLewis, setShowLewis] = useState(true)
  const [query, setQuery] = useState('')
  const domainsRef = useRef<Domain[]>(idealDomains(mol.ligands, mol.lone))
  const [version, setVersion] = useState(0)
  const bump = () => setVersion((v) => v + 1)

  const apply = (m: Mol) => {
    if (m.ligands.length + m.lone > 6) return
    setMol(m)
    domainsRef.current = idealDomains(m.ligands, m.lone)
    if (!m.lib && mode === 'real') setMode('model')
    bump()
  }
  const chooseLib = (id: string) => { setLibId(id); apply(fromLib(VSEPR_LIBRARY.find((m) => m.id === id)!)) }
  useOnReset(() => apply(mol.lib ? fromLib(mol.lib) : mol))
  const changeMode = (m: string) => { setMode(m as Mode); domainsRef.current = idealDomains(mol.ligands, mol.lone); bump() }

  const n = mol.ligands.length, E = mol.lone, sn = n + E
  const shape = shapeOf(n, E)
  const L = lewis(mol.central, mol.ligands, mol.lone, mol.charge)
  const real = mode === 'real' && mol.lib ? realDirections(mol.lib) : null
  const doms: Domain[] = real ? [...real.lones.map((d) => ({ kind: 'lone' as const, dir: d })), ...real.bonds.map((d, i) => ({ kind: 'bond' as const, ligand: i, order: mol.ligands[i].order, dir: d }))] : mode === 'ideal' ? idealDomains(mol.ligands, mol.lone) : domainsRef.current
  const bondDoms = doms.filter((d) => d.kind === 'bond')
  const angles = [...new Set(bondDoms.flatMap((a, i) => bondDoms.slice(i + 1).map((b) => angleBetween(a.dir, b.dir).toFixed(1))))].map(Number).sort((a, b) => a - b)
  const polarDoms = mol.lib?.resonance ? idealDomains(mol.ligands, mol.lone) : doms
  const polar = isPolar(dipoleVector(mol.central, mol.ligands, polarDoms))
  const period2 = (BY_SYMBOL[mol.central]?.period ?? 3) <= 2
  const f = formulaOf(mol)
  let mass: number | null = null
  try { mass = molarMass(f.replace(/\^.*/, '')) } catch { mass = null }
  const filtered = VSEPR_LIBRARY.filter((m) => !query || `${m.formula} ${m.name}`.toLowerCase().includes(query.toLowerCase()))

  const editLigand = (i: number, patch: Partial<Ligand>) => apply({ ...mol, lib: undefined, ligands: mol.ligands.map((l, k) => (k === i ? { ...l, ...patch } : l)) })

  return (
    <SimLayout
      animated={false}
      camera={{ position: [0, 1.2, 5.5], minDistance: 2, maxDistance: 14 }}
      modes={[{ value: 'ideal', label: 'Ideal' }, { value: 'model', label: 'VSEPR model' }, { value: 'real', label: 'Real molecule' }]}
      mode={mode}
      onMode={changeMode}
      scene={<Scene mol={mol} mode={mode} domainsRef={domainsRef} version={version} bump={bump} style={style} showLP={showLP} showAngles={showAngles} showDipole={showDipole} showGroups={showGroups} />}
      overlay={showLewis ? <LewisDiagram central={mol.central} ligands={mol.ligands} lone={mol.lone} charge={mol.charge} info={L} /> : undefined}
      controls={<div className='space-y-3'>
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder='Search molecules (e.g. SF4, water)' className='w-full rounded-md border border-slate-200 px-2 py-1.5 text-sm focus:border-teal-500 focus:outline-none' />
        <div className='grid max-h-40 grid-cols-3 gap-1 overflow-y-auto'>
          {filtered.map((m) => <button key={m.id} type='button' onClick={() => chooseLib(m.id)} title={m.name} className={`rounded border px-1 py-1 text-xs ${mol.lib?.id === m.id ? 'border-teal-500 bg-teal-50 text-teal-800' : 'border-slate-200 hover:border-teal-300'}`}>{formula(m.formula)}</button>)}
        </div>
        <div className='space-y-2 rounded-md border border-slate-200 p-2'>
          <div className='text-xs font-semibold text-slate-700'>Build / modify</div>
          <Select label='Central atom' value={mol.central} options={CENTRALS.map((c) => ({ value: c, label: `${c} — ${BY_SYMBOL[c].name}` }))} onChange={(c) => apply({ ...mol, lib: undefined, central: c })} />
          {mol.ligands.map((l, i) => (
            <div key={i} className='flex items-center gap-1'>
              <select aria-label={`Atom ${i + 1}`} value={l.el} onChange={(e) => editLigand(i, { el: e.target.value })} className='flex-1 rounded border border-slate-200 px-1 py-1 text-xs'>{LIGANDS.map((x) => <option key={x}>{x}</option>)}</select>
              <select aria-label={`Bond ${i + 1} order`} value={l.order} onChange={(e) => editLigand(i, { order: Number(e.target.value) })} className='rounded border border-slate-200 px-1 py-1 text-xs'><option value={1}>single</option><option value={2}>double</option><option value={3}>triple</option></select>
              <button type='button' aria-label='Remove atom' onClick={() => apply({ ...mol, lib: undefined, ligands: mol.ligands.filter((_, k) => k !== i) })} className='rounded p-1 text-slate-500 hover:text-rose-600'><Trash2 className='h-3.5 w-3.5' /></button>
            </div>
          ))}
          <div className='flex flex-wrap gap-1'>
            <Btn onClick={() => apply({ ...mol, lib: undefined, ligands: [...mol.ligands, { el: 'F', order: 1 }] })} disabled={sn >= 6}><Plus className='h-3 w-3' />Atom</Btn>
            <Btn onClick={() => apply({ ...mol, lib: undefined, lone: mol.lone + 1 })} disabled={sn >= 6}><Plus className='h-3 w-3' />Lone pair</Btn>
            <Btn onClick={() => apply({ ...mol, lib: undefined, lone: Math.max(0, mol.lone - 1) })} disabled={E === 0}><Minus className='h-3 w-3' />Lone pair</Btn>
          </div>
          <Select label='Charge' value={String(mol.charge)} options={[-2, -1, 0, 1].map((c) => ({ value: String(c), label: c > 0 ? `+${c}` : String(c) }))} onChange={(c) => apply({ ...mol, lib: undefined, charge: Number(c) })} />
        </div>
        <Segmented label='Representation' value={style} onChange={setStyle} options={[{ value: 'ball', label: 'Ball & stick' }, { value: 'space', label: 'Space-filling' }, { value: 'cloud', label: 'Electron cloud' }]} />
        <Toggle label='Lone pairs' checked={showLP} onChange={setShowLP} />
        <Toggle label='Electron groups (bond domains)' checked={showGroups} onChange={setShowGroups} />
        <Toggle label='Bond angles' checked={showAngles} onChange={setShowAngles} />
        <Toggle label='Polarity arrows' checked={showDipole} onChange={setShowDipole} />
        <Toggle label='Lewis structure' checked={showLewis} onChange={setShowLewis} />
        {mode === 'model' && <Note>Drag any atom or lone pair, then let go: the domains repel back into the arrangement of lowest energy.</Note>}
        {mode === 'real' && !mol.lib && <Note tone='warn'>Real geometry needs measured data; choose a library molecule.</Note>}
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Formula' value={formula(f)} strong />
        {mol.lib && <Readout label='Name' value={mol.lib.name} />}
        <Readout label='VSEPR notation' value={axe(n, E)} />
        <Readout label='Electron groups (steric number)' value={sn} digits={1} />
        <Readout label='Bonding pairs / lone pairs' value={`${n} / ${E}`} />
        <Readout label='Electron geometry' value={ELECTRON_GEOMETRY[sn] ?? '—'} />
        <Readout label='Molecular geometry' value={shape.name} strong />
        <Readout label='Ideal angle(s)' value={shape.angles} />
        <Readout label={mode === 'real' ? 'Measured angle(s)' : mode === 'model' ? 'Model angle(s)' : 'Angle(s)'} value={angles.length ? angles.map((a) => `${fmt(a, 4)}°`).join(', ') : '—'} />
        <Readout label='Hybridisation (central)' value={HYBRIDIZATION[sn] ?? '—'} />
        <Readout label='Polarity' value={polar ? 'Polar' : 'Non-polar'} strong />
        {mol.lib?.dipole != null && <Readout label='Measured dipole moment' value={mol.lib.dipole} unit='D' />}
        {mass != null && <Readout label='Molar mass' value={mass} unit='g/mol' digits={5} />}
        <Readout label='Valence electrons' value={`${L.totalValence}${L.consistent ? '' : ` (structure shows ${L.drawnElectrons})`}`} />
        <Readout label='Formal charge on central atom' value={L.centralFC > 0 ? `+${L.centralFC}` : String(L.centralFC)} />
        {mode === 'real' && mol.lib && <Readout label='Bond length(s)' value={[...new Set(mol.lib.lengths.map((x) => x.toFixed(3)))].join(', ')} unit='Å' />}
      </div>}
      observations={<div className='space-y-2'>
        {!L.consistent && <Note tone='warn'>The electrons drawn ({L.drawnElectrons}) do not match the valence electrons available ({L.totalValence}). Adjust lone pairs, bond orders or the charge to make a real species.</Note>}
        {period2 && sn > 4 && <Note tone='warn'>{mol.central} is in period 2 and cannot have more than four electron groups (no expanded octet).</Note>}
        {mol.lib?.note && <Note>{mol.lib.note}</Note>}
        {E > 0 && mode !== 'ideal' && <Note>Lone pairs repel more strongly than bonding pairs, so the bond angles are smaller than the ideal {shape.angles}.</Note>}
      </div>}
    />
  )
}
