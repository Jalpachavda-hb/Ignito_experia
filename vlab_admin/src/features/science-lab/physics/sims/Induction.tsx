/**
 * Electromagnetic induction: a magnet moving through a coil (Faraday and Lenz), an AC/DC generator,
 * a DC motor with back-EMF, and a transformer.
 */
import { useRef, useState } from 'react'
import { SimLayout } from '../../engine/Shell'
import { Graph } from '../../engine/Graph'
import { Note, Range, Readout, Segmented, Slider } from '../../engine/ui'
import { Series, substeps, useOnReset, useParams, useSim, useSimFrame, useTicker } from '../../engine/core'
import { Arrow, Label } from '../../engine/three'
import { MU0, dipoleEmf, dipoleFlux, generatorEmf, motorTorque, transformer } from '../science/em'

type Mode = 'magnet' | 'generator' | 'motor' | 'transformer'
const COIL_A = 0.03 // coil radius (m)
const COIL_R = 5 // coil + galvanometer resistance (Ω)

export default function Induction() {
  const [mode, setMode] = useState<Mode>('magnet')
  const { clock } = useSim()
  const mp = { modes: [{ value: 'magnet', label: 'Magnet and coil' }, { value: 'generator', label: 'Generator' }, { value: 'motor', label: 'DC motor' }, { value: 'transformer', label: 'Transformer' }], mode, onMode: (m: string) => { clock.reset(); setMode(m as Mode) } }
  if (mode === 'magnet') return <MagnetCoil {...mp} />
  if (mode === 'generator') return <Generator {...mp} />
  if (mode === 'motor') return <Motor {...mp} />
  return <Transformer {...mp} />
}
type MP = { modes: { value: string; label: string }[]; mode: Mode; onMode: (m: string) => void }

