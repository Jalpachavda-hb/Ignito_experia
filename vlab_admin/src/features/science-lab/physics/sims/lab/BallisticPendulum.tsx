/**
 * Ballistic pendulum. A spring launcher fires a ball that sticks in the pendulum (momentum conserved). The pendulum then
 * swings under gravity (exact nonlinear equation), and a ratchet pointer keeps the maximum angle.
 */
import { useRef, useState } from 'react'
import { SimLayout } from '../../../engine/Shell'
import { Graph } from '../../../engine/Graph'
import { Btn, Readout, Slider } from '../../../engine/ui'
import { useOnReset, useParams, useSimFrame, useTicker, substeps } from '../../../engine/core'
import { Bench, Label } from '../../../engine/three'
import { ObsTable, useObservations } from '../../instruments'
import { ballistic, ballisticSpeed, springLaunch } from '../../science/mechlab'

const K_SPRING = 600 // N/m
const G = 9.81
type S = { phase: 'loaded' | 'flight' | 'swing'; xb: number; th: number; w: number; max: number; t: number; v: number }

export default function BallisticPendulum() {
  const { p, set, spec } = useParams()
  useTicker(30)
  const m = p.ballM / 1000, M = p.blockM / 1000, L = p.length / 100
  const vLaunch = springLaunch(K_SPRING, p.spring / 100, m)
  const s = useRef<S>({ phase: 'loaded', xb: -0.5, th: 0, w: 0, max: 0, t: 0, v: 0 })
  const [fired, setFired] = useState(false)
  const reload = () => { s.current = { phase: 'loaded', xb: -0.5, th: 0, w: 0, max: 0, t: 0, v: 0 }; setFired(false) }
  useOnReset(reload)
  const fire = () => { s.current = { ...s.current, phase: 'flight', v: vLaunch, xb: -0.5 }; setFired(true) }
  useSimFrame((dt) => {
    const st = s.current
    substeps(dt, 0.0005, (h) => {
      st.t += h
      if (st.phase === 'flight') {
        st.xb += st.v * h
        if (st.xb >= -0.06) { st.phase = 'swing'; st.w = ballistic(m, M, st.v, L).V / L } // perfectly inelastic capture
      } else if (st.phase === 'swing') {
        st.w += (-G / L) * Math.sin(st.th) * h
        st.th += st.w * h
        st.max = Math.max(st.max, st.th)
      }
    })
  })
  const st = s.current
  const theory = ballistic(m, M, vLaunch, L)
  const vMeas = st.max > 0 ? ballisticSpeed(m, M, L, st.max) : null
  const obs = useObservations<{ m: number; M: number; x: number; theta: number; v: number; vSpring: number; loss: number }>()
  const pivot: [number, number, number] = [0, 1.4, 0]
  const S = 1.2 / Math.max(L, 0.3) // draw any length as about 1.2 m
  const bobPos: [number, number, number] = [pivot[0] + Math.sin(st.th) * L * S, pivot[1] - Math.cos(st.th) * L * S, 0]
  return (
    <SimLayout
      camera={{ position: [0, 1.0, 2.6], target: [0, 0.8, 0] }}
      scene={<group>
        <Bench width={3} depth={1.2} />
        <mesh position={[0, 1.45, 0]}><boxGeometry args={[0.8, 0.05, 0.3]} /><meshStandardMaterial color='#334155' /></mesh>
        {/* Pendulum: two strings (shown as one rod), catcher block */}
        <mesh position={[(bobPos[0] + pivot[0]) / 2, (bobPos[1] + pivot[1]) / 2, 0]} rotation={[0, 0, st.th]}><boxGeometry args={[0.006, L * S, 0.006]} /><meshStandardMaterial color='#1f2937' /></mesh>
        <mesh position={bobPos} rotation={[0, 0, st.th]}><boxGeometry args={[0.12, 0.1, 0.1]} /><meshStandardMaterial color='#a16207' /></mesh>
        {/* Ratchet pointer on a protractor */}
        <mesh position={[pivot[0], pivot[1] - 0.25, 0.08]} rotation={[0, 0, st.max]}><boxGeometry args={[0.004, 0.5, 0.004]} /><meshBasicMaterial color='#ef4444' /></mesh>
        <mesh position={[pivot[0], pivot[1], 0.07]} rotation={[0, 0, Math.PI]}><ringGeometry args={[0.45, 0.47, 48, 1, 0, Math.PI / 2]} /><meshBasicMaterial color='#64748b' side={2} /></mesh>
        <Label position={[0.45, 1.25, 0]} small always>pointer {(st.max * 180 / Math.PI).toFixed(1)}°</Label>
        {/* Launcher and ball */}
        <mesh position={[-0.75, pivot[1] - L * S, 0]}><boxGeometry args={[0.4, 0.08, 0.08]} /><meshStandardMaterial color='#475569' /></mesh>
        {st.phase !== 'swing' && <mesh position={[st.phase === 'loaded' ? -0.55 : Math.min(-0.06, st.xb * 1.1), pivot[1] - L * S, 0]}><sphereGeometry args={[0.03, 16, 12]} /><meshStandardMaterial color='#94a3b8' metalness={0.9} /></mesh>}
        <Label position={[-0.75, pivot[1] - L * S + 0.12, 0]} small always>spring {p.spring} cm</Label>
      </group>}
      graph={<Graph title='Launch speed: pendulum against spring' xLabel='compression (cm)' yLabel='v (m/s)' series={[{ label: 'from pendulum', color: '#dc2626', dots: true, width: 0, points: obs.rows.map((r) => [r.x, r.v] as [number, number]) }, { label: 'x√(k/m)', color: '#2563eb', dots: true, width: 0, points: obs.rows.map((r) => [r.x, r.vSpring] as [number, number]) }]} height={150} />}
      controls={<div className='space-y-3'>
        <Slider spec={spec('ballM')} value={p.ballM} onChange={(v) => { set('ballM', v); reload() }} />
        <Slider spec={spec('blockM')} value={p.blockM} onChange={(v) => { set('blockM', v); reload() }} />
        <Slider spec={spec('spring')} value={p.spring} onChange={(v) => { set('spring', v); reload() }} />
        <Slider spec={spec('length')} value={p.length} onChange={(v) => { set('length', v); reload() }} />
        <div className='flex gap-2'><Btn tone='primary' disabled={fired} onClick={fire}>Fire</Btn><Btn onClick={reload}>Reload</Btn></div>
        <Btn disabled={!vMeas} onClick={() => vMeas && obs.add({ m: p.ballM, M: p.blockM, x: p.spring, theta: (st.max * 180) / Math.PI, v: vMeas, vSpring: vLaunch, loss: theory.keLossFrac * 100 })}>Record shot</Btn>
        <ObsTable columns={[{ key: 'm', label: 'm (g)', digits: 0 }, { key: 'M', label: 'M (g)', digits: 0 }, { key: 'x', label: 'x (cm)', digits: 1 }, { key: 'theta', label: 'θ (°)', digits: 2 }, { key: 'v', label: 'v (m/s)', digits: 3 }, { key: 'loss', label: 'KE lost (%)', digits: 1 }]} rows={obs.rows} onClear={obs.clear} file='ballistic-pendulum' />
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Maximum angle (pointer)' value={st.max > 0 ? (st.max * 180) / Math.PI : null} unit='°' strong />
        <Readout label='Rise h = L(1 − cos θ)' value={st.max > 0 ? L * (1 - Math.cos(st.max)) * 100 : null} unit='cm' />
        <Readout label='Ball speed v = (m+M)/m·√(2gh)' value={vMeas} unit='m/s' strong />
        <Readout label='Launcher (spring) speed x√(k/m)' value={vLaunch} unit='m/s' hint={`k = ${K_SPRING} N/m`} />
        <Readout label='KE lost in the collision M/(m+M)' value={theory.keLossFrac * 100} unit='%' />
        {theory.over && <Readout label='Warning' value='The pendulum would loop over the top' />}
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>Momentum is conserved in the capture; kinetic energy is not: M/(m+M) of it becomes heat and deformation.</li><li>A heavier pendulum swings less but gives the same computed v.</li></ul>}
    />
  )
}
