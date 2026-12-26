/**
 * Colpitts and Hartley LC oscillators. After switch-on the amplitude grows from the noise floor at
 * σ = (ω/2Q)(A/A_needed − 1) and settles where the amplifier saturates. Time runs in slow motion so the build-up is visible.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { SimLayout } from '../../../engine/Shell'
import { Graph } from '../../../engine/Graph'
import { Btn, Range, Readout, Segmented, Select, Slider } from '../../../engine/ui'
import { useOnReset, useParams, useSimFrame, useTicker } from '../../../engine/core'
import { Bench, Label } from '../../../engine/three'
import { Meter3D, Scope3D } from '../../instruments'
import { colpitts, hartley, oscEnvelope } from '../../science/waveslab'

const Q = 40
const VSAT = 4 // V: supply-limited peak amplitude at very large excess gain

type Kind = 'colpitts' | 'hartley'
export default function LCOscillators({ initialMode }: { initialMode?: string }) {
  const { p, set, spec } = useParams()
  useTicker(20)
  const [kind, setKind] = useState<Kind>(initialMode === 'hartley' ? 'hartley' : 'colpitts')
  const [kc, setKc] = useState(0.5) // coupling coefficient of the tapped Hartley coil
  const [slow, setSlow] = useState(1e-3)
  const L1 = p.L * 1e-3, L2 = p.L2 * 1e-3, C1 = p.C1 * 1e-9, C2 = p.C2 * 1e-9
  const M = kc * Math.sqrt(L1 * L2)
  const osc = kind === 'colpitts' ? colpitts(L1, C1, C2) : hartley(L1, L2, M, C1)
  const f = osc.f, w = 2 * Math.PI * f
  // Van der Pol-like saturation: the steady amplitude grows with the excess loop gain.
  const Amax = p.gain > osc.gainNeeded ? VSAT * Math.sqrt(1 - osc.gainNeeded / p.gain) : 0
  const tS = useRef(0)
  const restart = () => { tS.current = 0 }
  useEffect(restart, [kind, kc, p.L, p.L2, p.C1, p.C2, p.gain])
  useOnReset(restart)
  useSimFrame((dt) => { tS.current += dt * slow })
  const t = tS.current
  const env = (tt: number) => (Amax > 0 ? oscEnvelope(tt, f, Q, p.gain, osc.gainNeeded, Amax, 1e-3) : 1e-3 * Math.exp(((w / (2 * Q)) * (p.gain / osc.gainNeeded - 1)) * tt))
  const A = env(t)
  // Scope: about four periods on screen, 1–2–5 time base.
  const tDiv = useMemo(() => { const raw = (4 / f) / 10; const e = 10 ** Math.floor(Math.log10(raw)); const m = raw / e; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * e }, [f])
  const vDiv = Math.max(1e-3, [0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2].find((x) => 4 * x >= Math.max(A, VSAT) * 1.05) ?? 2)
  const screen: [number, number][] = []
  const t0 = Math.max(0, t - 10 * tDiv)
  for (let i = 0; i <= 500; i++) { const tt = t0 + (i / 500) * 10 * tDiv; screen.push([tt - t0, env(tt) * Math.sin(w * tt)]) }
  // Frequency counter: counts rising zero crossings of the displayed waveform.
  let first = -1, last = -1, n = 0
  for (let i = 1; i < screen.length; i++) if (screen[i - 1][1] < 0 && screen[i][1] >= 0) { const x = screen[i - 1][0] + (screen[i][0] - screen[i - 1][0]) * (-screen[i - 1][1] / (screen[i][1] - screen[i - 1][1])); if (first < 0) first = x; last = x; n++ }
  const fCount = n >= 2 && A > 1e-3 ? (n - 1) / (last - first) : null
  const envPts: [number, number][] = useMemo(() => { const out: [number, number][] = []; const T = Math.max(t, 1e-9); for (let i = 0; i <= 200; i++) { const tt = (i / 200) * T; out.push([tt * 1000, env(tt)]) } return out }, [Math.round(t * 1e6), f, p.gain, Amax]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <SimLayout
      camera={{ position: [0, 1.5, 3.0], target: [0.2, 0.6, 0] }}
      scene={<group>
        <Bench width={4} depth={1.6} />
        <mesh position={[-0.9, 0.06, 0.2]}><boxGeometry args={[1.5, 0.05, 0.9]} /><meshStandardMaterial color='#14532d' /></mesh>
        {/* Tank: one or two coils and capacitors. */}
        {(kind === 'colpitts' ? [0] : [0, 1]).map((i) => <mesh key={`L${i}`} position={[-1.3 + i * 0.35, 0.16, 0.2]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.1, 0.035, 12, 28]} /><meshStandardMaterial color='#b45309' metalness={0.7} /></mesh>)}
        {(kind === 'colpitts' ? [0, 1] : [0]).map((i) => <mesh key={`C${i}`} position={[-0.6 + i * 0.25, 0.15, 0.35]}><cylinderGeometry args={[0.05, 0.05, 0.14, 16]} /><meshStandardMaterial color='#2563eb' /></mesh>)}
        <mesh position={[-0.55, 0.13, 0]}><cylinderGeometry args={[0.06, 0.06, 0.1, 16, 1, false, 0, Math.PI]} /><meshStandardMaterial color='#111827' /></mesh>
        <Label position={[-0.9, 0.35, 0.6]} small always>{kind === 'colpitts' ? `L ${p.L} mH · C₁ ${p.C1} nF · C₂ ${p.C2} nF` : `L₁ ${p.L} mH · L₂ ${p.L2} mH · k ${kc} · C ${p.C1} nF`}</Label>
        <Scope3D position={[0.9, 0.95, -0.1]} traces={[{ points: screen, color: '#facc15' }]} tDiv={tDiv} vDiv={vDiv} label='tank voltage' />
        <Meter3D position={[0.9, 0.18, 0.5]} label='counter' value={fCount !== null ? fCount / 1000 : null} unit='kHz' digits={4} />
      </group>}
      graph={<Graph title='Build-up of the oscillation amplitude' xLabel='t (ms)' yLabel='amplitude (V)' series={[{ label: 'envelope', color: '#7c3aed', points: envPts }]} hlines={Amax > 0 ? [{ y: Amax, label: 'saturation' }] : []} height={150} legend={false} />}
      controls={<div className='space-y-3'>
        <Segmented label='Oscillator' value={kind} onChange={setKind} options={[{ value: 'colpitts', label: 'Colpitts' }, { value: 'hartley', label: 'Hartley' }]} />
        <Slider spec={spec('L')} value={p.L} onChange={(v) => set('L', v)} />
        {kind === 'hartley' && <Slider spec={spec('L2')} value={p.L2} onChange={(v) => set('L2', v)} />}
        {kind === 'hartley' && <Range label='Coil coupling k (M = k√L₁L₂)' value={kc} min={0} max={0.95} step={0.05} onChange={setKc} />}
        <Slider spec={spec('C1')} value={p.C1} onChange={(v) => set('C1', v)} label={kind === 'hartley' ? 'Tank capacitance C' : undefined} />
        {kind === 'colpitts' && <Slider spec={spec('C2')} value={p.C2} onChange={(v) => set('C2', v)} />}
        <Slider spec={spec('gain')} value={p.gain} onChange={(v) => set('gain', v)} />
        <Select label='Slow motion' value={String(slow)} onChange={(x) => setSlow(+x)} options={[{ value: '0.001', label: '1 000× slower' }, { value: '0.0001', label: '10 000× slower' }, { value: '0.00001', label: '100 000× slower' }]} />
        <Btn onClick={restart}>Switch on again</Btn>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Theoretical frequency' value={f / 1000} unit='kHz' />
        <Readout label='Counter (from waveform)' value={fCount !== null ? fCount / 1000 : null} unit='kHz' strong />
        <Readout label='Gain needed' value={osc.gainNeeded} hint={kind === 'colpitts' ? 'C₂/C₁' : '(L₁+M)/(L₂+M)'} />
        <Readout label='Loop gain margin A/A_needed' value={p.gain / osc.gainNeeded} strong hint={p.gain > osc.gainNeeded ? 'Oscillates' : 'Below threshold: oscillation dies'} />
        <Readout label='Amplitude now' value={A} unit='V' />
        <Readout label='Elapsed (circuit time)' value={t * 1000} unit='ms' />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>Raising C or L lowers the frequency as 1/√(LC).</li><li>The oscillation only builds up when the gain exceeds the feedback ratio; just above threshold it is slow and small.</li></ul>}
    />
  )
}