function MagnetCoil(mp: MP) {
  const { p, set, spec } = useParams()
  useTicker(15)
  // Magnet dipole moment from its surface field: m = 2π B r³ / μ₀ with r = 1 cm.
  const m = (2 * Math.PI * p.field * 1e-6) / MU0
  const s = useRef({ z: -0.25, dir: 1, t: 0, emf: 0 })
  const emfS = useRef(new Series(800)), fluxS = useRef(new Series(800))
  useOnReset(() => { s.current = { z: -0.25, dir: 1, t: 0, emf: 0 }; emfS.current.clear(); fluxS.current.clear() })
  useSimFrame((dt) => substeps(dt, 0.001, (h) => {
    const x = s.current
    x.z += x.dir * p.speed * h
    if (x.z > 0.25) { x.z = 0.25; x.dir = -1 } else if (x.z < -0.25) { x.z = -0.25; x.dir = 1 }
    x.emf = dipoleEmf(p.turns, m, COIL_A, x.z, x.dir * p.speed)
    x.t += h
    if (Math.round(x.t / h) % 8 === 0) { emfS.current.push(x.t, x.emf * 1000); fluxS.current.push(x.t, p.turns * dipoleFlux(m, COIL_A, x.z) * 1e6) }
  }))
  const x = s.current
  const I = x.emf / COIL_R
  const approaching = x.z * x.dir < 0
  const SC = 8
  const coilVis = Math.min(30, Math.round(p.turns / 20) + 4)
  return (
    <SimLayout
      {...mp}
      camera={{ position: [0, 1.5, 5], target: [0, 0, 0] }}
      scene={<group>
        {Array.from({ length: coilVis }, (_, i) => <mesh key={i} position={[(-0.04 + (0.08 * i) / coilVis) * SC, 0, 0]} rotation={[0, Math.PI / 2, 0]}><torusGeometry args={[COIL_A * SC, 0.02, 6, 32]} /><meshStandardMaterial color='#b45309' metalness={0.6} /></mesh>)}
        <group position={[x.z * SC, 0, 0]}>
          <mesh position={[0.25, 0, 0]}><boxGeometry args={[0.5, 0.16, 0.16]} /><meshStandardMaterial color='#dc2626' /></mesh>
          <mesh position={[-0.25, 0, 0]}><boxGeometry args={[0.5, 0.16, 0.16]} /><meshStandardMaterial color='#2563eb' /></mesh>
          <Label position={[0.25, 0.2, 0]} small always>N</Label><Label position={[-0.25, 0.2, 0]} small always>S</Label>
        </group>
        <group position={[0, -1.1, 0]}>
          <mesh><cylinderGeometry args={[0.45, 0.45, 0.06, 32]} /><meshStandardMaterial color='#f8fafc' /></mesh>
          <mesh position={[0, 0.04, 0]} rotation={[0, -Math.max(-1.3, Math.min(1.3, I * 400)), 0]}><boxGeometry args={[0.02, 0.01, 0.4]} /><meshStandardMaterial color='#dc2626' /></mesh>
          <Label position={[0, 0.25, 0.4]} small always>galvanometer</Label>
        </group>
        {Math.abs(x.emf) > 1e-5 && <Arrow from={[0, 0.6, 0]} vec={[approaching ? -1 : 1, 0, 0]} scale={0.4} color='#16a34a' label={approaching ? 'coil repels (opposes approach)' : 'coil attracts (opposes leaving)'} />}
      </group>}
      graph={<div className='grid gap-2 md:grid-cols-2'>
        <Graph title='Induced EMF' xLabel='t (s)' yLabel='ε (mV)' series={[{ label: 'ε', color: '#dc2626', points: emfS.current.points.slice() }]} height={140} legend={false} />
        <Graph title='Flux linkage NΦ' xLabel='t (s)' yLabel='NΦ (µWb)' series={[{ label: 'NΦ', color: '#2563eb', points: fluxS.current.points.slice() }]} height={140} legend={false} />
      </div>}
      controls={<div className='space-y-3'>
        <Slider spec={spec('turns')} value={p.turns} onChange={(v) => set('turns', v)} />
        <Slider spec={spec('speed')} value={p.speed} onChange={(v) => set('speed', v)} label='Magnet speed (m/s)' />
        <Slider spec={spec('field')} value={p.field} onChange={(v) => set('field', v)} label='Magnet strength (surface field)' />
        <Note>The magnet moves back and forth through the coil. Press Play.</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Magnet position' value={x.z * 100} unit='cm' />
        <Readout label='Flux linkage NΦ' value={p.turns * dipoleFlux(m, COIL_A, x.z) * 1e6} unit='µWb' />
        <Readout label='EMF ε = −N dΦ/dt' value={x.emf * 1000} unit='mV' strong />
        <Readout label='Current (5 Ω circuit)' value={I * 1000} unit='mA' />
        <Readout label='Magnet dipole moment' value={m} unit='A·m²' />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>An EMF is induced only while the flux is changing; a stationary magnet gives none.</li><li>The EMF reverses as the magnet passes through the centre, and is larger for a faster magnet or more turns.</li><li>Lenz's law: the induced current makes a field that opposes the change.</li></ul>}
    />
  )
}

function Generator(mp: MP) {
  const { p, set, spec } = useParams()
  useTicker(15)
  const [dc, setDc] = useState<'ac' | 'dc'>('ac')
  const A = 0.01 // m²
  const s = useRef({ th: 0, t: 0 })
  const ser = useRef(new Series(800))
  useOnReset(() => { s.current = { th: 0, t: 0 }; ser.current.clear() })
  const w = 2 * Math.PI * p.speed
  useSimFrame((dt) => { const x = s.current; x.th += w * dt; x.t += dt; const e = generatorEmf(p.turns, p.field, A, w, x.t); ser.current.push(x.t, dc === 'dc' ? Math.abs(e) : e) })
  const e = generatorEmf(p.turns, p.field, A, w, s.current.t)
  const peak = p.turns * p.field * A * w
  return (
    <SimLayout
      {...mp}
      camera={{ position: [2, 1.5, 4], target: [0, 0, 0] }}
      scene={<group>
        <mesh position={[-1.4, 0, 0]}><boxGeometry args={[0.5, 1.4, 0.8]} /><meshStandardMaterial color='#dc2626' /></mesh>
        <mesh position={[1.4, 0, 0]}><boxGeometry args={[0.5, 1.4, 0.8]} /><meshStandardMaterial color='#2563eb' /></mesh>
        <Label position={[-1.4, 0.9, 0]} always>N</Label><Label position={[1.4, 0.9, 0]} always>S</Label>
        <group rotation={[s.current.th, 0, 0]}>
          <mesh><boxGeometry args={[2, 0.9, 0.03]} /><meshStandardMaterial color='#b45309' wireframe /></mesh>
        </group>
        <mesh position={[0, 0, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.03, 0.03, 3.2, 8]} /><meshStandardMaterial color='#64748b' /></mesh>
        <Label position={[0, -1.1, 0]} measure always>ε = {e.toFixed(2)} V</Label>
      </group>}
      graph={<Graph title={dc === 'dc' ? 'Output with commutator (DC)' : 'Output with slip rings (AC)'} xLabel='t (s)' yLabel='ε (V)' series={[{ label: 'ε', color: '#dc2626', points: ser.current.points.slice() }]} hlines={[{ y: peak, label: 'peak' }]} height={150} legend={false} />}
      controls={<div className='space-y-3'>
        <Slider spec={spec('turns')} value={p.turns} onChange={(v) => set('turns', v)} />
        <Slider spec={spec('speed')} value={p.speed} onChange={(v) => set('speed', v)} label='Rotation rate (rev/s)' />
        <Slider spec={spec('field')} value={p.field} onChange={(v) => set('field', v)} />
        <Segmented label='Output connection' value={dc} onChange={setDc} options={[{ value: 'ac', label: 'Slip rings (AC)' }, { value: 'dc', label: 'Split-ring commutator (DC)' }]} />
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Peak EMF NBAω' value={peak} unit='V' strong />
        <Readout label='RMS EMF (AC)' value={peak / Math.SQRT2} unit='V' />
        <Readout label='Frequency' value={p.speed} unit='Hz' />
        <Readout label='Coil angle' value={((s.current.th * 180) / Math.PI) % 360} unit='°' />
        <Readout label='Coil area' value={A * 1e4} unit='cm²' />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>The EMF is greatest when the coil plane is parallel to the field (the flux is changing fastest) and zero when it is perpendicular.</li><li>Doubling the speed doubles both the peak EMF and the frequency.</li></ul>}
    />
  )
}

function Motor(mp: MP) {
  const { p, set, spec } = useParams()
  useTicker(15)
  const [V, setV] = useState(6)
  const [load, setLoad] = useState(0.002)
  const A = 0.004, R = 2, J = 2e-4, fr = 1e-4
  const s = useRef({ th: 0.3, w: 0, I: 0, tau: 0 })
  const ser = useRef(new Series(800)); const t = useRef(0)
  useOnReset(() => { s.current = { th: 0.3, w: 0, I: 0, tau: 0 }; ser.current.clear(); t.current = 0 })
  useSimFrame((dt) => substeps(dt, 0.0005, (h) => {
    const x = s.current
    const k = p.turns * p.field * A
    const back = k * x.w * Math.abs(Math.sin(x.th))
    x.I = Math.max(0, (V - back) / R)
    x.tau = motorTorque(p.turns, p.field, x.I, A, x.th)
    const net = x.tau - fr * x.w - (x.w > 1e-3 ? load : Math.min(load, x.tau))
    x.w = Math.max(0, x.w + (net / J) * h); x.th += x.w * h; t.current += h
    if (Math.round(t.current / h) % 40 === 0) ser.current.push(t.current, x.w * 60 / (2 * Math.PI))
  }))
  const x = s.current
  return (
    <SimLayout
      {...mp}
      camera={{ position: [2, 1.5, 4], target: [0, 0, 0] }}
      scene={<group>
        <mesh position={[-1.4, 0, 0]}><boxGeometry args={[0.5, 1.4, 0.8]} /><meshStandardMaterial color='#dc2626' /></mesh>
        <mesh position={[1.4, 0, 0]}><boxGeometry args={[0.5, 1.4, 0.8]} /><meshStandardMaterial color='#2563eb' /></mesh>
        <group rotation={[x.th, 0, 0]}><mesh><boxGeometry args={[2, 0.9, 0.03]} /><meshStandardMaterial color='#b45309' wireframe /></mesh>
          {x.I > 0 && <><Arrow from={[0.9, 0.45, 0]} vec={[0, 0, 1]} scale={0.5} color='#16a34a' label='F' /><Arrow from={[-0.9, -0.45, 0]} vec={[0, 0, -1]} scale={0.5} color='#16a34a' label='F' /></>}
        </group>
        <mesh rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.03, 0.03, 3.2, 8]} /><meshStandardMaterial color='#64748b' /></mesh>
      </group>}
      graph={<Graph title='Speed' xLabel='t (s)' yLabel='rpm' series={[{ label: 'rpm', color: '#0d9488', points: ser.current.points.slice() }]} height={140} legend={false} />}
      controls={<div className='space-y-3'>
        <Range label='Supply voltage (V)' value={V} min={0} max={12} step={0.5} onChange={setV} />
        <Slider spec={spec('turns')} value={p.turns} onChange={(v) => set('turns', v)} />
        <Slider spec={spec('field')} value={p.field} onChange={(v) => set('field', v)} />
        <Range label='Load torque (mN·m)' value={load * 1000} min={0} max={20} step={0.5} onChange={(v) => setLoad(v / 1000)} />
        <Note>The commutator reverses the current every half turn, so the torque always turns the coil the same way.</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Speed' value={(x.w * 60) / (2 * Math.PI)} unit='rpm' strong />
        <Readout label='Current' value={x.I} unit='A' />
        <Readout label='Back-EMF' value={p.turns * p.field * A * x.w * Math.abs(Math.sin(x.th))} unit='V' />
        <Readout label='Torque NBIA|sin θ|' value={x.tau * 1000} unit='mN·m' />
        <Readout label='Stall current V/R' value={V / R} unit='A' />
        <Readout label='Force on one side F = NBIL' value={p.turns * p.field * x.I * 0.2} unit='N' />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>As the motor speeds up, its back-EMF rises and the current falls.</li><li>Fleming's left-hand rule gives the force on each side of the coil.</li></ul>}
    />
  )
}

