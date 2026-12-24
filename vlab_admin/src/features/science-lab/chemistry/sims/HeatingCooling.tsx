/**
 * Heating and cooling. Phase mode integrates the sample's specific enthalpy (dh = ±P·dt / m), and
 * temperature/phase fractions follow from it, so plateaus are a consequence of energy conservation.
 * Decomposition mode heats a carbonate in a crucible (first-order rate above its onset).
 */
import { useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { SimLayout } from '../../engine/Shell'
import { formula, substeps, useOnReset, useParams, useSim, useSimFrame, useTicker } from '../../engine/core'
import { Note, Readout, Range, Segmented, Select, Slider } from '../../engine/ui'
import { Graph } from '../../engine/Graph'
import { Bench, Label, glassProps } from '../../engine/three'
import { DECOMPOSITIONS, SUBSTANCES, decompositionRate, enthalpyAt, stateFromEnthalpy, transitionTemperature, vapourPressure, type Substance } from '../science/phase'

const hash = (i: number, k: number) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x) }
type Mode = 'phase' | 'decomp'
const WARP = [{ value: '1', label: '1×' }, { value: '10', label: '10×' }, { value: '60', label: '60×' }]

export default function HeatingCooling() {
  const [mode, setMode] = useState<Mode>('phase')
  return mode === 'phase' ? <PhaseLab mode={mode} setMode={setMode} /> : <DecompLab mode={mode} setMode={setMode} />
}

const MODES = [{ value: 'phase', label: 'Phase changes' }, { value: 'decomp', label: 'Thermal decomposition' }]

