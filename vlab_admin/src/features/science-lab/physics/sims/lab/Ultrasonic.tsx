/** Ultrasonic interferometer: the crystal current dips each time the reflector moves λ/2, giving v = fλ in the liquid. */
import { useMemo, useRef, useState } from 'react'
import { SimLayout } from '../../../engine/Shell'
import { Graph } from '../../../engine/Graph'
import { Btn, Note, Readout, Select, Slider, Toggle } from '../../../engine/ui'
import { useOnReset, useParams, useSimFrame } from '../../../engine/core'
import { Bench, Label } from '../../../engine/three'
import { Meter3D, ObsTable, useObservations } from '../../instruments'
import { ULTRA_LIQUIDS, adiabaticCompressibility, ultraCurrent, ultraSpeed, type UltraId } from '../../science/waveslab'
import { linfit } from '../../science/heatlab'

const ATT = 40 // 1/m: amplitude attenuation of the standing wave in the cell

export default function Ultrasonic() {
  const { p, set, spec } = useParams()
  const [liq, setLiq] = useState<UltraId>('water')
  const [motor, setMotor] = useState(false)
  const v = ultraSpeed(liq, p.T)
  const f = p.freq * 1e6
  const lam = v / f
  const d = p.dist / 1000
  const I = ultraCurrent(d, lam, ATT)
  // Readings the student has passed over while turning the micrometer: the trace on the graph.
  const trace = useRef<[number, number][]>([])
  const [, bump] = useState(0)
  const pushPoint = (dmm: number) => {
    const t = trace.current
    if (t.length && Math.abs(t[t.length - 1][0] - dmm) < 0.0005) return
    t.push([dmm, ultraCurrent(dmm / 1000, lam, ATT)])
    if (t.length > 4000) t.shift()
  }
  pushPoint(p.dist)
  const resetTrace = () => { trace.current = []; bump((x) => x + 1) }
  useOnReset(() => { resetTrace(); setMotor(false) })
  // Motor drive turns the micrometer at 0.05 mm/s of simulated time.
  const acc = useRef(0)
  useSimFrame((dt) => {
    if (!motor) return
    acc.current += dt * 0.05
    if (acc.current >= 0.002) { const nd = Math.min(spec('dist').max, +(p.dist + acc.current).toFixed(4)); acc.current = 0; set('dist', nd); if (nd >= spec('dist').max) setMotor(false) }
  })
  const obs = useObservations<{ n: number; d: number; I: number }>()
  const fit = useMemo(() => linfit(obs.rows.map((r) => [r.n, r.d] as [number, number])), [obs.rows])
  const lamMeas = fit && obs.rows.length >= 2 ? (2 * fit.m) / 1000 : null // slope is mm per dip = λ/2
  const vMeas = lamMeas !== null ? lamMeas * f : null
  const rho = ULTRA_LIQUIDS[liq].rho
  const H = 0.6
  return (
    <SimLayout
      camera={{ position: [0, 1.2, 2.4], target: [0, 0.55, 0] }}
      scene={<group>
        <Bench width={3} depth={1.4} />
        {/* Cell with liquid, crystal at the base and a reflector plate on a micrometer screw. */}
        <mesh position={[-0.4, 0.06 + H / 2, 0]}><cylinderGeometry args={[0.22, 0.22, H, 40, 1, true]} /><meshPhysicalMaterial color='#cbd5e1' metalness={0.6} roughness={0.3} transparent opacity={0.35} side={2} depthWrite={false} /></mesh>
        <mesh position={[-0.4, 0.06 + (H * 0.85) / 2, 0]}><cylinderGeometry args={[0.21, 0.21, H * 0.85, 40]} /><meshPhysicalMaterial color={liq === 'glycerol' ? '#fef9c3' : '#bae6fd'} transparent opacity={0.45} depthWrite={false} /></mesh>
        <mesh position={[-0.4, 0.075, 0]}><cylinderGeometry args={[0.16, 0.16, 0.02, 32]} /><meshStandardMaterial color='#fbbf24' metalness={0.7} /></mesh>
        <Label position={[-0.75, 0.08, 0.2]} small always>quartz crystal {p.freq} MHz</Label>
        <mesh position={[-0.4, 0.1 + d * 25, 0]}><cylinderGeometry args={[0.17, 0.17, 0.015, 32]} /><meshStandardMaterial color='#94a3b8' metalness={0.9} /></mesh>
        <mesh position={[-0.4, 0.1 + d * 25 + 0.45, 0]}><cylinderGeometry args={[0.012, 0.012, 0.9, 12]} /><meshStandardMaterial color='#a1a1aa' metalness={0.9} /></mesh>
        <mesh position={[-0.4, 0.06 + H + 0.12, 0]}><cylinderGeometry args={[0.06, 0.06, 0.18, 24]} /><meshStandardMaterial color='#475569' /></mesh>
        <Label position={[-0.4, 0.06 + H + 0.3, 0]} small always>micrometer {p.dist.toFixed(3)} mm</Label>
        <mesh position={[0.6, 0.3, 0]}><boxGeometry args={[0.8, 0.45, 0.5]} /><meshStandardMaterial color='#334155' /></mesh>
        <Meter3D position={[0.6, 0.4, 0.26]} label='crystal current' value={I} unit='µA' digits={3} />
      </group>}
      graph={<Graph title='Crystal current against reflector position' xLabel='d (mm)' yLabel='I (µA)' series={[{ label: 'scanned', color: '#2563eb', points: [...trace.current].sort((a, b) => a[0] - b[0]) }, { label: 'recorded dips', color: '#dc2626', dots: true, width: 0, points: obs.rows.map((r) => [r.d, r.I] as [number, number]) }]} markers={[{ x: p.dist, y: I }]} height={160} />}
      controls={<div className='space-y-3'>
        <Select label='Liquid' value={liq} onChange={(x) => { setLiq(x); resetTrace(); obs.clear() }} options={(Object.keys(ULTRA_LIQUIDS) as UltraId[]).map((k) => ({ value: k, label: ULTRA_LIQUIDS[k].name }))} />
        <Slider spec={spec('freq')} value={p.freq} onChange={(x) => { set('freq', x); resetTrace(); obs.clear() }} />
        <Slider spec={spec('T')} value={p.T} onChange={(x) => { set('T', x); resetTrace() }} />
        <Slider spec={spec('dist')} value={p.dist} onChange={(x) => set('dist', x)} />
        <Toggle label='Motor drive (0.05 mm/s while playing)' checked={motor} onChange={setMotor} />
        <Btn tone='primary' onClick={() => obs.add({ n: obs.rows.length, d: p.dist, I })}>Record this dip</Btn>
        <ObsTable columns={[{ key: 'n', label: 'dip n', digits: 0 }, { key: 'd', label: 'd (mm)', digits: 3 }, { key: 'I', label: 'I (µA)', digits: 2 }]} rows={obs.rows} onClear={obs.clear} file='ultrasonic' />
        <Note>Turn the micrometer slowly and record the position at each current minimum. Successive minima are λ/2 apart.</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Crystal current' value={I} unit='µA' strong />
        <Readout label='Wavelength from dips (2 × slope)' value={lamMeas !== null ? lamMeas * 1000 : null} unit='mm' />
        <Readout label='Velocity v = fλ' value={vMeas} unit='m/s' strong hint={`Reference at ${p.T} °C: ${v.toFixed(0)} m/s`} />
        <Readout label='Adiabatic compressibility 1/(ρv²)' value={vMeas !== null ? adiabaticCompressibility(vMeas, rho) * 1e10 : null} unit='×10⁻¹⁰ Pa⁻¹' />
        <Readout label='Acoustic impedance ρv' value={vMeas !== null ? (rho * vMeas) / 1e6 : null} unit='MRayl' />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>The current dips are equally spaced by λ/2; they become shallower with distance because of attenuation.</li><li>Doubling the crystal frequency halves the dip spacing; the velocity is unchanged.</li></ul>}
    />
  )
}
