/** Simple machines: levers, pulleys, inclined plane, wheel and axle, screw and wedge (VR, MA, efficiency, work). */
import { useRef, useState } from 'react'
import { SimLayout } from '../../engine/Shell'
import { useOnReset, useParams, useSimFrame, useTicker } from '../../engine/core'
import { Note, Range, Readout, Select, Slider } from '../../engine/ui'
import { Arrow, Label, Polyline, type V3 } from '../../engine/three'
import { MACHINES, effortNeeded, type Machine } from '../science/mechanics'

export default function SimpleMachines() {
  const { p, set, spec } = useParams()
  useTicker(12)
  const [id, setId] = useState<Machine>('lever1')
  const M = MACHINES[id]
  const [dims, setDims] = useState<Record<string, number>>(() => Object.fromEntries(M.dims.map((d) => [d.key, d.def])))
  const vr = M.vr(dims)
  const need = effortNeeded(p.load, vr, p.efficiency)
  const lifts = p.effort >= need - 1e-9
  const lift = useRef(0) // load displacement (m)
  useOnReset(() => { lift.current = 0 })
  useSimFrame((dt) => { if (lifts) lift.current = Math.min(1, lift.current + dt * 0.15) })
  const choose = (m: Machine) => { setId(m); setDims(Object.fromEntries(MACHINES[m].dims.map((d) => [d.key, d.def]))); lift.current = 0 }
  const dl = lift.current, de = dl * vr
  const ma = p.load / Math.max(1e-9, p.effort)
  return (
    <SimLayout
      camera={{ position: [0, 2, 6], target: [0, 1, 0] }}
      scene={<MachineScene id={id} dims={dims} lift={dl} vr={vr} load={p.load} effort={p.effort} lifts={lifts} />}
      controls={<div className='space-y-3'>
        <Select label='Machine' value={id} onChange={choose} options={(Object.keys(MACHINES) as Machine[]).map((k) => ({ value: k, label: MACHINES[k].name }))} />
        {M.dims.map((d) => <Range key={d.key} label={`${d.label}${d.unit ? ` (${d.unit})` : ''}`} value={dims[d.key]} min={d.min} max={d.max} step={d.step} onChange={(v) => setDims((o) => ({ ...o, [d.key]: v }))} />)}
        <Slider spec={spec('load')} value={p.load} onChange={(v) => set('load', v)} />
        <Slider spec={spec('effort')} value={p.effort} onChange={(v) => set('effort', v)} />
        <Slider spec={spec('efficiency')} value={p.efficiency} onChange={(v) => set('efficiency', v)} />
        <Note>{M.note}</Note>
        {!lifts && <Note tone='warn'>The effort is too small: at least {need.toFixed(1)} N is needed to raise the load.</Note>}
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Velocity ratio VR (distance ratio)' value={vr} strong />
        <Readout label='Effort needed (ideal, η = 100 %)' value={p.load / vr} unit='N' />
        <Readout label={`Effort needed (η = ${p.efficiency} %)`} value={need} unit='N' strong />
        <Readout label='Mechanical advantage at this effort, MA = L/E' value={ma} />
        <Readout label='Efficiency η = MA_actual / VR' value={(100 * (p.load / need)) / vr} unit='%' />
        <Readout label='Load raised' value={dl} unit='m' />
        <Readout label='Effort moved' value={de} unit='m' />
        <Readout label='Work out = load × distance' value={p.load * dl} unit='J' />
        <Readout label='Work in = effort × distance' value={need * de} unit='J' />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>A machine trades force for distance: a smaller effort moves through a larger distance.</li><li>No machine gives out more work than is put in; friction makes the work output smaller than the input.</li></ul>}
    />
  )
}