function PhaseLab({ mode, setMode }: { mode: Mode; setMode: (m: Mode) => void }) {
  const { p, set, spec } = useParams()
  const { clock } = useSim()
  useTicker(8)
  const [subId, setSubId] = useState('water')
  const sub = SUBSTANCES.find((s) => s.id === subId)!
  const [startT, setStartT] = useState(-20)
  const [dir, setDir] = useState<'heat' | 'cool'>('heat')
  const [warp, setWarp] = useState('10')
  const h = useRef(enthalpyAt(sub, startT, p.pressure))
  const energy = useRef(0)
  const trace = useRef<[number, number][]>([])

  const restart = (s: Substance, T0: number) => { h.current = enthalpyAt(s, T0, p.pressure); energy.current = 0; trace.current = [] }
  useOnReset(() => restart(sub, startT))

  useSimFrame((dt, t) => {
    const w = Number(warp)
    substeps(dt * w, 0.5, (step) => {
      const dq = (dir === 'heat' ? 1 : -1) * p.power * step
      const next = h.current + dq / p.mass
      // Cooling stops at the reference state; heating stops once the sample is fully vapour at Tmax.
      if (next < 0) return
      if (stateFromEnthalpy(sub, next, p.pressure).T > sub.Tmax && dir === 'heat') return
      h.current = next
      energy.current += dq
    })
    const tr = trace.current
    const ts = t * w
    if (!tr.length || ts - tr[tr.length - 1][0] >= 0.5 * w) { tr.push([ts, stateFromEnthalpy(sub, h.current, p.pressure).T]); if (tr.length > 1500) tr.shift() }
  })

  const st = stateFromEnthalpy(sub, h.current, p.pressure)
  const Tb = transitionTemperature(sub, p.pressure)
  const vp = vapourPressure(sub, st.T)
  const pickSub = (id: string) => { const s = SUBSTANCES.find((x) => x.id === id)!; const T0 = Math.max(s.Tref + 1, Math.min(s.mp ?? s.bp, startT) - 10); setSubId(id); setStartT(T0); clock.reset(); restart(s, T0) }

  return (
    <SimLayout
      modes={MODES} mode={mode} onMode={(m) => setMode(m as Mode)}
      camera={{ position: [1.6, 1.5, 2.6], target: [0, 0.5, 0] }}
      scene={<PhaseScene sub={sub} st={st} heating={dir === 'heat' && clock.playing} cooling={dir === 'cool' && clock.playing} power={p.power} />}
      graph={<Graph title='Temperature against time' xLabel='Time (s, simulated)' yLabel='Temperature (°C)' series={[{ label: 'T', color: '#dc2626', points: trace.current.slice() }]} hlines={[...(sub.mp != null ? [{ y: sub.mp, label: `mp ${sub.mp} °C` }] : []), { y: Tb, label: `${sub.sublimes ? 'sublimation' : 'bp'} ${Tb.toFixed(1)} °C` }]} height={170} legend={false} />}
      controls={<div className='space-y-3'>
        <Select label='Substance' value={subId} onChange={pickSub} options={SUBSTANCES.map((s) => ({ value: s.id, label: s.name }))} />
        <Range label='Starting temperature (°C)' value={startT} min={sub.Tref + 1} max={sub.Tmax - 1} step={1} onChange={(v) => { setStartT(v); clock.reset(); restart(sub, v) }} />
        <Segmented label='Heater' value={dir} onChange={setDir} options={[{ value: 'heat', label: 'Heat' }, { value: 'cool', label: 'Cool' }]} />
        <Slider spec={spec('power')} value={p.power} onChange={(v) => set('power', v)} label={dir === 'heat' ? 'Heater power' : 'Cooling power'} />
        <Slider spec={spec('mass')} value={p.mass} onChange={(v) => { const T = st.T; set('mass', v); h.current = enthalpyAt(sub, T, p.pressure) }} />
        <Slider spec={spec('pressure')} value={p.pressure} onChange={(v) => set('pressure', v)} />
        <Segmented label='Time compression (graph shows simulated seconds)' value={warp} onChange={setWarp} options={WARP} />
        {sub.note && <Note>{sub.note}</Note>}
        <Note>The sample is insulated, so all heater energy goes into the sample (no heat loss to the room).</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Temperature' value={st.T} unit='°C' strong />
        <Readout label='Phase' value={st.phase} strong />
        <Readout label='Solid / liquid / gas' value={`${(st.solid * 100).toFixed(0)} % / ${(st.liquid * 100).toFixed(0)} % / ${(st.gas * 100).toFixed(0)} %`} />
        <Readout label='Energy supplied (net)' value={energy.current / 1000} unit='kJ' />
        <Readout label={`${sub.sublimes ? 'Sublimation' : 'Boiling'} point at ${p.pressure.toFixed(1)} kPa`} value={Tb} unit='°C' />
        <Readout label='Vapour pressure at T' value={vp} unit='kPa' hint={vp >= p.pressure ? 'Equals the surrounding pressure: boiling' : undefined} />
        <Readout label='Mass remaining in the container' value={p.mass * (1 - st.gas)} unit='g' />
        <Readout label='Latent heat of fusion' value={sub.Lf * p.mass / 1000} unit='kJ' />
        <Readout label='Latent heat of vaporisation' value={sub.Lv * p.mass / 1000} unit='kJ' />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'>
        {st.phase.includes('/') ? <li>The temperature is constant: the energy is changing the state, not the temperature.</li> : <li>One phase only, so the temperature changes at a rate of P / (m·c).</li>}
        {st.phase.startsWith('Boiling') && <li>Bubbles of vapour form throughout the liquid; the vapour pressure equals {p.pressure.toFixed(1)} kPa.</li>}
        {p.pressure < 101 && sub.id === 'water' && <li>At reduced pressure water boils below 100 °C (as on a mountain).</li>}
        {dir === 'cool' && st.phase.startsWith('Melting') && <li>Freezing releases latent heat, so the temperature holds until all the liquid has solidified.</li>}
      </ul>}
      liveEquations={<div className='font-mono text-[11px]'>Q = m·c·ΔT (one phase) · Q = m·L (phase change)</div>}
    />
  )
}

