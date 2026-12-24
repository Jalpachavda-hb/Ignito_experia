/**
 * Wave lab on a 2 m string fixed at the far end. Driven mode uses the exact steady-state solution
 * of the damped wave equation (standing waves and resonance); pulse mode shows reflection at a
 * fixed or free end; longitudinal mode shows the same wave as compressions in a spring.
 */
import { useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { SimLayout } from '../../engine/Shell'
import { Btn, Readout, Segmented, Slider } from '../../engine/ui'
import { Graph } from '../../engine/Graph'
import { useOnReset, useParams, useSim, useSimFrame, useTicker } from '../../engine/core'
import { Label } from '../../engine/three'
import { drivenString, harmonic, pulse, waveSpeed } from '../science/waves'

const L = 2 // m
const N = 160
type Mode = 'driven' | 'pulse' | 'longitudinal'

export default function WaveLab() {
  const { p, set, spec } = useParams()
  const { clock } = useSim()
  useTicker(8)
  const [mode, setMode] = useState<Mode>('driven')
  const [end, setEnd] = useState<'fixed' | 'free'>('fixed')
  const v = waveSpeed(p.tension, p.density / 1000)
  const A = p.amplitude / 100
  const lambda = v / p.frequency
  const model = useMemo(() => drivenString(A * 0.08, p.frequency, v, p.damping, L), [A, p.frequency, v, p.damping])
  const t = useRef(0)
  const pulseT = useRef(-1)
  useOnReset(() => { t.current = 0; pulseT.current = -1 })
  useSimFrame((dt) => { t.current += dt; if (pulseT.current >= 0) pulseT.current += dt })
  const sendPulse = () => { pulseT.current = 0; if (!clock.playing) clock.play() }
  const f1 = harmonic(1, v, L)
  const resonance = useMemo(() => Array.from({ length: 160 }, (_, i) => { const f = 0.2 + (i / 159) * 9.8; const m = drivenString(1, f, v, Math.max(p.damping, 0.02), L); let mx = 0; for (let k = 1; k < 40; k++) mx = Math.max(mx, m.env((k / 40) * L)); return [f, mx] as [number, number] }), [v, p.damping])
  const nearHarm = Math.round(p.frequency / f1)
  const atRes = nearHarm >= 1 && Math.abs(p.frequency - nearHarm * f1) < 0.04 * f1
  return (
    <SimLayout
      modes={[{ value: 'driven', label: 'Driven (standing waves)' }, { value: 'pulse', label: 'Pulse and reflection' }, { value: 'longitudinal', label: 'Longitudinal' }]}
      mode={mode} onMode={(m) => { setMode(m as Mode); clock.reset() }}
      camera={{ position: [0, 0.6, 3.2], target: [0, 0, 0] }}
      scene={<StringScene mode={mode} model={model} t={t} pulseT={pulseT} v={v} A={A} end={end} />}
      graph={mode === 'driven' ? <Graph title='Resonance: steady-state amplitude against drive frequency' xLabel='f (Hz)' yLabel='max |y| / drive' series={[{ label: 'amplitude', color: '#0d9488', points: resonance }]} vlines={[{ x: p.frequency, label: 'drive' }, ...[1, 2, 3, 4].map((n) => ({ x: n * f1, label: `f${n}` }))]} height={150} legend={false} /> : undefined}
      controls={<div className='space-y-3'>
        <Slider spec={spec('frequency')} value={p.frequency} onChange={(x) => set('frequency', x)} />
        <Slider spec={spec('amplitude')} value={p.amplitude} onChange={(x) => set('amplitude', x)} />
        <Slider spec={spec('tension')} value={p.tension} onChange={(x) => set('tension', x)} />
        <Slider spec={spec('density')} value={p.density} onChange={(x) => set('density', x)} />
        <Slider spec={spec('damping')} value={p.damping} onChange={(x) => set('damping', x)} />
        {mode === 'driven' && <div className='grid grid-cols-4 gap-1'>{[1, 2, 3, 4].map((n) => <Btn key={n} onClick={() => set('frequency', +(n * f1).toFixed(2))}>f{n}</Btn>)}</div>}
        {mode === 'pulse' && <>
          <Segmented label='Far end' value={end} onChange={setEnd} options={[{ value: 'fixed', label: 'Fixed (inverts)' }, { value: 'free', label: 'Free (no inversion)' }]} />
          <Btn tone='primary' onClick={sendPulse}>Send a pulse</Btn>
        </>}
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Wave speed v = √(T/μ)' value={v} unit='m/s' strong />
        <Readout label='Wavelength λ = v/f' value={lambda} unit='m' strong />
        <Readout label='Period T = 1/f' value={1 / p.frequency} unit='s' />
        <Readout label='Angular frequency ω' value={2 * Math.PI * p.frequency} unit='rad/s' />
        <Readout label='Wave number k = 2π/λ' value={(2 * Math.PI) / lambda} unit='rad/m' />
        <Readout label='Fundamental f₁ = v/2L' value={f1} unit='Hz' />
        <Readout label='Nearest harmonic' value={nearHarm >= 1 ? `n = ${nearHarm} (${(nearHarm * f1).toFixed(2)} Hz)` : '—'} />
        {mode === 'driven' && <Readout label='Number of loops (at resonance)' value={atRes ? nearHarm : '—'} />}
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'>
        {mode === 'driven' && (atRes ? <li>Resonance: the drive matches harmonic {nearHarm}, so the incident and reflected waves form a large standing wave with {nearHarm + 1} nodes.</li> : <li>Off resonance the reflected waves do not reinforce, so the amplitude stays small.</li>)}
        {mode === 'pulse' && <li>{end === 'fixed' ? 'At a fixed end the pulse reflects inverted (a phase change of π).' : 'At a free end the pulse reflects upright.'}</li>}
        {mode === 'longitudinal' && <li>The particles oscillate along the direction of travel, forming compressions and rarefactions.</li>}
        <li>Higher tension or a lighter string increases v; the frequency is set by the source.</li>
      </ul>}
      liveEquations={<div className='font-mono text-[11px]'>v = f·λ → {v.toFixed(2)} = {p.frequency} × {lambda.toFixed(3)}</div>}
    />
  )
}

function StringScene({ mode, model, t, pulseT, v, A, end }: { mode: Mode; model: ReturnType<typeof drivenString>; t: React.MutableRefObject<number>; pulseT: React.MutableRefObject<number>; v: number; A: number; end: 'fixed' | 'free' }) {
  const geo = useMemo(() => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3)); return g }, [])
  const beads = useRef<THREE.InstancedMesh>(null)
  const m4 = useMemo(() => new THREE.Matrix4(), [])
  const live = useRef({ mode, model, v, A, end }); live.current = { mode, model, v, A, end }
  const line = useMemo(() => new THREE.Line(geo, new THREE.LineBasicMaterial({ color: '#0d9488' })), [geo])
  useFrame(() => {
    const { mode, model, v, A, end } = live.current
    const pos = geo.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < N; i++) {
      const x = (i / (N - 1)) * L
      let y = 0, dx = 0
      if (mode === 'driven') y = model.y(x, t.current)
      else if (mode === 'pulse') y = pulseT.current >= 0 ? pulse(x, pulseT.current, v, L, 0.12, A * 0.08, end === 'fixed') * Math.exp(-0.3 * pulseT.current) : 0
      else dx = (model.y(x, t.current) / Math.max(1e-6, A * 0.08)) * 0.03
      pos.setXYZ(i, x - L / 2 + dx, mode === 'longitudinal' ? 0 : y * 4, 0)
      if (beads.current) {
        m4.makeTranslation(x - L / 2 + dx, mode === 'longitudinal' ? 0 : y * 4, 0)
        beads.current.setMatrixAt(i, m4)
      }
    }
    pos.needsUpdate = true
    if (beads.current) beads.current.instanceMatrix.needsUpdate = true
  })
  return (
    <group>
      <primitive object={line} />
      <instancedMesh ref={beads} args={[undefined, undefined, N]}><sphereGeometry args={[mode === 'longitudinal' ? 0.012 : 0.006, 6, 4]} /><meshStandardMaterial color={mode === 'longitudinal' ? '#2563eb' : '#0f766e'} /></instancedMesh>
      <mesh position={[-L / 2 - 0.08, 0, 0]}><boxGeometry args={[0.12, 0.4, 0.2]} /><meshStandardMaterial color='#334155' /></mesh>
      <mesh position={[L / 2 + 0.03, 0, 0]}><boxGeometry args={[0.04, 0.5, 0.3]} /><meshStandardMaterial color={end === 'free' && mode === 'pulse' ? '#cbd5e1' : '#475569'} /></mesh>
      <Label position={[-L / 2, -0.35, 0]} small>Oscillator</Label>
      <Label position={[L / 2, -0.35, 0]} small>{mode === 'pulse' ? `${end} end` : 'fixed end'}</Label>
      {Array.from({ length: 11 }, (_, i) => <mesh key={i} position={[-L / 2 + (i * L) / 10, -0.3, 0]}><boxGeometry args={[0.004, 0.04, 0.004]} /><meshBasicMaterial color='#64748b' /></mesh>)}
    </group>
  )
}
