/** 1-D collisions on an air track: momentum conservation, restitution, impulse and contact force. */
import { useMemo, useRef } from 'react'
import { SimLayout } from '../../engine/Shell'
import { Series, substeps, useOnReset, useParams, useSimFrame, useTicker } from '../../engine/core'
import { Btn, Note, Readout, Slider } from '../../engine/ui'
import { Graph } from '../../engine/Graph'
import { Arrow, Label } from '../../engine/three'
import { Cart, Track } from '../scene'
import { collide1D } from '../science/mechanics'

const W = 0.6 // cart length (m)

export default function Collisions() {
  const { p, set, spec, setAll } = useParams()
  useTicker(12)
  const result = useMemo(() => collide1D(p.m1, p.m2, p.u1, p.u2, p.e), [p.m1, p.m2, p.u1, p.u2, p.e])
  const init = () => ({ x1: -2.5, x2: 2.5, v1: p.u1, v2: p.u2, t: 0, contact: -1, done: false, F: 0 })
  const s = useRef(init())
  const pS = useRef({ p1: new Series(900), p2: new Series(900), F: new Series(900) })
  useOnReset(() => { s.current = init(); pS.current.p1.clear(); pS.current.p2.clear(); pS.current.F.clear() })
  const dtc = p.contact / 1000

  useSimFrame((dt) => substeps(dt, Math.min(0.002, dtc / 20), (h) => {
    const x = s.current
    const gap = x.x2 - x.x1 - W
    if (!x.done && x.contact < 0 && gap <= 0 && x.v1 > x.v2) x.contact = 0
    if (x.contact >= 0 && !x.done) {
      // Half-sine contact force pulse with impulse J = m₂(v₂ − u₂) delivered over the contact time.
      const J = result.impulse
      const F = ((J * Math.PI) / (2 * dtc)) * Math.sin((Math.PI * x.contact) / dtc)
      x.F = F
      x.v1 -= (F / p.m1) * h; x.v2 += (F / p.m2) * h
      x.contact += h
      if (x.contact >= dtc) { x.done = true; x.v1 = result.v1; x.v2 = result.v2; x.F = 0 }
    }
    x.x1 += x.v1 * h; x.x2 += x.v2 * h; x.t += h
    if (Math.round(x.t / h) % 10 === 0) { pS.current.p1.push(x.t, p.m1 * x.v1); pS.current.p2.push(x.t, p.m2 * x.v2); pS.current.F.push(x.t, x.F) }
  }))
  const x = s.current
  const off = (x.x1 + x.x2) / 2
  const ke = 0.5 * p.m1 * x.v1 ** 2 + 0.5 * p.m2 * x.v2 ** 2
  const preset = (e: number, m1: number, m2: number, u1: number, u2: number) => setAll((o) => ({ ...o, e, m1, m2, u1, u2 }))
  const total: [number, number][] = pS.current.p1.points.map(([t, a], i) => [t, a + (pS.current.p2.points[i]?.[1] ?? 0)])

  return (
    <SimLayout
      camera={{ position: [0, 2, 6.5], target: [0, 0.3, 0] }}
      scene={<group>
        <Track length={16} offset={off} width={1.4} color='#cbd5e1' />
        <Cart position={[x.x1 - off, 0, 0]} color='#2563eb' size={[W, 0.25 + p.m1 * 0.02, 0.4]} label={`m₁ ${p.m1} kg`} />
        <Cart position={[x.x2 - off, 0, 0]} color='#ea580c' size={[W, 0.25 + p.m2 * 0.02, 0.4]} label={`m₂ ${p.m2} kg`} />
        <Arrow from={[x.x1 - off, 0.75, 0]} vec={[x.v1, 0, 0]} scale={0.4} color='#2563eb' label={`${x.v1.toFixed(2)} m/s`} />
        <Arrow from={[x.x2 - off, 0.75, 0]} vec={[x.v2, 0, 0]} scale={0.4} color='#ea580c' label={`${x.v2.toFixed(2)} m/s`} />
        <Label position={[0, -0.25, 1]} measure>Σp = {(p.m1 * x.v1 + p.m2 * x.v2).toFixed(3)} kg·m/s · KE = {ke.toFixed(3)} J</Label>
      </group>}
      graph={<div className='grid gap-2 md:grid-cols-2'>
        <Graph title='Momentum' xLabel='t (s)' yLabel='p (kg·m/s)' series={[{ label: 'p₁', color: '#2563eb', points: pS.current.p1.points.slice() }, { label: 'p₂', color: '#ea580c', points: pS.current.p2.points.slice() }, { label: 'total', color: '#0f172a', points: total, dashed: true }]} height={140} />
        <Graph title='Contact force on cart 2' xLabel='t (s)' yLabel='F (N)' series={[{ label: 'F', color: '#dc2626', points: pS.current.F.points.slice() }]} height={140} legend={false} />
      </div>}
      controls={<div className='space-y-3'>
        {(['m1', 'm2', 'u1', 'u2', 'e', 'contact'] as const).map((k) => <Slider key={k} spec={spec(k)} value={p[k]} onChange={(v) => set(k, v)} />)}
        <div className='grid grid-cols-2 gap-1.5'>
          <Btn onClick={() => preset(1, 1, 1, 2, 0)}>Elastic, equal masses</Btn>
          <Btn onClick={() => preset(0, 1, 1, 2, 0)}>Perfectly inelastic</Btn>
          <Btn onClick={() => preset(1, 1, 8, 2, 0)}>Light hits heavy</Btn>
          <Btn onClick={() => preset(1, 8, 1, 2, 0)}>Heavy hits light</Btn>
        </div>
        <Note>Change the values, then press Reset and Play.</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Momentum before' value={result.p0} unit='kg·m/s' />
        <Readout label='Momentum after' value={result.p1} unit='kg·m/s' strong />
        <Readout label='v₁ after' value={result.v1} unit='m/s' />
        <Readout label='v₂ after' value={result.v2} unit='m/s' />
        <Readout label='KE before' value={result.ke0} unit='J' />
        <Readout label='KE after' value={result.ke1} unit='J' />
        <Readout label='KE lost' value={result.ke0 - result.ke1} unit='J' />
        <Readout label='Impulse on cart 2, J = Δp₂' value={result.impulse} unit='N·s' strong />
        <Readout label='Average contact force J/Δt' value={result.impulse / dtc} unit='N' />
        <Readout label='Peak contact force' value={(result.impulse * Math.PI) / (2 * dtc)} unit='N' />
        <Readout label='Centre-of-mass velocity' value={result.vcm} unit='m/s' />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'>
        <li>The total momentum is the same before and after, whatever the value of e.</li>
        {p.e === 1 && <li>Elastic (e = 1): kinetic energy is conserved too.</li>}
        {p.e === 0 && <li>Perfectly inelastic (e = 0): the carts move off together at the centre-of-mass velocity.</li>}
        <li>A longer contact time gives the same impulse with a smaller force, which is why padding, airbags and crumple zones work.</li>
      </ul>}
    />
  )
}
