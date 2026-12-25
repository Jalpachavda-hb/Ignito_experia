/** Energy on a track: KE ↔ PE exchange, friction turns mechanical energy into thermal energy, work. */
import { useMemo, useRef, useState } from 'react'
import { SimLayout } from '../../engine/Shell'
import { Series, substeps, useOnReset, useParams, useSimFrame, useTicker } from '../../engine/core'
import { Bar, Readout, Segmented, Slider } from '../../engine/ui'
import { Graph } from '../../engine/Graph'
import { Arrow, Label, Polyline, type V3 } from '../../engine/three'
import { TRACKS, trackFn, trackStep, type TrackId } from '../science/mechanics'

const XMAX = 10

export default function EnergyConservation() {
  const { p, set, spec } = useParams()
  useTicker(12)
  const [track, setTrack] = useState<TrackId>('valley')
  const y = useMemo(() => trackFn(track, p.h0), [track, p.h0])
  const s = useRef({ x: 0.001, vx: 0, thermal: 0, t: 0, speed: 0, normal: 0 })
  const series = useRef({ ke: new Series(900), pe: new Series(900), th: new Series(900) })
  const reset = () => { s.current = { x: 0.001, vx: 0, thermal: 0, t: 0, speed: 0, normal: 0 }; Object.values(series.current).forEach((q) => q.clear()) }
  useOnReset(reset)
  useSimFrame((dt) => substeps(dt, 0.0005, (h) => {
    const x = s.current
    const r = trackStep(x, y, p.g, p.mu, h)
    x.x = Math.min(XMAX, Math.max(0, r.x)); x.vx = r.x <= 0 || r.x >= XMAX ? -r.vx : r.vx
    x.speed = r.speed; x.normal = r.normal; x.thermal += p.mass * r.frictionWorkPerKg; x.t += h
    if (Math.round(x.t / h) % 40 === 0) {
      series.current.ke.push(x.t, 0.5 * p.mass * x.speed ** 2); series.current.pe.push(x.t, p.mass * p.g * y(x.x)); series.current.th.push(x.t, x.thermal)
    }
  }))
  const pts: V3[] = useMemo(() => Array.from({ length: 201 }, (_, i) => { const xx = (i / 200) * XMAX; return [xx - XMAX / 2, y(xx), 0] as V3 }), [y])
  const x = s.current
  const ke = 0.5 * p.mass * x.speed ** 2, pe = p.mass * p.g * y(x.x), E0 = p.mass * p.g * p.h0
  const yp = (y(x.x + 1e-3) - y(x.x - 1e-3)) / 2e-3
  const dir = Math.sign(x.vx) || 1
  const tang: V3 = [dir / Math.hypot(1, yp), (dir * yp) / Math.hypot(1, yp), 0]
  return (
    <SimLayout
      camera={{ position: [0, 3.5, 11], target: [0, 2, 0] }}
      scene={<group>
        <Polyline points={pts} color='#475569' radius={0.05} />
        <mesh position={[0, -0.05, 0]} receiveShadow><boxGeometry args={[XMAX + 1, 0.1, 2]} /><meshStandardMaterial color='#e2e8f0' /></mesh>
        <mesh position={[x.x - XMAX / 2, y(x.x) + 0.2, 0]} castShadow><sphereGeometry args={[0.2, 24, 16]} /><meshStandardMaterial color='#dc2626' roughness={0.3} /></mesh>
        <Arrow from={[x.x - XMAX / 2, y(x.x) + 0.2, 0.3]} vec={tang.map((c) => c * x.speed) as V3} scale={0.25} color='#2563eb' label={`${x.speed.toFixed(2)} m/s`} />
        <Label position={[-XMAX / 2, p.h0 + 0.7, 0]} small>release h₀ = {p.h0} m</Label>
        <mesh position={[0, p.h0 - (x.thermal / (p.mass * p.g)), -0.6]}><boxGeometry args={[XMAX, 0.01, 0.01]} /><meshBasicMaterial color='#0d9488' /></mesh>
        <Label position={[XMAX / 2 + 0.3, p.h0 - x.thermal / (p.mass * p.g), -0.6]} small>max reachable height</Label>
      </group>}
      graph={<Graph title='Energy against time' xLabel='t (s)' yLabel='Energy (J)' series={[{ label: 'KE', color: '#2563eb', points: series.current.ke.points.slice() }, { label: 'PE', color: '#16a34a', points: series.current.pe.points.slice() }, { label: 'Thermal', color: '#dc2626', points: series.current.th.points.slice() }]} hlines={[{ y: E0, label: 'total' }]} height={160} />}
      controls={<div className='space-y-3'>
        <Segmented label='Track' value={track} onChange={(v) => { setTrack(v); reset() }} options={(Object.keys(TRACKS) as TrackId[]).map((k) => ({ value: k, label: TRACKS[k].name }))} />
        {(['mass', 'h0', 'mu', 'g'] as const).map((k) => <Slider key={k} spec={spec(k)} value={p[k]} onChange={(v) => { set(k, v); if (k === 'h0') reset() }} />)}
      </div>}
      readouts={<div className='space-y-2'>
        <Bar label='Kinetic ½mv²' value={ke} max={E0} color='#2563eb' unit='J' />
        <Bar label='Potential mgh' value={pe} max={E0} color='#16a34a' unit='J' />
        <Bar label='Thermal (friction work)' value={x.thermal} max={E0} color='#dc2626' unit='J' />
        <Readout label='Total KE + PE + thermal' value={ke + pe + x.thermal} unit='J' strong />
        <Readout label='Initial energy mgh₀' value={E0} unit='J' />
        <Readout label='Height' value={y(x.x)} unit='m' />
        <Readout label='Speed' value={x.speed} unit='m/s' />
        <Readout label='Speed predicted √(2g(h₀−h)) (frictionless)' value={Math.sqrt(Math.max(0, 2 * p.g * (p.h0 - y(x.x))))} unit='m/s' />
        <Readout label='Normal force' value={p.mass * x.normal} unit='N' />
        <Readout label='Work done by gravity so far' value={p.mass * p.g * (p.h0 - y(x.x))} unit='J' />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'>
        <li>At the lowest point PE is smallest and KE is largest.</li>
        {p.mu === 0 ? <li>Without friction the ball returns to its release height, because mechanical energy is conserved.</li> : <li>Friction converts mechanical energy into thermal energy, so each swing reaches a lower height. The total stays constant.</li>}
        <li>The speed at any height does not depend on the mass.</li>
      </ul>}
    />
  )
}
