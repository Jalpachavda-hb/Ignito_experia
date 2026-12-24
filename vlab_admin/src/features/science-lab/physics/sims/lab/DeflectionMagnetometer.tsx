/** Deflection magnetometer: a bar magnet in the Tan A (end-on) and Tan B (broadside-on) positions. */
import { useState } from 'react'
import { SimLayout } from '../../../engine/Shell'
import { Graph } from '../../../engine/Graph'
import { Btn, Readout, Segmented, Select, Slider, Toggle } from '../../../engine/ui'
import { useParams } from '../../../engine/core'
import { Bench, Label } from '../../../engine/three'
import { Compass3D, ObsTable, useObservations } from '../../instruments'
import { LOCATIONS, MU_0, deflection, tanAField, tanBField, type LocationId } from '../../science/emlab'

type Pos = 'A' | 'B'
export default function DeflectionMagnetometer() {
  const { p, set, spec } = useParams()
  const [pos, setPos] = useState<Pos>('A')
  const [loc, setLoc] = useState<LocationId>('ahmedabad')
  const [side, setSide] = useState<'east' | 'west'>('east')
  const [flip, setFlip] = useState(false)
  const BH = LOCATIONS[loc].BH
  const d = p.d / 100, l = p.halfLength / 100
  const Bmag = pos === 'A' ? tanAField(p.moment, d, l) : tanBField(p.moment, d, l)
  // Direction (east = +): Tan A gives a field along the moment; Tan B opposite to it. Moving to the other arm flips Tan A only at the same orientation.
  const sign = (flip ? -1 : 1) * (pos === 'A' ? 1 : -1)
  const theta = deflection(sign * Bmag, BH)
  const tanT = Math.tan((Math.abs(theta) * Math.PI) / 180)
  const ratio = pos === 'A' ? (4 * Math.PI * (d * d - l * l) ** 2 * tanT) / (2 * MU_0 * d) : (4 * Math.PI * (d * d + l * l) ** 1.5 * tanT) / MU_0
  const obs = useObservations<{ pos: string; d: number; theta: number; MBH: number }>()
  const mean = (k: Pos) => { const rows = obs.rows.filter((o) => o.pos === k); return rows.length ? rows.reduce((a, o) => a + o.MBH, 0) / rows.length : null }
  const S = 3
  const armDir = pos === 'A' ? [1, 0, 0] : [0, 0, 1]
  const sx = side === 'east' ? 1 : -1
  const mpos: [number, number, number] = [armDir[0] * d * S * sx, 0.12, armDir[2] * d * S * sx]
  return (
    <SimLayout
      camera={{ position: [0.4, 2.6, 2.2], target: [0, 0.1, 0] }}
      scene={<group>
        <Bench width={3.4} depth={2.6} />
        {/* Magnetometer arms: E–W for Tan A, N–S for Tan B (north is −z). */}
        <mesh position={[0, 0.04, 0]} rotation={[0, pos === 'A' ? 0 : Math.PI / 2, 0]}><boxGeometry args={[2.6, 0.03, 0.22]} /><meshStandardMaterial color='#fef3c7' /></mesh>
        {Array.from({ length: 21 }, (_, i) => i - 10).map((k) => <mesh key={k} position={pos === 'A' ? [k * 0.12, 0.058, 0.08] : [0.08, 0.058, k * 0.12]}><boxGeometry args={pos === 'A' ? [0.004, 0.002, 0.05] : [0.05, 0.002, 0.004]} /><meshBasicMaterial color='#334155' /></mesh>)}
        <Compass3D position={[0, 0.06, 0]} angleDeg={theta} radius={0.25} />
        <group position={mpos} rotation={[0, flip ? Math.PI : 0, 0]}>
          <mesh position={[l * S / 2, 0, 0]}><boxGeometry args={[l * S, 0.06, 0.06]} /><meshStandardMaterial color='#dc2626' /></mesh>
          <mesh position={[-l * S / 2, 0, 0]}><boxGeometry args={[l * S, 0.06, 0.06]} /><meshStandardMaterial color='#1d4ed8' /></mesh>
          <Label position={[l * S * 0.8, 0.12, 0]} small always>N</Label>
        </group>
        <Label position={[0, 0.1, -1.2]} small always>N (magnetic north)</Label>
        <Label position={[1.4, 0.1, 0]} small always>E</Label>
      </group>}
      graph={<Graph title='M/B_H from each reading' xLabel='d (cm)' yLabel='M/B_H (A·m²/T)' series={(['A', 'B'] as Pos[]).map((k) => ({ label: `Tan ${k}`, color: k === 'A' ? '#dc2626' : '#2563eb', dots: true, width: 0, points: obs.rows.filter((o) => o.pos === k).map((o) => [o.d * 100, o.MBH] as [number, number]).sort((a, b) => a[0] - b[0]) }))} height={150} />}
      controls={<div className='space-y-3'>
        <Segmented label='Position' value={pos} onChange={setPos} options={[{ value: 'A', label: 'Tan A (end-on)' }, { value: 'B', label: 'Tan B (broadside-on)' }]} />
        <Select label='Location (B_H)' value={loc} onChange={setLoc} options={(Object.keys(LOCATIONS) as LocationId[]).map((k) => ({ value: k, label: LOCATIONS[k].name }))} />
        <Slider spec={spec('d')} value={p.d} onChange={(v) => set('d', v)} />
        <Slider spec={spec('moment')} value={p.moment} onChange={(v) => set('moment', v)} />
        <Slider spec={spec('halfLength')} value={p.halfLength} onChange={(v) => set('halfLength', v)} />
        <Segmented label='Arm' value={side} onChange={setSide} options={[{ value: 'east', label: pos === 'A' ? 'East arm' : 'South arm' }, { value: 'west', label: pos === 'A' ? 'West arm' : 'North arm' }]} />
        <Toggle label='Reverse the magnet' checked={flip} onChange={setFlip} />
        <Btn tone='primary' onClick={() => obs.add({ pos, d, theta, MBH: ratio })}>Record deflection</Btn>
        <ObsTable columns={[{ key: 'pos', label: 'Pos.' }, { key: 'd', label: 'd (m)' }, { key: 'theta', label: 'θ (°)', digits: 2 }, { key: 'MBH', label: 'M/B_H', digits: 1 }]} rows={obs.rows} onClear={obs.clear} file='deflection-magnetometer' />
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Field of the magnet at the needle' value={Bmag * 1e6} unit='µT' />
        <Readout label='Deflection θ' value={theta} unit='°' strong />
        <Readout label='M/B_H from this reading' value={ratio} unit='A·m²/T' strong />
        <Readout label='True M/B_H' value={p.moment / BH} unit='A·m²/T' />
        <Readout label='Mean M/B_H (Tan A)' value={mean('A')} unit='A·m²/T' />
        <Readout label='Mean M/B_H (Tan B)' value={mean('B')} unit='A·m²/T' />
        <Readout label='Field ratio Tan A : Tan B at this d' value={tanAField(p.moment, d, l) / tanBField(p.moment, d, l)} hint='→ 2 for a short magnet (l ≪ d)' />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>At the same distance the end-on field is about twice the broadside-on field.</li><li>Averaging the readings with the magnet reversed and on both arms cancels zero errors and an off-centre needle.</li></ul>}
    />
  )
}
