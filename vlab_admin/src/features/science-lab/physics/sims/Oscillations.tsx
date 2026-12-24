/** Oscillations: a nonlinear pendulum and a spring–mass system, integrated with RK4, with damping, driving and resonance. */
import { useMemo, useRef, useState } from 'react'
import { SimLayout } from '../../engine/Shell'
import { Graph } from '../../engine/Graph'
import { Readout, Slider } from '../../engine/ui'
import { Series, substeps, useOnReset, useParams, useSim, useSimFrame, useTicker } from '../../engine/core'
import { Label, Polyline } from '../../engine/three'
import { Spring } from '../scene'
import { drivenAmplitude, pendulumAcc, pendulumPeriod, rk4, smallAnglePeriod, springAcc, springPeriod } from '../science/waves'

type Mode = 'pendulum' | 'spring'
export default function Oscillations() {
  const { p, set, spec } = useParams()
  const { clock } = useSim()
  useTicker(15)
  const [mode, setMode] = useState<Mode>('pendulum')
  const w = 2 * Math.PI * p.driveFreq
  const init = () => (mode === 'pendulum' ? { x: (p.theta0 * Math.PI) / 180, v: 0, t: 0 } : { x: 0.1, v: 0, t: 0 })
  const s = useRef(init())
  const ser = useRef({ x: new Series(1500), e: new Series(1500) })
  const crossings = useRef<number[]>([])
  const reset = () => { s.current = init(); ser.current.x.clear(); ser.current.e.clear(); crossings.current = [] }
  useOnReset(reset)
  const acc = mode === 'pendulum' ? pendulumAcc(p.length, p.g, p.mass, p.damping, p.driveF, w) : springAcc(p.k, p.mass, p.damping, p.driveF, w)
  useSimFrame((dt) => substeps(dt, 0.001, (h) => {
    const prev = s.current
    s.current = rk4(prev, acc, h)
    if (prev.v > 0 && s.current.v <= 0) crossings.current.push(s.current.t) // turning points (one per period)
    if (Math.round(s.current.t / h) % 10 === 0) {
      const x = s.current
      const E = mode === 'pendulum' ? 0.5 * p.mass * (p.length * x.v) ** 2 + p.mass * p.g * p.length * (1 - Math.cos(x.x)) : 0.5 * p.mass * x.v ** 2 + 0.5 * p.k * x.x ** 2
      ser.current.x.push(x.t, mode === 'pendulum' ? (x.x * 180) / Math.PI : x.x * 100)
      ser.current.e.push(x.t, E)
    }
  }))
  const x = s.current
  const cr = crossings.current
  const measuredT = cr.length >= 2 ? cr[cr.length - 1] - cr[cr.length - 2] : null
  const w0 = mode === 'pendulum' ? Math.sqrt(p.g / p.length) : Math.sqrt(p.k / p.mass)
  const Tth = mode === 'pendulum' ? pendulumPeriod(p.length, p.g, (p.theta0 * Math.PI) / 180) : springPeriod(p.mass, p.k)
  const res = useMemo(() => Array.from({ length: 120 }, (_, i) => { const f = 0.05 + (i / 119) * 2.95; return [f, drivenAmplitude(1, p.mass, w0, 2 * Math.PI * f, Math.max(p.damping, 0.01)) * (mode === 'pendulum' ? 1 / p.length : 1)] as [number, number] }), [p.mass, w0, p.damping, mode, p.length])
  const Q = p.damping > 0 ? (p.mass * w0) / p.damping : Infinity
  const pivot: [number, number, number] = [0, 2.4, 0]
  const L = Math.min(2.2, p.length * 0.8)
  const bob: [number, number, number] = [Math.sin(x.x) * L, pivot[1] - Math.cos(x.x) * L, 0]
  const sy = 2.2 - 1 - x.x * 4
  const change = (m: Mode) => { setMode(m); clock.reset(); s.current = m === 'pendulum' ? { x: (p.theta0 * Math.PI) / 180, v: 0, t: 0 } : { x: 0.1, v: 0, t: 0 } }
  return (
    <SimLayout
      modes={[{ value: 'pendulum', label: 'Pendulum' }, { value: 'spring', label: 'Spring–mass' }]}
      mode={mode} onMode={(m) => change(m as Mode)}
      camera={{ position: [0, 1.4, 5], target: [0, 1.2, 0] }}
      scene={mode === 'pendulum' ? <group>
        <mesh position={pivot}><boxGeometry args={[1, 0.08, 0.3]} /><meshStandardMaterial color='#475569' /></mesh>
        <Polyline points={[pivot, bob]} color='#0f172a' radius={0.008} />
        <mesh position={bob} castShadow><sphereGeometry args={[0.08 + Math.cbrt(p.mass) * 0.06, 24, 16]} /><meshStandardMaterial color='#dc2626' /></mesh>
        <Polyline points={Array.from({ length: 31 }, (_, i) => { const a = (-p.theta0 + (2 * p.theta0 * i) / 30) * Math.PI / 180; return [Math.sin(a) * L, pivot[1] - Math.cos(a) * L, -0.05] as [number, number, number] })} color='#cbd5e1' radius={0.004} />
        <Label position={[bob[0] + 0.3, bob[1], 0]} measure>{((x.x * 180) / Math.PI).toFixed(1)}°</Label>
      </group> : <group>
        <mesh position={[0, 2.25, 0]}><boxGeometry args={[1, 0.08, 0.3]} /><meshStandardMaterial color='#475569' /></mesh>
        <Spring from={[0, 2.2, 0]} to={[0, sy + 0.15, 0]} coils={16} radius={0.1} />
        <mesh position={[0, sy, 0]} castShadow><boxGeometry args={[0.35, 0.3, 0.35]} /><meshStandardMaterial color='#2563eb' /></mesh>
        <mesh position={[0.5, 1.2, 0]}><boxGeometry args={[0.6, 0.004, 0.004]} /><meshBasicMaterial color='#94a3b8' /></mesh>
        <Label position={[0.9, 1.2, 0]} small>equilibrium</Label>
        <Label position={[0.5, sy, 0]} measure>{(x.x * 100).toFixed(1)} cm</Label>
      </group>}
      graph={<div className='grid gap-2 md:grid-cols-2'>
        <Graph title={mode === 'pendulum' ? 'Angle against time' : 'Displacement against time'} xLabel='t (s)' yLabel={mode === 'pendulum' ? 'θ (°)' : 'x (cm)'} series={[{ label: 'x', color: '#2563eb', points: ser.current.x.points.slice() }]} height={140} legend={false} />
        {p.driveF > 0 ? <Graph title='Resonance curve (steady-state amplitude)' xLabel='drive f (Hz)' yLabel='A (rel.)' series={[{ label: 'A', color: '#0d9488', points: res }]} vlines={[{ x: p.driveFreq, label: 'drive' }, { x: w0 / (2 * Math.PI), label: 'f₀' }]} height={140} legend={false} />
          : <Graph title='Mechanical energy' xLabel='t (s)' yLabel='E (J)' series={[{ label: 'E', color: '#dc2626', points: ser.current.e.points.slice() }]} height={140} legend={false} />}
      </div>}
      controls={<div className='space-y-3'>
        {mode === 'pendulum' ? <>
          <Slider spec={spec('length')} value={p.length} onChange={(v) => set('length', v)} />
          <Slider spec={spec('theta0')} value={p.theta0} onChange={(v) => { set('theta0', v); if (x.t === 0) s.current = { x: (v * Math.PI) / 180, v: 0, t: 0 } }} label='Release angle (applies on Reset)' />
          <Slider spec={spec('g')} value={p.g} onChange={(v) => set('g', v)} />
        </> : <Slider spec={spec('k')} value={p.k} onChange={(v) => set('k', v)} />}
        <Slider spec={spec('mass')} value={p.mass} onChange={(v) => set('mass', v)} />
        <Slider spec={spec('damping')} value={p.damping} onChange={(v) => set('damping', v)} />
        <Slider spec={spec('driveF')} value={p.driveF} onChange={(v) => set('driveF', v)} />
        <Slider spec={spec('driveFreq')} value={p.driveFreq} onChange={(v) => set('driveFreq', v)} />
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Period (measured from the motion)' value={measuredT} unit='s' strong />
        <Readout label={mode === 'pendulum' ? 'Exact period (large angle)' : 'T = 2π√(m/k)'} value={Tth} unit='s' />
        {mode === 'pendulum' && <Readout label='Small-angle formula 2π√(L/g)' value={smallAnglePeriod(p.length, p.g)} unit='s' />}
        <Readout label='Natural frequency f₀' value={w0 / (2 * Math.PI)} unit='Hz' />
        <Readout label='Quality factor Q = mω₀/b' value={Number.isFinite(Q) ? Q : '∞ (undamped)'} />
        <Readout label='Damping' value={p.damping === 0 ? 'none' : p.damping < 2 * p.mass * w0 ? 'under-damped' : p.damping === 2 * p.mass * w0 ? 'critical' : 'over-damped'} />
        <Readout label='Time' value={x.t} unit='s' />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'>
        {mode === 'pendulum' && <li>The period does not depend on the mass. At large angles it is longer than the small-angle formula predicts ({(Tth / smallAnglePeriod(p.length, p.g)).toFixed(3)}×).</li>}
        {mode === 'spring' && <li>A heavier mass or a softer spring gives a longer period.</li>}
        {p.damping > 0 && <li>Damping makes the amplitude decay exponentially, as e^(−bt/2m).</li>}
        {p.driveF > 0 && <li>Driving near f₀ gives resonance: a large steady amplitude, limited by damping.</li>}
      </ul>}
    />
  )
}
