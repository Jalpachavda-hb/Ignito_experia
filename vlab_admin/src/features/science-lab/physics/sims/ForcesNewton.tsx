/** Newton's laws: a block pushed on a rough floor (1st and 2nd laws, friction) and two carts pushing apart (3rd law). */
import { useRef, useState } from 'react'
import { SimLayout } from '../../engine/Shell'
import { Series, substeps, useOnReset, useParams, useSim, useSimFrame, useTicker } from '../../engine/core'
import { Note, Range, Readout, Slider } from '../../engine/ui'
import { Graph } from '../../engine/Graph'
import { Arrow, Label } from '../../engine/three'
import { Cart, Track } from '../scene'
import { stepBlock } from '../science/mechanics'

type Mode = 'block' | 'third'

export default function ForcesNewton() {
  const [mode, setMode] = useState<Mode>('block')
  const { clock } = useSim()
  const modes = { modes: [{ value: 'block', label: '1st & 2nd laws, friction' }, { value: 'third', label: '3rd law: action–reaction' }], mode, onMode: (m: string) => { clock.reset(); setMode(m as Mode) } }
  return mode === 'block' ? <Block {...modes} /> : <Third {...modes} />
}
type MP = { modes: { value: string; label: string }[]; mode: Mode; onMode: (m: string) => void }

function Block(mp: MP) {
  const { p, set, spec } = useParams()
  useTicker(10)
  const s = useRef({ x: 0, v: p.v0, t: 0, a: 0, friction: 0, regime: 'static' as 'static' | 'kinetic', dist: 0 })
  const vSeries = useRef(new Series(800)), aSeries = useRef(new Series(800))
  useOnReset(() => { s.current = { x: 0, v: p.v0, t: 0, a: 0, friction: 0, regime: 'static', dist: 0 }; vSeries.current.clear(); aSeries.current.clear() })
  useSimFrame((dt) => substeps(dt, 0.002, (h) => {
    const x = s.current
    const r = stepBlock({ x: x.x, v: x.v }, p.force, p.mass, p.muS, p.muK, p.g, h)
    x.dist += Math.abs(r.x - x.x); x.x = r.x; x.v = r.v; x.a = r.a; x.friction = r.friction; x.regime = r.regime; x.t += h
    if (Math.round(x.t / h) % 20 === 0) { vSeries.current.push(x.t, x.v); aSeries.current.push(x.t, x.a) }
  }))
  const x = s.current
  const N = p.mass * p.g
  const net = p.force + x.friction
  const size = 0.35 + Math.cbrt(p.mass) * 0.18
  return (
    <SimLayout
      {...mp}
      camera={{ position: [0, 2.2, 6], target: [0, 0.5, 0] }}
      scene={<group>
        <Track length={16} offset={x.x} width={2} />
        <group>
          <mesh position={[0, size / 2, 0]} castShadow><boxGeometry args={[size * 1.3, size, size]} /><meshStandardMaterial color='#0d9488' roughness={0.6} /></mesh>
          <Arrow from={[(p.force >= 0 ? -1 : 1) * (size * 0.65 + 0.05 + Math.min(2.5, Math.abs(p.force) * 0.06)), size / 2, 0]} vec={[p.force, 0, 0]} scale={0.06} maxLength={2.5} color='#2563eb' label={`F = ${p.force.toFixed(1)} N`} />
          <Arrow from={[0, 0.02, size / 2 + 0.05]} vec={[x.friction, 0, 0]} scale={0.06} maxLength={2.5} color='#dc2626' label={`f = ${x.friction.toFixed(1)} N`} />
          <Arrow from={[0, size + 0.02, 0]} vec={[0, N, 0]} scale={0.02} maxLength={1.5} color='#16a34a' label={`N = ${N.toFixed(1)} N`} />
          <Arrow from={[0, 0, -size / 2 - 0.05]} vec={[0, -N, 0]} scale={0.02} maxLength={1.5} color='#9333ea' label={`W = ${N.toFixed(1)} N`} />
          {Math.abs(net) > 1e-6 && <Arrow from={[0, size + 0.9, 0]} vec={[net, 0, 0]} scale={0.06} maxLength={2.5} color='#0f172a' label={`ΣF = ${net.toFixed(2)} N`} />}
        </group>
        <Label position={[0, -0.3, 1.2]} measure>x = {x.x.toFixed(2)} m · v = {x.v.toFixed(2)} m/s</Label>
      </group>}
      graph={<div className='grid gap-2 md:grid-cols-2'>
        <Graph title='Velocity' xLabel='t (s)' yLabel='v (m/s)' series={[{ label: 'v', color: '#0d9488', points: vSeries.current.points.slice() }]} height={140} legend={false} />
        <Graph title='Acceleration' xLabel='t (s)' yLabel='a (m/s²)' series={[{ label: 'a', color: '#2563eb', points: aSeries.current.points.slice() }]} height={140} legend={false} />
      </div>}
      controls={<div className='space-y-3'>
        <Slider spec={spec('force')} value={p.force} onChange={(v) => set('force', v)} />
        <Slider spec={spec('mass')} value={p.mass} onChange={(v) => set('mass', v)} />
        <Slider spec={spec('muS')} value={p.muS} onChange={(v) => set('muS', Math.max(v, p.muK))} />
        <Slider spec={spec('muK')} value={p.muK} onChange={(v) => set('muK', Math.min(v, p.muS))} />
        <Slider spec={spec('g')} value={p.g} onChange={(v) => set('g', v)} />
        <Slider spec={spec('v0')} value={p.v0} onChange={(v) => set('v0', v)} label='Initial velocity (applies on Reset)' />
        <Note>Set both friction coefficients to 0 and the force to 0 with v₀ ≠ 0: the block keeps moving at constant velocity (first law).</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Friction regime' value={x.regime === 'static' && x.v === 0 ? 'static (no sliding)' : 'kinetic (sliding)'} strong />
        <Readout label='Maximum static friction μₛN' value={p.muS * N} unit='N' />
        <Readout label='Friction force' value={x.friction} unit='N' />
        <Readout label='Net force ΣF' value={net} unit='N' />
        <Readout label='Acceleration a = ΣF/m' value={x.a} unit='m/s²' strong />
        <Readout label='Velocity' value={x.v} unit='m/s' />
        <Readout label='Displacement' value={x.x} unit='m' />
        <Readout label='Distance travelled' value={x.dist} unit='m' />
        <Readout label='Momentum p = mv' value={p.mass * x.v} unit='kg·m/s' />
        <Readout label='Time' value={x.t} unit='s' />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'>
        {x.regime === 'static' && x.v === 0 && Math.abs(p.force) > 0 && <li>Static friction exactly balances the push ({Math.abs(p.force).toFixed(1)} N ≤ {(p.muS * N).toFixed(1)} N), so the block does not move.</li>}
        {x.regime === 'kinetic' && <li>Sliding: kinetic friction μₖN = {(p.muK * N).toFixed(1)} N opposes the motion.</li>}
        <li>Doubling the mass halves the acceleration for the same net force (a = ΣF/m).</li>
      </ul>}
      liveEquations={<div className='font-mono text-[11px]'>a = ({p.force.toFixed(1)} + {x.friction.toFixed(1)}) / {p.mass} = {x.a.toFixed(3)} m/s²</div>}
    />
  )
}

