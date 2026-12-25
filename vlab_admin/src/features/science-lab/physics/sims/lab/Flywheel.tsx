/**
 * Flywheel on an axle. A hanging mass unwinds the cord through n₁ turns, then falls off; friction alone stops the
 * wheel after n₂ more turns. Modes: moment of inertia from (n₁, n₂, t); torque against angular acceleration.
 */
import { useRef, useState } from 'react'
import { SimLayout } from '../../../engine/Shell'
import { Graph } from '../../../engine/Graph'
import { Btn, Note, Readout, Segmented, Slider } from '../../../engine/ui'
import { useOnReset, useParams, useSimFrame, useTicker, substeps } from '../../../engine/core'
import { Bench, Label } from '../../../engine/three'
import { ObsTable, useObservations } from '../../instruments'
import { discI, flywheelAlpha, flywheelIFromRun } from '../../science/mechlab'
import { linfit } from '../../science/heatlab'

const R_WHEEL = 0.15 // m
const G = 9.81
type Phase = 'ready' | 'falling' | 'free' | 'stopped'
type S = { th: number; w: number; t: number; phase: Phase; tDetach: number; thDetach: number; wDetach: number; tStop: number }
const fresh = (): S => ({ th: 0, w: 0, t: 0, phase: 'ready', tDetach: 0, thDetach: 0, wDetach: 0, tStop: 0 })
type Mode = 'inertia' | 'torque'

