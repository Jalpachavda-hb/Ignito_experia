/**
 * Strings driven at a fixed frequency: Melde's experiment (tuning fork) and the AC sonometer (mains-driven wire).
 * Motion is shown stroboscopically (slowed to about 1 Hz) because the real frequencies are 50–256 Hz.
 */
import { useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { Line } from '@react-three/drei'
import { SimLayout } from '../../../engine/Shell'
import { Graph } from '../../../engine/Graph'
import { Btn, Note, Readout, Segmented, Select, Slider } from '../../../engine/ui'
import { useParams, useSim } from '../../../engine/core'
import { Bench, Label, type V3 } from '../../../engine/three'
import { ObsTable, useObservations } from '../../instruments'
import { STRING_WIRES, drivenEnvelope, meldeStringFreq, stringFreq, type StringWireId } from '../../science/waveslab'
import { linfit } from '../../science/heatlab'

const SEG = 160
/** Animated string: y(x, t) = env(x)·cos(2π·1 Hz·t), with env from the damped standing-wave solution. */
function StringLine({ x0, len, env, scale, vertical = true }: { x0: number; len: number; env: (x: number) => number; scale: number; vertical?: boolean }) {
  const ref = useRef<any>(null)
  const { clock } = useSim()
  const ph = useRef(0)
  const samples = useMemo(() => Array.from({ length: SEG + 1 }, (_, i) => env((i / SEG) * 1)), [env])
  useFrame((_, dt) => {
    if (clock.playing) ph.current += dt * 2 * Math.PI
    const c = Math.cos(ph.current)
    const pos: number[] = []
    for (let i = 0; i <= SEG; i++) { const y = samples[i] * scale * c; pos.push(x0 + (i / SEG) * len, vertical ? y : 0, vertical ? 0 : y) }
    ref.current?.geometry?.setPositions(pos)
  })
  const init: V3[] = Array.from({ length: SEG + 1 }, (_, i) => [x0 + (i / SEG) * len, 0, 0])
  return <Line ref={ref} points={init} color='#1f2937' lineWidth={2} />
}

type Mode = 'melde' | 'sonometer'
export default function StringResonance({ initialMode }: { initialMode?: string }) {
  const mode: Mode = initialMode === 'sonometer' ? 'sonometer' : 'melde'
  return mode === 'melde' ? <Melde /> : <Sonometer />
}

function Melde() {
  const { p, set, spec } = useParams()
  const [arr, setArr] = useState<'transverse' | 'longitudinal'>('transverse')
  const [wire, setWire] = useState<StringWireId>('thread')
  const mu = STRING_WIRES[wire].mu
  const v = Math.sqrt(p.tension / mu)
  const fs = meldeStringFreq(p.fork, arr)
  const gamma = 6 // s⁻¹ damping of the string
  const env = useMemo(() => (u: number) => drivenEnvelope(u * p.length, p.length, fs, v, 1, gamma), [p.length, fs, v])
  const peak = useMemo(() => { let m = 0; for (let i = 0; i <= 200; i++) m = Math.max(m, env(i / 200)); return m }, [env])
  const loops = (2 * p.length * fs) / v
  const nearest = Math.max(1, Math.round(loops))
  const resonant = Math.abs(loops - nearest) < 0.08
  const obs = useObservations<{ p: number; T: number; p2T: number; l: number }>()
  const S = 2.2 / 2
  return (
    <SimLayout
      camera={{ position: [0, 1.1, 3.0], target: [0, 0.8, 0] }}
      scene={<group>
        <Bench width={3.4} depth={1.2} />
        <group position={[-1.35, 0.8, 0]}>
          <mesh position={[-0.12, 0, 0]}><boxGeometry args={[0.24, 0.3, 0.2]} /><meshStandardMaterial color='#334155' /></mesh>
          {[0.05, -0.05].map((z) => <mesh key={z} position={[0.15, 0, z]} rotation={[0, 0, arr === 'transverse' ? 0 : Math.PI / 2]}><boxGeometry args={[0.32, 0.03, 0.03]} /><meshStandardMaterial color='#a1a1aa' metalness={0.9} /></mesh>)}
          <Label position={[0, 0.3, 0]} small always>Fork {p.fork} Hz ({arr})</Label>
        </group>
        <group position={[0, 0.8, 0]}><StringLine x0={-1.0} len={p.length * S} env={env} scale={0.12 / Math.max(1, peak)} /></group>
        <mesh position={[-1 + p.length * S + 0.04, 0.76, 0]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.05, 0.05, 0.04, 20]} /><meshStandardMaterial color='#64748b' /></mesh>
        <mesh position={[-1 + p.length * S + 0.09, 0.45, 0]}><boxGeometry args={[0.004, 0.6, 0.004]} /><meshBasicMaterial color='#1f2937' /></mesh>
        <mesh position={[-1 + p.length * S + 0.09, 0.12, 0]}><cylinderGeometry args={[0.08, 0.08, 0.04 + p.tension * 0.01, 20]} /><meshStandardMaterial color='#b45309' metalness={0.6} /></mesh>
        <Label position={[-1 + p.length * S + 0.3, 0.12, 0]} small always>pan {(p.tension / 9.81 * 1000).toFixed(0)} g</Label>
      </group>}
      graph={<Graph title='Amplitude envelope along the string' xLabel='x (m)' yLabel='|y|/a₀' series={[{ label: 'envelope', color: '#7c3aed', points: Array.from({ length: 201 }, (_, i) => [(i / 200) * p.length, env(i / 200)] as [number, number]) }]} height={150} legend={false} />}
      controls={<div className='space-y-3'>
        <Segmented label='Arrangement' value={arr} onChange={setArr} options={[{ value: 'transverse', label: 'Transverse' }, { value: 'longitudinal', label: 'Longitudinal' }]} />
        <Select label='String' value={wire} onChange={setWire} options={(Object.keys(STRING_WIRES) as StringWireId[]).map((k) => ({ value: k, label: `${STRING_WIRES[k].name} (μ = ${(STRING_WIRES[k].mu * 1000).toFixed(2)} g/m)` }))} />
        <Slider spec={spec('fork')} value={p.fork} onChange={(x) => set('fork', x)} />
        <Slider spec={spec('tension')} value={p.tension} onChange={(x) => set('tension', x)} />
        <Slider spec={spec('length')} value={p.length} onChange={(x) => set('length', x)} />
        <Btn tone='primary' disabled={!resonant} onClick={() => obs.add({ p: nearest, T: p.tension, p2T: nearest * nearest * p.tension, l: p.length })}>Record loops (steady pattern)</Btn>
        <ObsTable columns={[{ key: 'p', label: 'loops p', digits: 0 }, { key: 'T', label: 'T (N)', digits: 3 }, { key: 'p2T', label: 'p²T', digits: 3 }, { key: 'l', label: 'l (m)', digits: 3 }]} rows={obs.rows} onClear={obs.clear} file='melde' />
        <Note>Motion is shown slowed down (stroboscope); the envelope and loop count are calculated at the real frequency.</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Wave speed √(T/μ)' value={v} unit='m/s' />
        <Readout label='String vibrates at' value={fs} unit='Hz' />
        <Readout label='Loops (2lf/v)' value={loops} strong hint={resonant ? 'Steady, large loops' : 'Between resonances: small, unsteady'} />
        <Readout label='Resonance amplification' value={peak} />
        {obs.rows.length > 0 && <Readout label='Fork frequency from p and T' value={(obs.rows[obs.rows.length - 1].p / (2 * obs.rows[obs.rows.length - 1].l)) * Math.sqrt(obs.rows[obs.rows.length - 1].T / mu) * (arr === 'transverse' ? 1 : 2)} unit='Hz' strong />}
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>Clear loops appear only at particular tensions; p²T stays constant.</li><li>For the same tension the longitudinal arrangement gives half as many loops.</li></ul>}
    />
  )
}

