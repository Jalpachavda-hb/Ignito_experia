/** Heat engines: Carnot, Otto and Stirling cycles of 1 mol of ideal gas, with the PV diagram, the first law and efficiency. */
import { useMemo, useRef, useState } from 'react'
import { SimLayout } from '../../engine/Shell'
import { Graph } from '../../engine/Graph'
import { Readout, Segmented, Slider } from '../../engine/ui'
import { useOnReset, useParams, useSimFrame, useTicker } from '../../engine/core'
import { Label } from '../../engine/three'
import { cycle, type CycleId } from '../science/thermo'

export default function HeatEngines() {
  const { p, set, spec } = useParams()
  useTicker(15)
  const [id, setId] = useState<CycleId>('carnot')
  const c = useMemo(() => cycle(id, p.Th, p.Tc, p.ratio), [id, p.Th, p.Tc, p.ratio])
  const u = useRef(0) // position along the path (0–1)
  useOnReset(() => { u.current = 0 })
  useSimFrame((dt) => { u.current = (u.current + dt * 0.15) % 1 })
  const idx = Math.min(c.path.length - 1, Math.floor(u.current * c.path.length))
  const [V, P] = c.path[idx]
  const stroke = Math.min(3, Math.floor(u.current * 4))
  const Vmin = Math.min(...c.path.map((q) => q[0])), Vmax = Math.max(...c.path.map((q) => q[0]))
  const piston = 0.3 + ((V - Vmin) / (Vmax - Vmin || 1)) * 1.4
  const T = (P * V) / 8.314462618
  const heatIn = id === 'carnot' ? stroke === 0 : id === 'otto' ? stroke === 1 : stroke === 0
  const heatOut = id === 'carnot' ? stroke === 2 : id === 'otto' ? stroke === 3 : stroke === 2
  return (
    <SimLayout
      camera={{ position: [1.2, 1.2, 3.4], target: [0, 0.9, 0] }}
      scene={<group>
        <mesh position={[0, 1, 0]}><cylinderGeometry args={[0.42, 0.42, 2.1, 32, 1, true]} /><meshPhysicalMaterial color='#e0f2fe' transparent opacity={0.25} side={2} /></mesh>
        <mesh position={[0, piston / 2, 0]}><cylinderGeometry args={[0.4, 0.4, piston, 32]} /><meshStandardMaterial color={`hsl(${Math.max(0, 240 - (T - 200) / 5)}, 80%, 60%)`} transparent opacity={0.6} /></mesh>
        <mesh position={[0, piston + 0.05, 0]}><cylinderGeometry args={[0.41, 0.41, 0.1, 32]} /><meshStandardMaterial color='#475569' metalness={0.6} /></mesh>
        <mesh position={[0, piston + 0.6, 0]}><cylinderGeometry args={[0.04, 0.04, 1.1, 10]} /><meshStandardMaterial color='#94a3b8' /></mesh>
        <mesh position={[-1.1, 0.5, 0]}><boxGeometry args={[0.6, 1, 0.6]} /><meshStandardMaterial color='#dc2626' emissive='#dc2626' emissiveIntensity={heatIn ? 0.6 : 0.1} /></mesh>
        <mesh position={[1.1, 0.5, 0]}><boxGeometry args={[0.6, 1, 0.6]} /><meshStandardMaterial color='#2563eb' emissive='#2563eb' emissiveIntensity={heatOut ? 0.6 : 0.1} /></mesh>
        <Label position={[-1.1, 1.2, 0]} always>Hot {p.Th} K</Label>
        <Label position={[1.1, 1.2, 0]} always>Cold {p.Tc} K</Label>
        <Label position={[0, 2.4, 0]} always>{c.strokes[stroke]}</Label>
      </group>}
      graph={<Graph title='P–V diagram (area enclosed = net work)' xLabel='V (L)' yLabel='P (kPa)' series={[{ label: 'cycle', color: '#0d9488', points: c.path.map(([v, pp]) => [v * 1000, pp / 1000]) }]} markers={[{ x: V * 1000, y: P / 1000, label: 'state' }]} height={180} legend={false} />}
      controls={<div className='space-y-3'>
        <Segmented label='Cycle' value={id} onChange={setId} options={[{ value: 'carnot', label: 'Carnot' }, { value: 'otto', label: 'Otto (petrol)' }, { value: 'stirling', label: 'Stirling' }]} />
        <Slider spec={spec('Th')} value={p.Th} onChange={(v) => set('Th', Math.max(v, p.Tc + 10))} />
        <Slider spec={spec('Tc')} value={p.Tc} onChange={(v) => set('Tc', Math.min(v, p.Th - 10))} />
        <Slider spec={spec('ratio')} value={p.ratio} onChange={(v) => set('ratio', v)} label={id === 'otto' ? 'Compression ratio' : 'Expansion ratio V₂/V₁'} />
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Heat in Q_in' value={c.Qin} unit='J' />
        <Readout label='Heat out Q_out' value={c.Qout} unit='J' />
        <Readout label='Net work W = Q_in − Q_out' value={c.W} unit='J' strong />
        <Readout label='Efficiency η = W/Q_in' value={c.eta * 100} unit='%' strong />
        <Readout label='Carnot limit 1 − T_C/T_H' value={c.etaCarnot * 100} unit='%' />
        <Readout label='Gas state now' value={`${(P / 1000).toFixed(1)} kPa, ${(V * 1000).toFixed(2)} L, ${T.toFixed(0)} K`} />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>First law: ΔU = Q − W. Over a full cycle ΔU = 0, so the net work equals the net heat absorbed.</li><li>No engine between T_H and T_C can beat the Carnot efficiency.</li>{id === 'otto' && <li>The Otto efficiency 1 − r^(1−γ) depends only on the compression ratio.</li>}</ul>}
    />
  )
}
