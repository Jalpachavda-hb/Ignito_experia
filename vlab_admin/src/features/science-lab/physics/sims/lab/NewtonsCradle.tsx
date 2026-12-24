/** Newton's cradle: five pendulums colliding through sequential impulses with restitution e. */
import { useEffect, useRef } from 'react'
import { SimLayout } from '../../../engine/Shell'
import { Graph } from '../../../engine/Graph'
import { Btn, Readout, Slider } from '../../../engine/ui'
import { useOnReset, useParams, useSimFrame, useTicker, substeps } from '../../../engine/core'
import { Bench, Label, Polyline } from '../../../engine/three'
import { cradleStep, type Cradle } from '../../science/mechlab'

const N = 5, L = 0.3, RB = 0.025, GAP = 0.0002, MASS = 0.1

export default function NewtonsCradle() {
  const { p, set, spec } = useParams()
  useTicker(30)
  const make = (): Cradle => {
    const x = Array(N).fill(0), v = Array(N).fill(0)
    for (let i = 0; i < p.count; i++) x[i] = -L * Math.sin((p.pull * Math.PI) / 180)
    return { x, v }
  }
  const c = useRef<Cradle>(make())
  const t = useRef(0)
  const hist = useRef<{ ke: [number, number][]; mom: [number, number][]; last: [number, number][] }>({ ke: [], mom: [], last: [] })
  const restart = () => { c.current = make(); t.current = 0; hist.current = { ke: [], mom: [], last: [] } }
  useEffect(restart, [p.pull, p.count]) // eslint-disable-line react-hooks/exhaustive-deps
  useOnReset(restart)
  useSimFrame((dt) => {
    substeps(dt, 1e-4, (h) => { cradleStep(c.current, h, { L, rb: RB, gap: GAP, e: p.e, air: 0.01 }); t.current += h })
    const ke = c.current.v.reduce((s, v) => s + 0.5 * MASS * v * v, 0)
    // Total energy including height: KE + mgL(1 − cos φ)
    const pe = c.current.x.reduce((s, x) => s + MASS * 9.81 * L * (1 - Math.sqrt(1 - Math.min(0.98, (x / L) ** 2))), 0)
    const H = hist.current
    H.ke.push([t.current, ke + pe]); H.mom.push([t.current, c.current.v.reduce((s, v) => s + MASS * v, 0)]); H.last.push([t.current, (Math.asin(Math.max(-1, Math.min(1, c.current.x[N - 1] / L))) * 180) / Math.PI])
    if (H.ke.length > 1200) { H.ke.shift(); H.mom.shift(); H.last.shift() }
  })
  const cr = c.current
  const moving = cr.v.filter((v) => Math.abs(v) > 0.05).length
  const outRight = cr.x.filter((x, i) => x > 0.01 && i >= N - p.count).length
  const E0 = p.count * MASS * 9.81 * L * (1 - Math.cos((p.pull * Math.PI) / 180))
  const Enow = hist.current.ke.length ? hist.current.ke[hist.current.ke.length - 1][1] : E0
  return (
    <SimLayout
      camera={{ position: [0, 0.8, 1.4], target: [0, 0.6, 0] }}
      scene={<group>
        <Bench width={1.6} depth={1} />
        {[-0.12, 0.12].map((z) => <group key={z}>
          <mesh position={[0, 0.95, z]}><boxGeometry args={[0.5, 0.015, 0.015]} /><meshStandardMaterial color='#a1a1aa' metalness={1} /></mesh>
          {[-0.25, 0.25].map((x) => <mesh key={x} position={[x, 0.5, z]}><boxGeometry args={[0.015, 0.9, 0.015]} /><meshStandardMaterial color='#a1a1aa' metalness={1} /></mesh>)}
        </group>)}
        {cr.x.map((x, i) => {
          const px = (i - (N - 1) / 2) * (2 * RB + GAP)
          const s = Math.max(-0.99, Math.min(0.99, x / L))
          const bx = px + x, by = 0.95 - L * Math.sqrt(1 - s * s)
          return <group key={i}>
            {[-0.12, 0.12].map((z) => <Polyline key={z} points={[[px, 0.95, z], [bx, by, 0]]} color='#1f2937' radius={0.0012} />)}
            <mesh position={[bx, by, 0]}><sphereGeometry args={[RB, 32, 24]} /><meshStandardMaterial color='#e5e7eb' metalness={1} roughness={0.08} /></mesh>
          </group>
        })}
        <Label position={[0, 1.05, 0]} small always>{moving} ball(s) moving · {outRight} out on the right</Label>
      </group>}
      graph={<Graph title='Total energy and momentum' xLabel='t (s)' yLabel='E (mJ), p (×10 mN·s)' series={[{ label: 'energy (mJ)', color: '#dc2626', points: hist.current.ke.map(([tt, e]) => [tt, e * 1000] as [number, number]) }, { label: 'momentum (×10⁻² N·s)', color: '#2563eb', points: hist.current.mom.map(([tt, m]) => [tt, m * 100] as [number, number]) }, { label: 'last ball angle (°)', color: '#16a34a', dashed: true, points: hist.current.last }]} height={160} />}
      controls={<div className='space-y-3'>
        <Slider spec={spec('pull')} value={p.pull} onChange={(v) => set('pull', v)} />
        <Slider spec={spec('count')} value={p.count} onChange={(v) => set('count', v)} />
        <Slider spec={spec('e')} value={p.e} onChange={(v) => set('e', v)} />
        <Btn tone='primary' onClick={restart}>Pull back and release</Btn>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Initial energy' value={E0 * 1000} unit='mJ' />
        <Readout label='Energy now' value={Enow * 1000} unit='mJ' />
        <Readout label='Fraction remaining' value={(Enow / E0) * 100} unit='%' strong />
        <Readout label='Balls moving' value={moving} digits={0} />
        <Readout label='Predicted speed at the bottom √(2gL(1 − cos θ))' value={Math.sqrt(2 * 9.81 * L * (1 - Math.cos((p.pull * Math.PI) / 180)))} unit='m/s' />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>Pull k balls and k balls swing out: the only outcome conserving both momentum and kinetic energy.</li><li>With e below 1 the motion soon spreads into all the balls, which then swing together.</li></ul>}
    />
  )
}