function PhaseScene({ sub, st, heating, cooling, power }: { sub: Substance; st: ReturnType<typeof stateFromEnthalpy>; heating: boolean; cooling: boolean; power: number }) {
  const bubbles = useRef<THREE.InstancedMesh>(null)
  const vapour = useRef<THREE.InstancedMesh>(null)
  const flame = useRef<THREE.Mesh>(null)
  const m4 = useMemo(() => new THREE.Matrix4(), [])
  const stRef = useRef(st); stRef.current = st
  const total = 1 - st.gas
  const liquidH = 0.9 * st.liquid
  const solidColor = sub.id === 'water' ? '#e0f2fe' : sub.id === 'co2' ? '#f1f5f9' : '#fafaf9'
  const liquidColor = sub.id === 'water' ? '#7dd3fc' : sub.id === 'ethanol' ? '#e0f2fe' : '#fef3c7'
  useFrame((state) => {
    const t = state.clock.elapsedTime
    const s = stRef.current
    const boiling = s.liquid > 0 && s.gas > 0 && heating
    if (bubbles.current) {
      for (let i = 0; i < 60; i++) {
        if (boiling && i < 60) { const y = ((hash(i, 1) + t * 0.8) % 1) * liquidH; m4.makeTranslation((hash(i, 2) - 0.5) * 0.7, 0.05 + y, (hash(i, 3) - 0.5) * 0.7) } else m4.makeScale(0, 0, 0)
        bubbles.current.setMatrixAt(i, m4)
      }
      bubbles.current.instanceMatrix.needsUpdate = true
    }
    if (vapour.current) {
      const active = (s.gas > 0 && s.gas < 1 && (heating || cooling)) || (s.liquid > 0 && s.gas === 0 && heating && s.T > (sub.bp - 40))
      const n = active ? 80 : 0
      for (let i = 0; i < 80; i++) {
        if (i < n) { const ph = (hash(i, 4) + t * 0.3 * (cooling ? -1 : 1) + 10) % 1; m4.makeTranslation((hash(i, 5) - 0.5) * 0.8 + Math.sin(t + i) * 0.06, 1.0 + ph * 0.9, (hash(i, 6) - 0.5) * 0.8) } else m4.makeScale(0, 0, 0)
        vapour.current.setMatrixAt(i, m4)
      }
      vapour.current.instanceMatrix.needsUpdate = true
    }
    if (flame.current) { const k = heating ? 0.6 + power / 600 : 0; flame.current.scale.set(k, k * (1 + 0.08 * Math.sin(t * 20)), k) }
  })
  const cubes = Math.round(st.solid * 9 * Math.max(0.2, total))
  return (
    <group>
      <Bench width={4} depth={2.4} y={-0.62} />
      <mesh position={[0, -0.35, 0]}><cylinderGeometry args={[0.08, 0.14, 0.5, 20]} /><meshStandardMaterial color='#475569' metalness={0.6} roughness={0.3} /></mesh>
      <mesh ref={flame} position={[0, -0.02, 0]}><coneGeometry args={[0.12, 0.35, 20]} /><meshBasicMaterial color='#60a5fa' transparent opacity={0.7} /></mesh>
      {cooling && <mesh position={[0, 0.4, 0]}><torusGeometry args={[0.6, 0.05, 10, 40]} /><meshStandardMaterial color='#38bdf8' emissive='#0ea5e9' emissiveIntensity={0.3} /></mesh>}
      <mesh position={[0, 0.15, 0]}><boxGeometry args={[1, 0.02, 1]} /><meshStandardMaterial color='#94a3b8' metalness={0.4} /></mesh>
      <group position={[0, 0.16, 0]}>
        <mesh position={[0, 0.55, 0]}><cylinderGeometry args={[0.45, 0.45, 1.1, 40, 1, true]} /><meshPhysicalMaterial {...glassProps} /></mesh>
        {liquidH > 0.005 && <mesh position={[0, liquidH / 2 + 0.01, 0]}><cylinderGeometry args={[0.43, 0.43, liquidH, 40]} /><meshStandardMaterial color={liquidColor} transparent opacity={0.6} depthWrite={false} /></mesh>}
        {Array.from({ length: cubes }, (_, i) => <mesh key={i} position={[((i % 3) - 1) * 0.22, 0.09 + Math.floor(i / 9) * 0.16 + (st.liquid > 0.05 ? liquidH * 0.6 : 0) * (i % 2), (Math.floor(i / 3) % 3 - 1) * 0.22]} rotation={[0, i, 0]} castShadow><boxGeometry args={[0.16, 0.16, 0.16]} /><meshPhysicalMaterial color={solidColor} roughness={0.15} transparent opacity={0.85} /></mesh>)}
        <instancedMesh ref={bubbles} args={[undefined, undefined, 60]}><sphereGeometry args={[0.025, 8, 6]} /><meshStandardMaterial color='#ffffff' transparent opacity={0.8} /></instancedMesh>
      </group>
      <instancedMesh ref={vapour} args={[undefined, undefined, 80]}><sphereGeometry args={[0.03, 6, 5]} /><meshStandardMaterial color='#e2e8f0' transparent opacity={0.5} /></instancedMesh>
      <mesh position={[0.25, 0.85, 0.1]} rotation={[0, 0, -0.1]}><cylinderGeometry args={[0.02, 0.02, 1.3, 10]} /><meshPhysicalMaterial {...glassProps} opacity={0.5} /></mesh>
      <Label position={[0.55, 1.55, 0]} measure always>{st.T.toFixed(1)} °C · {st.phase}</Label>
    </group>
  )
}

