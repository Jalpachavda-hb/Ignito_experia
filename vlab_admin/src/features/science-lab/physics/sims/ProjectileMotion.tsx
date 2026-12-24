/** Projectile motion with optional air drag (RK4), compared with the drag-free parabola and free fall. */
import { useMemo, useRef, useState } from 'react'
import { SimLayout } from '../../engine/Shell'
import { useOnReset, useParams, useSim, useSimFrame, useTicker } from '../../engine/core'
import { Btn, Note, Readout, Slider, Toggle } from '../../engine/ui'
import { Graph } from '../../engine/Graph'
import { Arrow, Label, Polyline, type V3 } from '../../engine/three'
import { projectileAnalytic, projectileRK4 } from '../science/mechanics'

const COLOURS = ['#dc2626', '#2563eb', '#16a34a', '#9333ea', '#ea580c']

export default function ProjectileMotion() {
  const { p, set, spec } = useParams()
  const { clock } = useSim()
  useTicker(15)
  const opts = { v0: p.v0, angleDeg: p.angle, h0: p.h0, g: p.g, mass: p.mass, Cd: p.drag }
  const sim = useMemo(() => projectileRK4(opts), [p.v0, p.angle, p.h0, p.g, p.mass, p.drag]) // eslint-disable-line react-hooks/exhaustive-deps
  const ideal = useMemo(() => projectileRK4({ ...opts, Cd: 0 }), [p.v0, p.angle, p.h0, p.g]) // eslint-disable-line react-hooks/exhaustive-deps
  const an = projectileAnalytic(opts)
  const t = useRef(0)
  const [shots, setShots] = useState<{ pts: V3[]; colour: string; label: string }[]>([])
  const [drop, setDrop] = useState(true)
  useOnReset(() => { t.current = 0 })
  useSimFrame((dt) => { t.current = Math.min(sim.tFlight, t.current + dt) })
  const scale = useMemo(() => 12 / Math.max(10, an.range * 1.1, (an.apex - p.h0) * 2 + p.h0), [an.range, an.apex, p.h0])
  const S = (x: number, y: number, z = 0): V3 => [x * scale - 6, y * scale, z]
  const at = (time: number) => {
    const pts = sim.pts
    let i = pts.findIndex((q) => q.t >= time)
    if (i < 0) i = pts.length - 1
    return pts[Math.max(0, i)]
  }
  const now = at(t.current)
  const path: V3[] = sim.pts.filter((q) => q.t <= t.current).map((q) => S(q.x, q.y))
  const idealPath: V3[] = ideal.pts.filter((_, i) => i % 3 === 0).map((q) => S(q.x, q.y, -0.02))
  const fallY = Math.max(0, p.h0 + 0 - 0.5 * p.g * t.current ** 2)
  const record = () => setShots((s) => [...s.slice(-4), { pts: sim.pts.map((q) => S(q.x, q.y, 0.01)), colour: COLOURS[s.length % COLOURS.length], label: `${p.angle}° · ${p.v0} m/s` }])
  const launch = () => { t.current = 0; clock.play() }
  const th = (p.angle * Math.PI) / 180
  return (
    <SimLayout
      camera={{ position: [0, 4, 15], target: [0, 3, 0] }}
      scene={<group>
        <mesh position={[0, -0.05, 0]} receiveShadow><boxGeometry args={[16, 0.1, 3]} /><meshStandardMaterial color='#d9f99d' /></mesh>
        {Array.from({ length: 7 }, (_, i) => { const m = Math.round((i * 12) / 6 / scale); return <Label key={i} position={[m * scale - 6, -0.25, 1]} small>{m} m</Label> })}
        <mesh position={[S(0, 0)[0], (p.h0 * scale) / 2, 0]}><boxGeometry args={[0.6, Math.max(0.01, p.h0 * scale), 1]} /><meshStandardMaterial color='#a8a29e' /></mesh>
        <group position={S(0, p.h0)} rotation={[0, 0, th]}><mesh position={[0.35, 0, 0]} rotation={[0, 0, Math.PI / 2]} castShadow><cylinderGeometry args={[0.1, 0.13, 0.7, 20]} /><meshStandardMaterial color='#334155' metalness={0.6} /></mesh></group>
        <Polyline points={idealPath} color='#94a3b8' radius={0.015} opacity={0.6} />
        {path.length > 1 && <Polyline points={path} color='#dc2626' radius={0.025} />}
        {shots.map((s, i) => <Polyline key={i} points={s.pts} color={s.colour} radius={0.012} opacity={0.7} />)}
        <mesh position={S(now.x, now.y)} castShadow><sphereGeometry args={[0.15, 20, 14]} /><meshStandardMaterial color='#dc2626' /></mesh>
        <Arrow from={S(now.x, now.y)} vec={[now.vx, 0, 0]} scale={0.05} color='#2563eb' label='vₓ' />
        <Arrow from={S(now.x, now.y)} vec={[0, now.vy, 0]} scale={0.05} color='#16a34a' label='v_y' />
        {drop && p.h0 > 0 && <mesh position={S(-0.6 / scale, fallY, 0.5)}><sphereGeometry args={[0.12, 16, 12]} /><meshStandardMaterial color='#f59e0b' /></mesh>}
        <Label position={S(an.range, 0, 0.5)} small>drag-free range {an.range.toFixed(1)} m</Label>
      </group>}
      graph={<Graph title='Height against horizontal distance' xLabel='x (m)' yLabel='y (m)' series={[{ label: p.drag > 0 ? 'with drag' : 'trajectory', color: '#dc2626', points: sim.pts.map((q) => [q.x, q.y]) }, { label: 'no drag', color: '#94a3b8', points: ideal.pts.map((q) => [q.x, q.y]), dashed: true }]} markers={[{ x: now.x, y: now.y, label: 'now' }]} height={160} />}
      controls={<div className='space-y-3'>
        {(['v0', 'angle', 'h0', 'g', 'mass', 'drag'] as const).map((k) => <Slider key={k} spec={spec(k)} value={p[k]} onChange={(v) => { set(k, v); t.current = 0 }} />)}
        <div className='grid grid-cols-2 gap-1.5'>
          <Btn tone='primary' onClick={launch}>Launch</Btn>
          <Btn onClick={record}>Keep this trajectory</Btn>
        </div>
        <Btn onClick={() => setShots([])}>Clear kept trajectories</Btn>
        <Toggle label='Drop a ball from the launch height at the same time' checked={drop} onChange={setDrop} />
        <Note>Drag uses a 7.3 cm ball (A = 0.0042 m²) in air (ρ = 1.225 kg/m³). Try 45° against 30° and 60°.</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Time' value={t.current} unit='s' />
        <Readout label='x, y' value={`${now.x.toFixed(2)} m, ${now.y.toFixed(2)} m`} />
        <Readout label='vₓ (constant without drag)' value={now.vx} unit='m/s' />
        <Readout label='v_y' value={now.vy} unit='m/s' />
        <Readout label='Range (simulated)' value={sim.range} unit='m' strong />
        <Readout label='Range (drag-free formula)' value={an.range} unit='m' />
        <Readout label='Maximum height' value={sim.apex} unit='m' />
        <Readout label='Maximum height (formula)' value={an.apex} unit='m' />
        <Readout label='Time of flight' value={sim.tFlight} unit='s' />
        <Readout label='Impact speed' value={sim.impactSpeed} unit='m/s' />
        {drop && p.h0 > 0 && <Readout label='Dropped ball lands at' value={Math.sqrt((2 * p.h0) / p.g)} unit='s' />}
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'>
        <li>Horizontal and vertical motions are independent: v_y changes at g while vₓ stays constant (without drag).</li>
        {drop && p.h0 > 0 && p.angle === 0 && p.drag === 0 && <li>Launched horizontally, the projectile lands at the same time as the dropped ball.</li>}
        {p.drag > 0 && <li>Drag reduces both range and height, and the path is no longer symmetric.</li>}
        <li>Without drag and from ground level, complementary angles (30° and 60°) give the same range; 45° gives the maximum.</li>
      </ul>}
    />
  )
}
