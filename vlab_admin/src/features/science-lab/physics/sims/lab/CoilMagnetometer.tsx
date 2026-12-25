/** Tangent galvanometer and the field along a coil's axis (Stewart and Gee), with a compass in the Earth's field. */
import { useMemo, useState } from 'react'
import { SimLayout } from '../../../engine/Shell'
import { Graph } from '../../../engine/Graph'
import { Btn, Note, Readout, Select, Slider, Toggle } from '../../../engine/ui'
import { useParams, useSim } from '../../../engine/core'
import { Arrow, Bench, Label } from '../../../engine/three'
import { Compass3D, Meter3D, ObsTable, useObservations } from '../../instruments'
import { LOCATIONS, coilAxisB, deflection, reductionFactor, type LocationId } from '../../science/emlab'

type Mode = 'tangent' | 'axis'
export default function CoilMagnetometer({ initialMode }: { initialMode?: string }) {
  const { p, set, spec } = useParams()
  const { clock } = useSim()
  const [mode, setMode] = useState<Mode>(initialMode === 'axis' ? 'axis' : 'tangent')
  const [loc, setLoc] = useState<LocationId>('ahmedabad')
  const [reversed, setReversed] = useState(false)
  const BH = LOCATIONS[loc].BH
  const r = p.radius / 100
  const x = mode === 'axis' ? p.x / 100 : 0
  const I = (reversed ? -1 : 1) * p.current
  const B = coilAxisB(p.turns, I, r, x)
  const theta = deflection(B, BH)
  const K = reductionFactor(p.turns, r, BH)
  const obs = useObservations<{ I: number; x: number; theta: number; tan: number; dir: string }>()
  const axisCurve: [number, number][] = useMemo(() => Array.from({ length: 81 }, (_, i) => { const xx = -0.4 + i * 0.01; return [xx * 100, coilAxisB(p.turns, p.current, r, xx) / BH] }), [p.turns, p.current, r, BH])
  // Reduction factor from the recorded readings: K = I / tan θ (mean of |tan θ| for both current directions).
  const centreRows = obs.rows.filter((o) => Math.abs(o.x) < 1e-9 && o.I > 0)
  const Kmeas = centreRows.length ? centreRows.reduce((a, o) => a + o.I / Math.abs(o.tan), 0) / centreRows.length : null
  const S = 3 // scene units per metre
  return (
    <SimLayout
      modes={[{ value: 'tangent', label: 'Tangent galvanometer' }, { value: 'axis', label: 'Field along the axis' }]}
      mode={mode} onMode={(m) => { clock.reset(); setMode(m as Mode) }}
      camera={{ position: [1.6, 1.6, 2.2], target: [0, 0.6, 0] }}
      scene={<group>
        <Bench width={3.2} depth={1.6} />
        {/* The coil's plane is in the magnetic meridian (north = −z), so its axis points east (+x). */}
        <group position={[0, 0.02 + r * S, 0]}>
          <mesh rotation={[0, Math.PI / 2, 0]}><torusGeometry args={[r * S, 0.025 + Math.min(0.04, p.turns / 4000), 16, 64]} /><meshStandardMaterial color='#b45309' metalness={0.7} roughness={0.35} /></mesh>
          {mode === 'axis' && <mesh rotation={[0, 0, Math.PI / 2]}><boxGeometry args={[0.02, 2.4, 0.18]} /><meshStandardMaterial color='#e7e5e4' /></mesh>}
          <Compass3D position={[x * S, 0.02, 0]} angleDeg={theta} radius={0.22} />
          <Arrow from={[x * S, 0.2, 0]} vec={[B * 1e4, 0, 0]} scale={0.6} maxLength={1} color='#2563eb' label='B coil' />
          <Arrow from={[x * S, 0.2, 0]} vec={[0, 0, -BH * 1e4]} scale={0.6} maxLength={1} color='#16a34a' label='B_H' />
        </group>
        <mesh position={[0, 0.03, 1.4]}><boxGeometry args={[0.04, 0.01, 0.4]} /><meshBasicMaterial color='#16a34a' /></mesh>
        <Label position={[0, 0.1, -1.0]} small always>N (magnetic meridian)</Label>
        <Meter3D position={[-1.2, 0.3, 0.5]} label='Ammeter' value={I} unit='A' digits={3} />
      </group>}
      graph={mode === 'axis'
        ? <Graph title='tan θ along the axis' xLabel='x (cm)' yLabel='tan θ = B/B_H' series={[{ label: 'Theory', color: '#94a3b8', dashed: true, points: axisCurve }, { label: 'Your readings', color: '#dc2626', dots: true, width: 0, points: obs.rows.filter((o) => o.I === p.current).map((o) => [o.x * 100, Math.abs(o.tan)] as [number, number]).sort((a, b) => a[0] - b[0]) }]} markers={[{ x: p.x, y: Math.abs(B) / BH }]} vlines={[{ x: (p.radius) / 2, label: 'r/2' }, { x: -(p.radius) / 2, label: '' }]} height={160} />
        : <Graph title='Current against tan θ' xLabel='tan θ' yLabel='I (A)' series={[{ label: 'Readings', color: '#dc2626', dots: true, width: 0, points: obs.rows.filter((o) => o.x === 0).map((o) => [Math.abs(o.tan), Math.abs(o.I)] as [number, number]).sort((a, b) => a[0] - b[0]) }, { label: 'I = K tan θ', color: '#94a3b8', dashed: true, points: [[0, 0], [3, 3 * K]] }]} height={160} />}
      controls={<div className='space-y-3'>
        <Select label='Laboratory location (sets B_H)' value={loc} onChange={setLoc} options={(Object.keys(LOCATIONS) as LocationId[]).map((k) => ({ value: k, label: `${LOCATIONS[k].name} (B_H = ${(LOCATIONS[k].BH * 1e6).toFixed(1)} µT)` }))} />
        <Slider spec={spec('current')} value={p.current} onChange={(v) => set('current', v)} />
        <Slider spec={spec('turns')} value={p.turns} onChange={(v) => set('turns', v)} />
        <Slider spec={spec('radius')} value={p.radius} onChange={(v) => set('radius', v)} />
        {mode === 'axis' && <Slider spec={spec('x')} value={p.x} onChange={(v) => set('x', v)} />}
        <Toggle label='Commutator: reverse the current' checked={reversed} onChange={setReversed} />
        <Btn tone='primary' onClick={() => obs.add({ I, x, theta, tan: Math.tan((theta * Math.PI) / 180), dir: reversed ? 'reversed' : 'direct' })}>Record deflection</Btn>
        <ObsTable columns={[{ key: 'I', label: 'I (A)' }, { key: 'x', label: 'x (m)' }, { key: 'theta', label: 'θ (°)', digits: 2 }, { key: 'tan', label: 'tan θ' }, { key: 'dir', label: 'current' }]} rows={obs.rows} onClear={obs.clear} file='tangent-galvanometer' />
        <Note>The pointer reads the same at both ends; reversing the current swings it to the other side by the same angle.</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Field of the coil at the compass' value={B * 1e6} unit='µT' />
        <Readout label='Earth horizontal field B_H' value={BH * 1e6} unit='µT' />
        <Readout label='Deflection θ' value={theta} unit='°' strong />
        <Readout label='Reduction factor K = 2rB_H/μ₀n' value={K} unit='A' />
        {Kmeas !== null && <Readout label='K from your readings' value={Kmeas} unit='A' strong />}
        {Kmeas !== null && <Readout label='B_H from your K' value={((Kmeas * 4e-7 * Math.PI * p.turns) / (2 * r)) * 1e6} unit='µT' />}
        <Readout label='Sensitivity' value={Math.abs(theta) > 30 && Math.abs(theta) < 60 ? 'Best (θ between 30° and 60°)' : 'Adjust I for θ near 45°'} />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>tan θ is proportional to the current (tangent law), not θ itself.</li><li>Along the axis the field falls as 1/(r² + x²)^{3/2}; the points of inflection are at x = ±r/2.</li><li>The galvanometer is most accurate near 45°, where an error in θ gives the smallest error in tan θ.</li></ul>}
    />
  )
}