function DecompLab({ mode, setMode }: { mode: Mode; setMode: (m: Mode) => void }) {
  const { p, set, spec } = useParams()
  const { clock } = useSim()
  useTicker(8)
  const [id, setId] = useState<(typeof DECOMPOSITIONS)[number]['id']>('CuCO3')
  const d = DECOMPOSITIONS.find((x) => x.id === id)!
  const [warp, setWarp] = useState('10')
  // Crucible + sample: C ≈ 0.85 J/g·K × mass + 40 J/K (crucible); heat loss k(T − 20) with k = 0.55 W/K.
  const s = useRef({ T: 20, nR: p.mass / d.Mr, nP: 0, co2: 0 })
  const trace = useRef<{ T: [number, number][]; m: [number, number][] }>({ T: [], m: [] })
  const reset = () => { s.current = { T: 20, nR: p.mass / d.Mr, nP: 0, co2: 0 }; trace.current = { T: [], m: [] } }
  useOnReset(reset)
  useSimFrame((dt, t) => {
    const w = Number(warp)
    substeps(dt * w, 0.2, (h) => {
      const x = s.current
      const C = 0.85 * (x.nR * d.Mr + x.nP * d.Mp) + 40
      const k = decompositionRate(x.T, d.onset)
      const dn = Math.min(x.nR, x.nR * k * h)
      const absorbed = dn * d.dH * 1000
      x.T += (p.power * h - 0.55 * (x.T - 20) * h - absorbed) / C
      x.nR -= dn; x.nP += dn; x.co2 += dn
    })
    const ts = t * w
    const tr = trace.current
    if (!tr.T.length || ts - tr.T[tr.T.length - 1][0] >= 0.5 * w) {
      tr.T.push([ts, s.current.T]); tr.m.push([ts, s.current.nR * d.Mr + s.current.nP * d.Mp])
      if (tr.T.length > 1500) { tr.T.shift(); tr.m.shift() }
    }
  })
  const x = s.current
  const mass = x.nR * d.Mr + x.nP * d.Mp
  const frac = x.nP / (x.nR + x.nP || 1)
  const Tmax = 20 + p.power / 0.55
  return (
    <SimLayout
      modes={MODES} mode={mode} onMode={(m) => setMode(m as Mode)}
      camera={{ position: [1.4, 1.3, 2.2], target: [0.3, 0.3, 0] }}
      scene={<DecompScene from={d.from} to={d.to} frac={frac} T={x.T} co2={x.co2} heating={clock.playing && p.power > 0} rate={decompositionRate(x.T, d.onset) * x.nR} />}
      graph={<div className='grid gap-2 md:grid-cols-2'>
        <Graph title='Temperature' xLabel='Time (s)' yLabel='°C' series={[{ label: 'T', color: '#dc2626', points: trace.current.T.slice() }]} hlines={[{ y: d.onset, label: `onset ${d.onset} °C` }]} height={150} legend={false} />
        <Graph title='Mass of solid' xLabel='Time (s)' yLabel='g' series={[{ label: 'mass', color: '#0d9488', points: trace.current.m.slice() }]} hlines={[{ y: (p.mass / d.Mr) * d.Mp, label: 'complete' }]} height={150} legend={false} />
      </div>}
      controls={<div className='space-y-3'>
        <Select label='Compound' value={id} onChange={(v) => { setId(v); clock.reset(); s.current = { T: 20, nR: p.mass / DECOMPOSITIONS.find((q) => q.id === v)!.Mr, nP: 0, co2: 0 }; trace.current = { T: [], m: [] } }} options={DECOMPOSITIONS.map((q) => ({ value: q.id, label: q.reactant }))} />
        <Slider spec={spec('power')} value={p.power} onChange={(v) => set('power', v)} label='Burner power' />
        <Slider spec={spec('mass')} value={p.mass} onChange={(v) => { set('mass', v); clock.reset(); s.current = { T: 20, nR: v / d.Mr, nP: 0, co2: 0 }; trace.current = { T: [], m: [] } }} label='Sample mass (resets)' />
        <Segmented label='Time compression' value={warp} onChange={setWarp} options={WARP} />
        {Tmax < d.onset && <Note tone='warn'>At this power the crucible levels off near {Tmax.toFixed(0)} °C, which is below the {d.onset} °C onset, so no decomposition will occur.</Note>}
        <Note>{d.note}</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Equation' value={d.equation.replace(/(\D)(\d)/g, (_, a, b) => a + '₀₁₂₃₄₅₆₇₈₉'[b])} />
        <Readout label='Crucible temperature' value={x.T} unit='°C' strong />
        <Readout label='Decomposed' value={frac * 100} unit='%' strong />
        <Readout label='Mass of solid' value={mass} unit='g' />
        <Readout label='Mass lost (CO₂)' value={p.mass - mass} unit='g' />
        <Readout label='Expected final mass' value={(p.mass / d.Mr) * d.Mp} unit='g' />
        <Readout label='CO₂ released' value={x.co2 * 24.79} unit='L at 25 °C' />
        <Readout label='ΔH (endothermic)' value={d.dH} unit='kJ/mol' />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'>
        {x.T < d.onset ? <li>Below {d.onset} °C nothing happens; the solid only warms up.</li> : <li>The solid is decomposing, and {formula('CO2')} bubbles through the limewater.</li>}
        {x.co2 > 0.002 && <li>The limewater turns milky: Ca(OH)₂ + CO₂ → CaCO₃↓ + H₂O.</li>}
        {frac > 0.99 && <li>Decomposition is complete; the mass is now constant (heating to constant mass).</li>}
      </ul>}
    />
  )
}