function MachineScene({ id, dims, lift, vr, load, effort, lifts }: { id: Machine; dims: Record<string, number>; lift: number; vr: number; load: number; effort: number; lifts: boolean }) {
  const loadBox = (pos: V3, s = 0.35) => <mesh position={pos} castShadow><boxGeometry args={[s, s, s]} /><meshStandardMaterial color='#ea580c' /></mesh>
  const ground = <mesh position={[0, -0.05, 0]} receiveShadow><boxGeometry args={[8, 0.1, 3]} /><meshStandardMaterial color='#e2e8f0' /></mesh>
  if (id.startsWith('lever')) {
    const de = dims.de, dl = dims.dl
    // Positions along the beam measured from the fulcrum; class 1: opposite sides, class 2/3: same side.
    const xl = id === 'lever1' ? -dl : dl, xe = de
    const sc = 1.2
    const ang = Math.atan2(lift * 0.5, Math.max(0.1, Math.abs(xl) * sc)) * (xl < 0 ? -1 : 1) // the load end rises
    const fx = id === 'lever3' || id === 'lever2' ? -1.5 : 0
    return <group>{ground}
      <mesh position={[fx, 0.3, 0]}><coneGeometry args={[0.25, 0.6, 3]} /><meshStandardMaterial color='#475569' /></mesh>
      <group position={[fx, 0.62, 0]} rotation={[0, 0, ang]}>
        <mesh><boxGeometry args={[Math.max(de, dl) * sc * 2 + 0.4, 0.06, 0.3]} /><meshStandardMaterial color='#a16207' /></mesh>
        {loadBox([xl * sc, 0.21, 0])}
        <Arrow from={[xe * sc, 0.9, 0]} vec={[0, -effort, 0]} scale={0.0015} maxLength={0.8} color='#2563eb' label={`E ${effort.toFixed(0)} N`} />
        <Label position={[xl * sc, 0.6, 0]} small>L {load} N</Label>
      </group>
      <Label position={[fx, 0, 0.6]} small>fulcrum</Label>
    </group>
  }
  if (id === 'pulley') {
    const n = Math.round(dims.strands)
    const y = 0.5 + lift * 1.2
    return <group>{ground}
      <mesh position={[0, 3.2, 0]}><boxGeometry args={[2.4, 0.08, 0.3]} /><meshStandardMaterial color='#475569' /></mesh>
      {Array.from({ length: n }, (_, i) => { const x = (i - (n - 1) / 2) * 0.22; return <Polyline key={i} points={[[x, 3.15, 0], [x, y + 0.45, 0]]} color='#78350f' radius={0.01} /> })}
      <mesh position={[0, 3.0, 0]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.2 + n * 0.05, 0.2 + n * 0.05, 0.08, 24]} /><meshStandardMaterial color='#94a3b8' metalness={0.6} /></mesh>
      {n > 1 && <mesh position={[0, y + 0.5, 0]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.18 + n * 0.04, 0.18 + n * 0.04, 0.08, 24]} /><meshStandardMaterial color='#94a3b8' metalness={0.6} /></mesh>}
      {loadBox([0, y, 0], 0.5)}
      <Polyline points={[[0.6, 3.0, 0], [0.9, 1.5 - lift * vr * 0.3, 0]]} color='#78350f' radius={0.012} />
      <Arrow from={[0.9, 1.4 - lift * vr * 0.3, 0]} vec={[0, -effort, 0]} scale={0.0015} maxLength={0.8} color='#2563eb' label={`E ${effort.toFixed(0)} N`} />
      <Label position={[-0.8, y, 0]} small>{n} strands</Label>
    </group>
  }
  if (id === 'incline') {
    const L = dims.L * 0.5, h = Math.min(dims.h, dims.L) * 0.5
    const ang = Math.asin(h / L)
    const pos = lift * L
    return <group>{ground}
      <mesh position={[L * Math.cos(ang) / 2, h / 2, 0]}><boxGeometry args={[0.08, h, 1]} /><meshStandardMaterial color='#78716c' /></mesh>
      <group rotation={[0, 0, ang]} position={[-L * Math.cos(ang) / 2, 0, 0]}>
        <mesh position={[L / 2, -0.03, 0]}><boxGeometry args={[L, 0.06, 1]} /><meshStandardMaterial color='#a8a29e' /></mesh>
        {loadBox([pos, 0.18, 0])}
        <Arrow from={[pos + 0.2, 0.18, 0]} vec={[effort, 0, 0]} scale={0.002} maxLength={1} color={lifts ? '#2563eb' : '#94a3b8'} label={`E ${effort.toFixed(0)} N`} />
      </group>
      <Label position={[L * Math.cos(ang) / 2 + 0.2, h / 2, 0]} small>h</Label>
    </group>
  }
  if (id === 'wheel' || id === 'screw') {
    const R = id === 'wheel' ? dims.R / 50 : dims.L / 50, r = id === 'wheel' ? dims.r / 50 : 0.08
    const turn = lift * vr * (id === 'wheel' ? 1 : 0.02)
    return <group>{ground}
      <group position={[0, 1.6, 0]} rotation={[0, 0, -turn * 2]}>
        {id === 'wheel' ? <mesh rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[R, 0.03, 10, 48]} /><meshStandardMaterial color='#334155' /></mesh> : <mesh position={[R / 2, 0, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.025, 0.025, R, 10]} /><meshStandardMaterial color='#334155' /></mesh>}
        <mesh rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[r, r, 0.4, 24]} /><meshStandardMaterial color='#94a3b8' metalness={0.6} /></mesh>
      </group>
      {id === 'wheel' ? <><Polyline points={[[r, 1.6, 0.15], [r, 0.6 + lift, 0.15]]} color='#78350f' radius={0.01} />{loadBox([r, 0.45 + lift, 0.15])}</> : <><mesh position={[0, 0.6 + lift * 0.2, 0]}><cylinderGeometry args={[0.1, 0.1, 1.2, 24]} /><meshStandardMaterial color='#64748b' metalness={0.6} /></mesh>{loadBox([0, 1.4 + lift * 0.2, 0], 0.6)}</>}
      <Label position={[R + 0.3, 1.6, 0]} small>{id === 'wheel' ? `R = ${dims.R} cm, r = ${dims.r} cm` : `handle ${dims.L} cm, pitch ${dims.pitch} mm`}</Label>
    </group>
  }
  // Wedge driven into a block: the block halves separate by (wedge travel / VR).
  const t = dims.t / 20, len = dims.len / 20
  const travel = lift * len
  const sep = travel / vr
  return <group>{ground}
    {[-1, 1].map((sx) => <mesh key={sx} position={[sx * (0.5 + sep / 2), 0.4, 0]} castShadow><boxGeometry args={[1, 0.8, 0.8]} /><meshStandardMaterial color='#a16207' /></mesh>)}
    <mesh position={[0, 0.8 + len / 2 - travel, 0]} rotation={[0, 0, Math.PI]}><coneGeometry args={[t / 2, len, 4]} /><meshStandardMaterial color='#64748b' metalness={0.7} /></mesh>
    <Arrow from={[0, 0.8 + len + 0.6 - travel, 0]} vec={[0, -effort, 0]} scale={0.0015} maxLength={0.6} color='#2563eb' label={`E ${effort.toFixed(0)} N`} />
  </group>
}