function Third(mp: MP) {
  useTicker(10)
  const [m1, setM1] = useState(2), [m2, setM2] = useState(6), [F, setF] = useState(30), [push, setPush] = useState(0.5)
  const s = useRef({ x1: -0.45, x2: 0.45, v1: 0, v2: 0, t: 0 })
  useOnReset(() => { s.current = { x1: -0.45, x2: 0.45, v1: 0, v2: 0, t: 0 } })
  useSimFrame((dt) => substeps(dt, 0.001, (h) => {
    const x = s.current
    const f = x.t < push ? F : 0
    x.v1 -= (f / m1) * h; x.v2 += (f / m2) * h
    x.x1 += x.v1 * h; x.x2 += x.v2 * h; x.t += h
  }))
  const x = s.current
  const pushing = x.t < push && x.t > 0
  return (
    <SimLayout
      {...mp}
      camera={{ position: [0, 2.5, 7], target: [0, 0.4, 0] }}
      scene={<group>
        <Track length={18} width={2} />
        <Cart position={[x.x1 - 0.3, 0, 0]} color='#2563eb' label={`m₁ = ${m1} kg`} />
        <Cart position={[x.x2 + 0.3, 0, 0]} color='#ea580c' size={[0.6 + m2 * 0.02, 0.3 + m2 * 0.02, 0.4]} label={`m₂ = ${m2} kg`} />
        {pushing && <>
          <Arrow from={[x.x1, 0.6, 0]} vec={[-F, 0, 0]} scale={0.03} color='#2563eb' label={`F on 1 = −${F} N`} />
          <Arrow from={[x.x2, 0.6, 0]} vec={[F, 0, 0]} scale={0.03} color='#ea580c' label={`F on 2 = +${F} N`} />
        </>}
      </group>}
      controls={<div className='space-y-3'>
        <Range label='Mass 1 (kg)' value={m1} min={0.5} max={20} step={0.5} onChange={setM1} />
        <Range label='Mass 2 (kg)' value={m2} min={0.5} max={20} step={0.5} onChange={setM2} />
        <Range label='Push force (N)' value={F} min={1} max={100} step={1} onChange={setF} />
        <Range label='Push duration (s)' value={push} min={0.1} max={2} step={0.05} onChange={setPush} />
        <Note>The carts start at rest and push each other apart with a compressed spring. Press Play.</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Force on cart 1' value={pushing ? -F : 0} unit='N' />
        <Readout label='Force on cart 2' value={pushing ? F : 0} unit='N' />
        <Readout label='a₁ = F/m₁' value={pushing ? -F / m1 : 0} unit='m/s²' />
        <Readout label='a₂ = F/m₂' value={pushing ? F / m2 : 0} unit='m/s²' />
        <Readout label='v₁' value={x.v1} unit='m/s' />
        <Readout label='v₂' value={x.v2} unit='m/s' />
        <Readout label='Total momentum m₁v₁ + m₂v₂' value={m1 * x.v1 + m2 * x.v2} unit='kg·m/s' strong />
        <Readout label='Speed ratio |v₁/v₂| (= m₂/m₁)' value={x.v2 ? Math.abs(x.v1 / x.v2) : 0} />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>The forces are equal in size and opposite in direction, and act on different bodies.</li><li>The lighter cart gets the larger acceleration; the total momentum stays zero.</li></ul>}
    />
  )
}