export default function Flywheel({ initialMode }: { initialMode?: string }) {
  const { p, set, spec } = useParams()
  useTicker(20)
  const [mode, setMode] = useState<Mode>(initialMode === 'torque' ? 'torque' : 'inertia')
  const s = useRef<S>(fresh())
  const I = discI(p.wheelM, R_WHEEL)
  const r = p.axleR / 100, m = p.mass, tauF = p.friction / 1000
  const reset = () => { s.current = fresh() }
  useOnReset(reset)
  useSimFrame((dt) => {
    const st = s.current
    if (st.phase === 'ready') st.phase = 'falling'
    if (st.phase === 'stopped') return
    substeps(dt, 0.002, (h) => {
      if (st.phase === 'falling') {
        const a = flywheelAlpha(I, m, r, tauF)
        st.w += a * h; st.th += st.w * h; st.t += h
        if (st.th >= 2 * Math.PI * p.windings) { st.phase = 'free'; st.tDetach = st.t; st.thDetach = st.th; st.wDetach = st.w }
      } else if (st.phase === 'free') {
        st.w -= (tauF / I) * h
        if (st.w <= 0) { st.w = 0; st.phase = 'stopped'; st.tStop = st.t; return }
        st.th += st.w * h; st.t += h
      }
    })
  })
  const st = s.current
  const turns = st.th / (2 * Math.PI)
  const n2 = st.phase === 'stopped' || st.phase === 'free' ? (st.th - st.thDetach) / (2 * Math.PI) : 0
  const t2 = st.phase === 'stopped' ? st.tStop - st.tDetach : null
  // Student calculation from observables: ω = 4πn₂/t₂ (uniform deceleration), then I.
  const omegaObs = t2 ? (4 * Math.PI * n2) / t2 : null
  const IObs = omegaObs ? flywheelIFromRun(m, r, p.windings, n2, omegaObs) : null
  const fallFrac = Math.min(1, st.th / (2 * Math.PI * p.windings)) // fraction of the full drop completed
  const obs = useObservations<{ m: number; n1: number; t1: number; alpha: number; tau: number }>()
  const runs = useObservations<{ m: number; n1: number; n2: number; t2: number; omega: number; I: number }>()
  const fit = obs.rows.length >= 2 ? linfit(obs.rows.map((o) => [o.alpha, o.tau] as [number, number])) : null
  return (
    <SimLayout
      camera={{ position: [0.6, 1.3, 2.4], target: [0, 0.9, 0] }}
      scene={<group>
        <Bench width={2.4} depth={1.2} />
        <mesh position={[0, 1.4, -0.35]}><boxGeometry args={[1.0, 1.2, 0.05]} /><meshStandardMaterial color='#e7e5e4' /></mesh>
        <group position={[0, 1.4, 0]} rotation={[0, 0, -st.th]}>
          <mesh rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[R_WHEEL * 2, R_WHEEL * 2, 0.06, 48]} /><meshStandardMaterial color='#475569' metalness={0.7} roughness={0.35} /></mesh>
          <mesh position={[R_WHEEL * 1.7, 0, 0.032]}><boxGeometry args={[0.05, 0.02, 0.002]} /><meshBasicMaterial color='#ef4444' /></mesh>
          <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, 0.1]}><cylinderGeometry args={[r * 4, r * 4, 0.14, 24]} /><meshStandardMaterial color='#a1a1aa' metalness={0.9} /></mesh>
        </group>
        {/* The mass falls 1 m on screen over its full real drop of 2πr·n₁. */}
        {(st.phase === 'falling' || st.phase === 'ready') && <mesh position={[r * 4, 1.4 - (0.2 + fallFrac) / 2, 0.1]}><boxGeometry args={[0.004, 0.2 + fallFrac, 0.004]} /><meshBasicMaterial color='#1f2937' /></mesh>}
        <mesh position={[r * 4, st.phase === 'falling' || st.phase === 'ready' ? 1.4 - 0.24 - fallFrac : 0.1, 0.1]}><cylinderGeometry args={[0.04 + m * 0.01, 0.04 + m * 0.01, 0.08, 20]} /><meshStandardMaterial color='#b45309' metalness={0.6} /></mesh>
        <Label position={[0.45, 1.75, 0]} small always>turns {turns.toFixed(2)} · t {st.t.toFixed(2)} s</Label>
        <Label position={[0.45, 1.65, 0]} small always>{st.phase === 'falling' ? 'mass falling' : st.phase === 'free' ? 'mass detached: friction slowing the wheel' : st.phase === 'stopped' ? 'wheel stopped' : 'press Play to release'}</Label>
      </group>}
      graph={mode === 'torque'
        ? <Graph title='Torque against angular acceleration' xLabel='α (rad/s²)' yLabel='τ (N·m)' series={[{ label: 'readings', color: '#dc2626', dots: true, width: 0, points: obs.rows.map((o) => [o.alpha, o.tau] as [number, number]) }, ...(fit ? [{ label: 'fit', color: '#2563eb', dashed: true, points: [[0, fit.c], [Math.max(...obs.rows.map((o) => o.alpha)) * 1.1, fit.c + fit.m * Math.max(...obs.rows.map((o) => o.alpha)) * 1.1]] as [number, number][] }] : [])]} height={150} />
        : <Graph title='Angular speed' xLabel='t (s)' yLabel='ω (rad/s)' series={[{ label: 'ω', color: '#7c3aed', points: st.phase === 'ready' ? [] : [[0, 0], [st.tDetach || st.t, st.tDetach ? st.wDetach : st.w], ...(st.tDetach ? [[st.t, st.w] as [number, number]] : [])] }]} height={150} legend={false} />}
      controls={<div className='space-y-3'>
        <Segmented label='Experiment' value={mode} onChange={(v) => { setMode(v); reset() }} options={[{ value: 'inertia', label: 'Moment of inertia' }, { value: 'torque', label: 'Torque vs α' }]} />
        <Slider spec={spec('mass')} value={p.mass} onChange={(v) => { set('mass', v); reset() }} />
        <Slider spec={spec('windings')} value={p.windings} onChange={(v) => { set('windings', v); reset() }} />
        <Slider spec={spec('axleR')} value={p.axleR} onChange={(v) => { set('axleR', v); reset() }} />
        <Slider spec={spec('wheelM')} value={p.wheelM} onChange={(v) => { set('wheelM', v); reset() }} />
        <Slider spec={spec('friction')} value={p.friction} onChange={(v) => { set('friction', v); reset() }} />
        {mode === 'inertia'
          ? <><Btn tone='primary' disabled={!IObs} onClick={() => IObs && omegaObs && t2 && runs.add({ m, n1: p.windings, n2, t2, omega: omegaObs, I: IObs })}>Record run</Btn>
            <ObsTable columns={[{ key: 'm', label: 'm (kg)', digits: 2 }, { key: 'n1', label: 'n₁', digits: 0 }, { key: 'n2', label: 'n₂', digits: 2 }, { key: 't2', label: 't₂ (s)', digits: 2 }, { key: 'omega', label: 'ω (rad/s)', digits: 3 }, { key: 'I', label: 'I (kg·m²)', digits: 4 }]} rows={runs.rows} onClear={runs.clear} file='flywheel-inertia' /></>
          : <><Btn tone='primary' disabled={st.phase !== 'free' && st.phase !== 'stopped'} onClick={() => { const a = (2 * 2 * Math.PI * p.windings) / (st.tDetach * st.tDetach); obs.add({ m, n1: p.windings, t1: st.tDetach, alpha: a, tau: m * (G - a * r) * r }) }}>Record fall (n₁, t₁)</Btn>
            <ObsTable columns={[{ key: 'm', label: 'm (kg)', digits: 2 }, { key: 't1', label: 't₁ (s)', digits: 3 }, { key: 'alpha', label: 'α (rad/s²)', digits: 4 }, { key: 'tau', label: 'τ = m(g − αr)r', digits: 5 }]} rows={obs.rows} onClear={obs.clear} file='flywheel-torque' /></>}
        <Note>Press Play to release; use the speed buttons to fast-forward the run-down.</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Turns since release' value={turns} />
        <Readout label='Fall time for n₁ turns t₁' value={st.tDetach || null} unit='s' />
        <Readout label='Turns after detachment n₂' value={n2 || null} />
        <Readout label='Time to stop t₂' value={t2} unit='s' />
        {mode === 'inertia' ? <>
          <Readout label='ω at detachment = 4πn₂/t₂' value={omegaObs} unit='rad/s' />
          <Readout label='I from the run' value={IObs} unit='kg·m²' strong hint={`Disc formula ½MR² = ${I.toFixed(4)}`} />
        </> : <>
          <Readout label='Slope: I' value={fit ? fit.m : null} unit='kg·m²' strong />
          <Readout label='Intercept: friction torque' value={fit ? fit.c * 1000 : null} unit='mN·m' />
        </>}
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>The friction loss per turn is found from the run-down, which is why n₂ enters the formula.</li><li>τ against α is a straight line: its slope is I, and its intercept is the friction torque.</li></ul>}
    />
  )
}
