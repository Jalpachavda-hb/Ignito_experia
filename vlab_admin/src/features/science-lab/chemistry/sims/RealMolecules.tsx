/** Real molecule explorer: measured structures, six representations, click-to-measure bonds and angles. */
import { useMemo, useState } from 'react'
import { SimLayout } from '../../engine/Shell'
import { formula, useOnReset } from '../../engine/core'
import { Note, Readout, Segmented, Toggle, Btn } from '../../engine/ui'
import { Label } from '../../engine/three'
import { MoleculeView, AngleArc, type MolStyle } from '../scene/Molecule'
import { LewisProjection } from '../scene/Lewis'
import { allRealMolecules, angleAt, distance, formulaMass, partialCharges, structureLonePairs, VSEPR_LIBRARY } from '../science/molecules'
import { valence } from '../science/vsepr'
import { shapeOf } from '../science/vsepr'

type Style = MolStyle | 'lewis' | 'model3d'

export default function RealMolecules() {
  const all = useMemo(() => allRealMolecules(), [])
  const [id, setId] = useState('C2H5OH')
  const [style, setStyle] = useState<Style>('ball')
  const [q, setQ] = useState('')
  const [picked, setPicked] = useState<number[]>([])
  const [showCharges, setShowCharges] = useState(false)
  useOnReset(() => { setId('C2H5OH'); setStyle('ball'); setPicked([]) })
  const mol = all.find((m) => m.id === id)!
  const s = useMemo(() => mol.structure(), [mol])
  const q2 = useMemo(() => partialCharges(s), [s])
  const lpCounts = useMemo(() => {
    const lib = VSEPR_LIBRARY.find((m) => m.id === id)
    if (lib) return s.atoms.map((_, i) => (i === 0 ? lib.lone : lib.ligands[i - 1].el === 'H' ? 0 : (8 - 2 * lib.ligands[i - 1].order) / 2))
    return structureLonePairs(s, valence)
  }, [s, id])
  const lib = VSEPR_LIBRARY.find((m) => m.id === id)
  const f = mol.formula
  const counts = s.atoms.reduce<Record<string, number>>((a, x) => ({ ...a, [x.el]: (a[x.el] ?? 0) + 1 }), {})
  const bondStats = s.bonds.map((b) => ({ pair: [s.atoms[b.a].el, s.atoms[b.b].el].sort().join('–'), order: b.order, len: distance(s.atoms[b.a].pos, s.atoms[b.b].pos) }))
  const uniqueBonds = [...new Map(bondStats.map((b) => [`${b.pair}${b.order}`, b])).values()]
  const pick = (i: number) => setPicked((p) => (p.includes(i) ? p.filter((x) => x !== i) : [...p, i].slice(-3)))
  const meas = picked.length === 2 ? { kind: 'distance', v: distance(s.atoms[picked[0]].pos, s.atoms[picked[1]].pos) } : picked.length === 3 ? { kind: 'angle', v: angleAt(s.atoms[picked[0]].pos, s.atoms[picked[1]].pos, s.atoms[picked[2]].pos) } : null
  const view: MolStyle = style === 'lewis' || style === 'model3d' ? 'ball' : style
  const list = all.filter((m) => !q || `${m.formula} ${m.name}`.toLowerCase().includes(q.toLowerCase()))

  return (
    <SimLayout
      animated={false}
      camera={{ position: [0, 1.5, 7], minDistance: 2, maxDistance: 20 }}
      scene={<group>
        <MoleculeView s={s} style={view} charges={showCharges || style === 'cloud' ? q2 : undefined} onAtomDown={(i, e) => { e.stopPropagation(); pick(i) }} highlight={picked} lonePairs={style === 'model3d'} />
        {picked.length === 2 && <Label position={s.atoms[picked[0]].pos.map((v, k) => (v + s.atoms[picked[1]].pos[k]) / 2) as [number, number, number]} color='#0f766e' measure>{meas!.v.toFixed(3)} Å</Label>}
        {picked.length === 3 && <AngleArc centre={s.atoms[picked[1]].pos} a={s.atoms[picked[0]].pos} b={s.atoms[picked[2]].pos} />}
      </group>}
      overlay={style === 'lewis' ? <LewisProjection s={s} lonePairs={lpCounts} /> : undefined}
      controls={<div className='space-y-3'>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder='Search molecules' className='w-full rounded-md border border-slate-200 px-2 py-1.5 text-sm focus:border-teal-500 focus:outline-none' />
        <ul className='max-h-56 space-y-0.5 overflow-y-auto'>
          {list.map((m) => <li key={m.id}><button type='button' onClick={() => { setId(m.id); setPicked([]) }} className={`flex w-full justify-between rounded px-2 py-1 text-left text-xs ${m.id === id ? 'bg-teal-50 text-teal-800' : 'hover:bg-slate-50'}`}><span>{m.name}</span><span className='font-mono'>{formula(m.formula)}</span></button></li>)}
        </ul>
        <Segmented label='Representation' value={style} onChange={setStyle} options={[{ value: 'ball', label: 'Ball & stick' }, { value: 'space', label: 'Space-filling' }, { value: 'wire', label: 'Wireframe' }, { value: 'lewis', label: 'Lewis' }, { value: 'cloud', label: 'Electron cloud' }, { value: 'model3d', label: '3D + lone pairs' }]} />
        <Toggle label='Partial charges (δ+ / δ−)' checked={showCharges} onChange={setShowCharges} />
        <Note>Click two atoms to measure a distance, or three atoms (end–centre–end) to measure an angle.</Note>
        {picked.length > 0 && <Btn onClick={() => setPicked([])}>Clear selection</Btn>}
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Molecule' value={mol.name} strong />
        <Readout label='Molecular formula' value={formula(f)} />
        <Readout label='Molar mass' value={formulaMass(f)} unit='g/mol' digits={5} />
        <Readout label='Atoms' value={Object.entries(counts).map(([k, v]) => `${v} ${k}`).join(', ')} />
        {lib && <Readout label='Shape (VSEPR)' value={shapeOf(lib.ligands.length, lib.lone).name} />}
        <Readout label='Dipole moment (measured)' value={mol.dipole} unit='D' />
        <Readout label='Polarity' value={mol.dipole == null ? '—' : mol.dipole > 0.05 ? 'Polar' : 'Non-polar'} strong />
        {uniqueBonds.map((b) => <Readout key={b.pair + b.order} label={`${b.pair} (${b.order === 1.5 ? 'aromatic' : b.order === 1 ? 'single' : b.order === 2 ? 'double' : 'triple'})`} value={b.len} unit='Å' digits={4} />)}
        {meas && <Readout label={meas.kind === 'distance' ? 'Selected distance' : 'Selected angle'} value={meas.v} unit={meas.kind === 'distance' ? 'Å' : '°'} strong digits={4} />}
      </div>}
      observations={<div className='space-y-2'>
        {mol.note && <Note>{mol.note}</Note>}
        {(showCharges || style === 'cloud') && <Note>Red regions are electron-rich (δ−), blue are electron-poor (δ+). This is a qualitative estimate from electronegativity differences.</Note>}
        <Note>Atom colours are model conventions (CPK), not the colour of the real substance.</Note>
      </div>}
    />
  )
}