function Transformer(mp: MP) {
  const { p, set, spec } = useParams()
  const [RL, setRL] = useState(100)
  const tr = transformer(p.voltage, p.np, p.ns, RL)
  const t = useRef(0)
  useTicker(20)
  useSimFrame((dt) => { t.current += dt })
  const flux = Math.sin(2 * Math.PI * 0.5 * t.current)
  const turnsVis = (n: number) => Math.max(3, Math.min(30, Math.round(n / 60)))
  return (
    <SimLayout
      {...mp}
      camera={{ position: [0, 1, 5], target: [0, 0, 0] }}
      scene={<group>
        <mesh position={[0, 1, 0]}><boxGeometry args={[2.6, 0.3, 0.3]} /><meshStandardMaterial color='#71717a' emissive='#f59e0b' emissiveIntensity={Math.abs(flux) * 0.25} /></mesh>
        <mesh position={[0, -1, 0]}><boxGeometry args={[2.6, 0.3, 0.3]} /><meshStandardMaterial color='#71717a' emissive='#f59e0b' emissiveIntensity={Math.abs(flux) * 0.25} /></mesh>
        <mesh position={[-1.15, 0, 0]}><boxGeometry args={[0.3, 2.3, 0.3]} /><meshStandardMaterial color='#71717a' /></mesh>
        <mesh position={[1.15, 0, 0]}><boxGeometry args={[0.3, 2.3, 0.3]} /><meshStandardMaterial color='#71717a' /></mesh>
        {Array.from({ length: turnsVis(p.np) }, (_, i) => <mesh key={`p${i}`} position={[-1.15, -0.8 + (1.6 * i) / turnsVis(p.np), 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.26, 0.025, 6, 20]} /><meshStandardMaterial color='#b45309' /></mesh>)}
        {Array.from({ length: turnsVis(p.ns) }, (_, i) => <mesh key={`s${i}`} position={[1.15, -0.8 + (1.6 * i) / turnsVis(p.ns), 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.26, 0.025, 6, 20]} /><meshStandardMaterial color='#0f766e' /></mesh>)}
        <Label position={[-1.6, 1.4, 0]} always>Primary {p.np} turns · {p.voltage} V</Label>
        <Label position={[1.6, 1.4, 0]} always>Secondary {p.ns} turns · {tr.Vs.toFixed(1)} V</Label>
      </group>}
      controls={<div className='space-y-3'>
        <Slider spec={spec('voltage')} value={p.voltage} onChange={(v) => set('voltage', v)} label='Primary AC voltage (rms)' />
        <Slider spec={spec('np')} value={p.np} onChange={(v) => set('np', v)} />
        <Slider spec={spec('ns')} value={p.ns} onChange={(v) => set('ns', v)} />
        <Range label='Load resistance (Ω)' value={RL} min={1} max={1000} step={1} onChange={setRL} />
        <Note>Ideal transformer: no resistance or flux losses, so the power in equals the power out.</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Type' value={p.ns > p.np ? 'Step-up' : p.ns < p.np ? 'Step-down' : 'Isolation (1 : 1)'} strong />
        <Readout label='Turns ratio Ns/Np' value={p.ns / p.np} />
        <Readout label='Secondary voltage Vs = Vp·Ns/Np' value={tr.Vs} unit='V' strong />
        <Readout label='Secondary current' value={tr.Is} unit='A' />
        <Readout label='Primary current Ip = Is·Ns/Np' value={tr.Ip} unit='A' />
        <Readout label='Power in = power out' value={tr.P} unit='W' />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>The alternating primary current makes a changing flux in the iron core, which induces the secondary EMF.</li><li>A transformer only works with AC: steady DC gives no changing flux.</li><li>Stepping up the voltage steps down the current, which is why power lines use high voltage.</li></ul>}
    />
  )
}