function Sonometer() {
  const { p, set, spec } = useParams()
  const [wire, setWire] = useState<StringWireId>('steel')
  const mu = STRING_WIRES[wire].mu
  const l = p.length / 100
  const f1 = stringFreq(1, l, p.tension, mu)
  const fw = STRING_WIRES[wire].magnetic ? 2 * p.fac : p.fac
  const Q = 150
  const r = fw / f1
  const amp = 1 / Math.sqrt((1 - r * r) ** 2 + (r / Q) ** 2) // single-mode resonance, relative to the static deflection
  const riderOff = amp > 40
  const env = useMemo(() => (u: number) => Math.sin(Math.PI * u), [])
  const obs = useObservations<{ T: number; l: number; l2: number }>()
  const fit = useMemo(() => linfit(obs.rows.map((o) => [o.T, o.l2] as [number, number])), [obs.rows])
  const fMeas = fit && fit.m > 0 ? 1 / (2 * Math.sqrt(mu * fit.m)) : null
  return (
    <SimLayout
      camera={{ position: [0, 1.2, 2.6], target: [0, 0.4, 0] }}
      scene={<group>
        <mesh position={[0, 0.18, 0]}><boxGeometry args={[2.6, 0.3, 0.4]} /><meshStandardMaterial color='#a16207' /></mesh>
        {[-l, l].map((x, i) => <mesh key={i} position={[x * 1.2, 0.38, 0]}><boxGeometry args={[0.03, 0.1, 0.12]} /><meshStandardMaterial color='#f5f5f4' /></mesh>)}
        <mesh position={[0, 0.43, 0]}><boxGeometry args={[2.6, 0.004, 0.004]} /><meshBasicMaterial color='#475569' /></mesh>
        <group position={[0, 0.43, 0]}><StringLine x0={-l * 1.2} len={2 * l * 1.2} env={env} scale={Math.min(0.06, amp * 0.0012)} /></group>
        {!riderOff && <mesh position={[0, 0.45 + Math.min(0.06, amp * 0.0012) * 0.2, 0]} rotation={[0, 0, Math.PI / 4]}><boxGeometry args={[0.03, 0.03, 0.01]} /><meshStandardMaterial color='#fef3c7' /></mesh>}
        {riderOff && <mesh position={[0.15, 0.36, 0.25]} rotation={[0.4, 0.2, 1.2]}><boxGeometry args={[0.03, 0.03, 0.01]} /><meshStandardMaterial color='#fef3c7' /></mesh>}
        <mesh position={[0, 0.36, 0]}><boxGeometry args={[0.12, 0.08, 0.12]} /><meshStandardMaterial color='#475569' /></mesh>
        <Label position={[0, 0.25, 0.3]} small always>{STRING_WIRES[wire].magnetic ? 'electromagnet (AC)' : 'magnet; AC through wire'}</Label>
        <mesh position={[1.4, -0.2, 0]}><cylinderGeometry args={[0.06, 0.06, 0.25, 16]} /><meshStandardMaterial color='#334155' /></mesh>
        <Label position={[1.55, -0.2, 0]} small always>{(p.tension / 9.81).toFixed(2)} kg</Label>
      </group>}
      graph={<Graph title='l² against tension (resonance readings)' xLabel='T (N)' yLabel='l² (m²)' series={[{ label: 'Readings', color: '#dc2626', dots: true, width: 0, points: obs.rows.map((o) => [o.T, o.l2] as [number, number]) }, ...(fit ? [{ label: 'fit', color: '#2563eb', dashed: true, points: [[0, fit.c], [80, fit.c + 80 * fit.m]] as [number, number][] }] : [])]} height={150} />}
      controls={<div className='space-y-3'>
        <Select label='Wire' value={wire} onChange={(w) => { setWire(w); obs.clear() }} options={(['steel', 'brass', 'copper'] as StringWireId[]).map((k) => ({ value: k, label: STRING_WIRES[k].name }))} />
        <Slider spec={spec('fac')} value={p.fac} onChange={(x) => set('fac', x)} label='Mains frequency (unknown in the real experiment)' />
        <Slider spec={spec('tension')} value={p.tension} onChange={(x) => set('tension', x)} />
        <Slider spec={spec('length')} value={p.length} onChange={(x) => set('length', x)} />
        <Btn tone='primary' disabled={!riderOff} onClick={() => obs.add({ T: p.tension, l, l2: l * l })}>Record resonance (rider thrown)</Btn>
        <ObsTable columns={[{ key: 'T', label: 'T (N)', digits: 2 }, { key: 'l', label: 'l (m)', digits: 4 }]} rows={obs.rows} onClear={obs.clear} file='sonometer' />
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Wire fundamental (1/2l)√(T/μ)' value={f1} unit='Hz' />
        <Readout label='Driving frequency on the wire' value={fw} unit='Hz' />
        <Readout label='Relative amplitude' value={amp} strong />
        <Readout label='Paper rider' value={riderOff ? 'Thrown off: resonance' : 'Resting'} />
        <Readout label='Mains frequency from l² vs T slope' value={fMeas !== null ? (STRING_WIRES[wire].magnetic ? fMeas / 2 : fMeas) : null} unit='Hz' strong />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>A steel wire over an electromagnet is pulled twice per cycle, so it resonates at twice the mains frequency.</li><li>Resonance is sharp: a change of a few millimetres in l loses it.</li></ul>}
    />
  )
}
