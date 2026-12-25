/** Kinematics: a car moving with initial velocity u and constant acceleration a, with live x–t, v–t, a–t graphs. */
import { useRef } from 'react'
import { SimLayout } from '../../engine/Shell'
import { Series, useOnReset, useParams, useSimFrame, useTicker } from '../../engine/core'
import { Btn, Readout, Slider } from '../../engine/ui'
import { Graph } from '../../engine/Graph'
import { Arrow, Label } from '../../engine/three'
import { Cart, Track } from '../scene'

export default function KinematicsGraphs() {
  const { p, set, spec, setAll } = useParams()
  useTicker(12)
  const s = useRef({ t: 0, x: 0, v: p.u, dist: 0 })
  const g = useRef({ x: new Series(1200), v: new Series(1200), a: new Series(1200) })
  const reset = () => { s.current = { t: 0, x: 0, v: p.u, dist: 0 }; Object.values(g.current).forEach((q) => q.clear()) }
  useOnReset(reset)
  useSimFrame((dt) => {
    const x = s.current
    if (x.t >= 20) return
    // Exact constant-acceleration update: x += v dt + ½ a dt², v += a dt.
    const dx = x.v * dt + 0.5 * p.a * dt * dt
    const vNew = x.v + p.a * dt
    x.dist += Math.sign(x.v) !== Math.sign(vNew) && x.v !== 0 ? Math.abs((x.v * x.v) / (2 * p.a)) + Math.abs((vNew * vNew) / (2 * p.a)) : Math.abs(dx)
    x.x += dx; x.v = vNew; x.t += dt
    g.current.x.push(x.t, x.x); g.current.v.push(x.t, x.v); g.current.a.push(x.t, p.a)
  })
  const x = s.current
  const preset = (u: number, a: number) => { setAll((o) => ({ ...o, u, a })); s.current = { t: 0, x: 0, v: u, dist: 0 }; Object.values(g.current).forEach((q) => q.clear()) }
  const sFormula = p.u * x.t + 0.5 * p.a * x.t * x.t
  return (
    <SimLayout
      camera={{ position: [0, 2.4, 7], target: [0, 0.4, 0] }}
      scene={<group>
        <Track length={18} offset={x.x} width={2} color='#cbd5e1' />
        <Cart position={[0, 0, 0]} size={[0.9, 0.35, 0.5]} color='#2563eb' />
        <Arrow from={[0, 0.75, 0]} vec={[x.v, 0, 0]} scale={0.25} color='#16a34a' label={`v = ${x.v.toFixed(2)} m/s`} />
        <Arrow from={[0, 1.25, 0]} vec={[p.a, 0, 0]} scale={0.4} color='#dc2626' label={`a = ${p.a} m/s²`} />
        <mesh position={[-x.x, 0.3, -0.7]}><boxGeometry args={[0.05, 0.6, 0.05]} /><meshStandardMaterial color='#0f172a' /></mesh>
        <Label position={[-x.x, 0.75, -0.7]} small>start</Label>
      </group>}
      graph={<div className='grid gap-2 md:grid-cols-3'>
        <Graph title='Position–time' xLabel='t (s)' yLabel='x (m)' series={[{ label: 'x', color: '#2563eb', points: g.current.x.points.slice() }]} height={140} legend={false} />
        <Graph title='Velocity–time (slope = a, area = Δx)' xLabel='t (s)' yLabel='v (m/s)' series={[{ label: 'v', color: '#16a34a', points: g.current.v.points.slice() }]} hlines={[{ y: 0 }]} height={140} legend={false} />
        <Graph title='Acceleration–time' xLabel='t (s)' yLabel='a (m/s²)' series={[{ label: 'a', color: '#dc2626', points: g.current.a.points.slice() }]} height={140} legend={false} />
      </div>}
      controls={<div className='space-y-3'>
        <Slider spec={spec('u')} value={p.u} onChange={(v) => { set('u', v); if (x.t === 0) s.current.v = v }} label='Initial velocity u (applies on Reset)' />
        <Slider spec={spec('a')} value={p.a} onChange={(v) => set('a', v)} />
        <div className='grid grid-cols-2 gap-1.5'>
          <Btn onClick={() => preset(3, 0)}>Uniform motion</Btn>
          <Btn onClick={() => preset(0, 2)}>Speeding up from rest</Btn>
          <Btn onClick={() => preset(8, -2)}>Braking (and reversing)</Btn>
          <Btn onClick={() => preset(-4, 1)}>Moving backwards, slowing</Btn>
        </div>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Time' value={x.t} unit='s' />
        <Readout label='Displacement x' value={x.x} unit='m' strong />
        <Readout label='Distance travelled' value={x.dist} unit='m' strong />
        <Readout label='Velocity v = u + at' value={x.v} unit='m/s' />
        <Readout label='Speed |v|' value={Math.abs(x.v)} unit='m/s' />
        <Readout label='s = ut + ½at²' value={sFormula} unit='m' />
        <Readout label='v² = u² + 2as' value={Math.sqrt(Math.max(0, p.u * p.u + 2 * p.a * x.x))} unit='m/s (|v|)' />
        <Readout label='Average velocity' value={x.t > 0 ? x.x / x.t : 0} unit='m/s' />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'>
        {p.a === 0 && <li>Uniform motion: the x–t graph is a straight line and the v–t graph is flat.</li>}
        {p.a !== 0 && <li>Non-uniform motion: the x–t graph curves and the v–t graph is a straight line with slope a.</li>}
        {Math.sign(p.u) !== Math.sign(p.a) && p.a !== 0 && p.u !== 0 && <li>Velocity and acceleration are opposite, so the car slows, stops at t = {Math.abs(p.u / p.a).toFixed(2)} s and then reverses. After that, distance and displacement differ.</li>}
      </ul>}
    />
  )
}