function DecompScene({ from, to, frac, T, co2, heating, rate }: { from: string; to: string; frac: number; T: number; co2: number; heating: boolean; rate: number }) {
  const bubbles = useRef<THREE.InstancedMesh>(null)
  const m4 = useMemo(() => new THREE.Matrix4(), [])
  const rateRef = useRef(rate); rateRef.current = rate
  useFrame((state) => {
    const t = state.clock.elapsedTime
    if (!bubbles.current) return
    const n = rateRef.current > 1e-5 ? 30 : 0
    for (let i = 0; i < 30; i++) {
      if (i < n) m4.makeTranslation(1.2 + (hash(i, 1) - 0.5) * 0.12, 0.05 + ((hash(i, 2) + t * 0.7) % 1) * 0.5, (hash(i, 3) - 0.5) * 0.12)
      else m4.makeScale(0, 0, 0)
      bubbles.current.setMatrixAt(i, m4)
    }
    bubbles.current.instanceMatrix.needsUpdate = true
  })
  const colour = new THREE.Color(from).lerp(new THREE.Color(to), frac)
  const glow = Math.max(0, Math.min(1, (T - 500) / 500))
  const milky = Math.min(0.9, co2 * 40)
  return (
    <group>
      <Bench width={4} depth={2} y={-0.62} />
      <mesh position={[0, -0.35, 0]}><cylinderGeometry args={[0.08, 0.14, 0.5, 20]} /><meshStandardMaterial color='#475569' metalness={0.6} /></mesh>
      {heating && <mesh position={[0, -0.0, 0]}><coneGeometry args={[0.12, 0.35, 20]} /><meshBasicMaterial color='#60a5fa' transparent opacity={0.7} /></mesh>}
      <mesh position={[0, 0.3, 0]}><cylinderGeometry args={[0.3, 0.18, 0.35, 32, 1, true]} /><meshStandardMaterial color='#e7e5e4' side={THREE.DoubleSide} emissive='#f97316' emissiveIntensity={glow * 0.8} /></mesh>
      <mesh position={[0, 0.36, 0]}><cylinderGeometry args={[0.25, 0.2, 0.12, 32]} /><meshStandardMaterial color={colour} roughness={0.9} emissive='#fde68a' emissiveIntensity={glow} /></mesh>
      <mesh position={[0.65, 0.6, 0]} rotation={[0, 0, Math.PI / 2.4]}><cylinderGeometry args={[0.02, 0.02, 1.2, 8]} /><meshPhysicalMaterial {...glassProps} opacity={0.6} /></mesh>
      <mesh position={[1.2, 0.3, 0]}><cylinderGeometry args={[0.12, 0.12, 0.7, 24, 1, true]} /><meshPhysicalMaterial {...glassProps} /></mesh>
      <mesh position={[1.2, 0.25, 0]}><cylinderGeometry args={[0.11, 0.11, 0.5, 24]} /><meshStandardMaterial color={new THREE.Color('#e0f2fe').lerp(new THREE.Color('#f8fafc'), milky)} transparent opacity={0.5 + milky * 0.4} /></mesh>
      <instancedMesh ref={bubbles} args={[undefined, undefined, 30]}><sphereGeometry args={[0.015, 6, 5]} /><meshStandardMaterial color='#ffffff' /></instancedMesh>
      <Label position={[0, 0.8, 0]} measure always>{T.toFixed(0)} °C</Label>
      <Label position={[1.2, 0.85, 0]} small>Limewater</Label>
    </group>
  )
}
