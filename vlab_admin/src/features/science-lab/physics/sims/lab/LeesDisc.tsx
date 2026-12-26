/** Lee's disc: steady state with the specimen, then the cooling curve of the brass disc alone; k from Lee's formula. */
import { useRef, useState } from 'react'
import { SimLayout } from '../../../engine/Shell'
import { Graph } from '../../../engine/Graph'
import { Btn, Note, Readout, Segmented, Select, Slider } from '../../../engine/ui'
import { Series, substeps, useOnReset, useParams, useSimFrame, useTicker } from '../../../engine/core'
import { Label } from '../../../engine/three'
import { WARP3 } from '../../scene'
import { Thermometer3D } from '../../instruments'
import { BAD_CONDUCTORS, discLoss, leesK, type BadConductorId } from '../../science/heatlab'

const r = 0.055, hD = 0.01, RHO_BRASS = 8500, C_BRASS = 380
const MASS = RHO_BRASS * Math.PI * r * r * hD
const TA = 28

export default function LeesDisc() {
  const { p, set, spec } = useParams()
  useTicker(8)
  const [mat, setMat] = useState<BadConductorId>('cardboard')
  const [warp, setWarp] = useState('100')
  const [phase, setPhase] = useState<'steady' | 'cooling'>('steady')
  const k = BAD_CONDUCTORS[mat].k
  const d = p.d / 1000
  const st = useRef({ t: 0, T1: TA, T2: TA, steady: null as null | { T1: number; T2: number }, slope: null as null | number })
  const ser = useRef({ T1: new Series(2000), T2: new Series(2000), cool: new Series(2000) })
  const reset = () => { st.current = { t: 0, T1: TA, T2: TA, steady: null, slope: null }; ser.current.T1.clear(); ser.current.T2.clear(); ser.current.cool.clear(); setPhase('steady') }
  useOnReset(reset)
  useSimFrame((dt) => {
    const s = st.current
    const prev = s.T2
    substeps(dt * Number(warp), 0.5, (h) => {
      if (phase === 'steady') {
        s.T1 += ((99.5 - s.T1) / 20) * h // steam chamber reaches the steam temperature
        const q = (k * Math.PI * r * r * (s.T1 - s.T2)) / d
        s.T2 += ((q - discLoss(s.T2, TA, p.hc, r, hD, false)) / (MASS * C_BRASS)) * h
      } else {
        s.T2 += (-discLoss(s.T2, TA, p.hc, r, hD, true) / (MASS * C_BRASS)) * h
      }
      s.t += h
    })
    if (phase === 'steady') { ser.current.T1.push(s.t, s.T1); ser.current.T2.push(s.t, s.T2) }
    else {
      ser.current.cool.push(s.t, s.T2)
      // Slope of the cooling curve where it crosses the steady-state T₂ (the tangent a student draws).
      if (s.steady && s.slope === null && prev > s.steady.T2 && s.T2 <= s.steady.T2) {
        const pts = ser.current.cool.points.slice(-6)
        if (pts.length >= 2) s.slope = (pts[0][1] - pts[pts.length - 1][1]) / (pts[pts.length - 1][0] - pts[0][0])
      }
    }
  })
  const s = st.current
  const pts = ser.current.T2.points
  const rate = pts.length > 20 ? Math.abs(pts[pts.length - 1][1] - pts[pts.length - 20][1]) / Math.max(1e-6, pts[pts.length - 1][0] - pts[pts.length - 20][0]) : 1
  const isSteady = phase === 'steady' && s.t > 60 && rate < 2e-4
  const kMeas = s.steady && s.slope !== null ? leesK(MASS, C_BRASS, s.slope, d, r, hD, s.steady.T1, s.steady.T2) : null
  const colour = (T: number) => `hsl(${Math.max(0, 220 - (T - 20) * 2.6)}, 70%, 50%)`
  return (
    <SimLayout
      camera={{ position: [0.9, 1.3, 2.2], target: [0, 0.9, 0] }}
      scene={<group>
        <mesh position={[0, 0.02, 0]}><cylinderGeometry args={[0.5, 0.55, 0.04, 32]} /><meshStandardMaterial color='#334155' /></mesh>
        <mesh position={[-0.45, 0.8, 0]}><cylinderGeometry args={[0.02, 0.02, 1.6, 12]} /><meshStandardMaterial color='#94a3b8' metalness={0.8} /></mesh>
        <mesh position={[-0.22, 1.55, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.012, 0.012, 0.45, 8]} /><meshStandardMaterial color='#94a3b8' /></mesh>
        {[0, 2.1, 4.2].map((a) => <mesh key={a} position={[Math.cos(a) * 0.2, 1.3, Math.sin(a) * 0.2]}><cylinderGeometry args={[0.003, 0.003, 0.5, 4]} /><meshStandardMaterial color='#64748b' /></mesh>)}
        {phase === 'steady' && <>
          <mesh position={[0, 1.08, 0]}><cylinderGeometry args={[0.22, 0.22, 0.16, 40]} /><meshStandardMaterial color={colour(s.T1)} metalness={0.5} roughness={0.4} /></mesh>
          <mesh position={[0.3, 1.12, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.02, 0.02, 0.2, 10]} /><meshStandardMaterial color='#a1a1aa' /></mesh>
          <Label position={[0.45, 1.2, 0]} small always>steam in</Label>
          <mesh position={[0, 0.99, 0]}><cylinderGeometry args={[0.22, 0.22, Math.max(0.006, p.d * 0.006), 40]} /><meshStandardMaterial color='#a16207' /></mesh>
          <Thermometer3D position={[-0.1, 1.17, 0.16]} T={s.T1} min={0} max={110} height={0.5} />
        </>}
        <mesh position={[0, 0.94, 0]}><cylinderGeometry args={[0.22, 0.22, 0.08, 40]} /><meshStandardMaterial color={colour(s.T2)} metalness={0.8} roughness={0.3} /></mesh>
        <Thermometer3D position={[0.12, 0.94, 0.16]} T={s.T2} min={0} max={110} height={0.5} />
        <Label position={[0, 0.82, 0.28]} small always>brass disc</Label>
      </group>}
      graph={<div className='grid gap-2 md:grid-cols-2'>
        <Graph title='Heating to steady state' xLabel='t (s)' yLabel='T (°C)' series={[{ label: 'T₁ (steam chamber)', color: '#dc2626', points: ser.current.T1.points.slice() }, { label: 'T₂ (brass disc)', color: '#2563eb', points: ser.current.T2.points.slice() }]} height={150} />
        <Graph title='Cooling curve of the disc alone' xLabel='t (s)' yLabel='T (°C)' series={[{ label: 'T₂', color: '#2563eb', points: ser.current.cool.points.slice() }]} hlines={s.steady ? [{ y: s.steady.T2, label: 'steady T₂' }] : []} height={150} legend={false} />
      </div>}
      controls={<div className='space-y-3'>
        <Select label='Specimen' value={mat} onChange={(v) => { setMat(v); reset() }} options={(Object.keys(BAD_CONDUCTORS) as BadConductorId[]).map((x) => ({ value: x, label: BAD_CONDUCTORS[x].name }))} />
        <Slider spec={spec('d')} value={p.d} onChange={(v) => { set('d', v); reset() }} />
        <Slider spec={spec('hc')} value={p.hc} onChange={(v) => set('hc', v)} />
        <Segmented label='Time warp' value={warp} onChange={setWarp} options={WARP3} />
        {phase === 'steady' ? <Btn tone='primary' disabled={!isSteady} onClick={() => { s.steady = { T1: s.T1, T2: s.T2 }; s.T2 = s.T2 + 10; s.slope = null; ser.current.cool.clear(); setPhase('cooling') }}>Steady: remove specimen and heat disc 10 °C above T₂</Btn>
          : <Btn onClick={reset}>Start again</Btn>}
        <Note>{phase === 'steady' ? (isSteady ? 'Steady state reached: T₁ and T₂ are constant.' : 'Press Play and wait for T₂ to stop rising (use the time warp).') : 'The disc now cools with its top surface exposed. The slope is taken where the curve crosses the steady T₂.'}</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Elapsed' value={s.t} unit='s' digits={4} />
        <Readout label='T₁ (steam chamber)' value={s.T1} unit='°C' />
        <Readout label='T₂ (brass disc)' value={s.T2} unit='°C' strong />
        <Readout label='Disc mass m' value={MASS} unit='kg' />
        {s.steady && <Readout label='Steady T₁, T₂' value={`${s.steady.T1.toFixed(2)}, ${s.steady.T2.toFixed(2)} °C`} />}
        <Readout label='Cooling rate at T₂' value={s.slope} unit='K/s' />
        <Readout label='k from Lee formula' value={kMeas} unit='W/m·K' strong hint={`Specimen value ${k} W/m·K`} />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>At steady state the heat flowing through the specimen equals the heat lost by the brass disc.</li><li>A thicker specimen gives a larger T₁ − T₂ and a lower T₂.</li><li>The factor (r + 2h)/(2(r + h)) corrects for the top face, which is covered during the steady state but exposed while cooling.</li></ul>}
    />
  )
}
