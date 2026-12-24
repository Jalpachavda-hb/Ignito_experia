/**
 * Millikan oil drop. The drop moves at its slip-corrected Stokes terminal velocity plus Brownian jitter
 * (Einstein D = kT·C/(6πηr)). The student times the fall and rise between reticle lines; the charge comes from those times.
 */
import { useRef, useState } from 'react'
import { SimLayout } from '../../../engine/Shell'
import { Graph } from '../../../engine/Graph'
import { Btn, Note, Readout, Toggle, Slider } from '../../../engine/ui'
import { useOnReset, useParams, useSimFrame, useTicker } from '../../../engine/core'
import { Bench, Label } from '../../../engine/three'
import { ObsTable, useObservations } from '../../instruments'
import { AIR_ETA, K_BOLTZ, Q_E, millikanChargeCorrected, millikanCharge, millikanRadiusCorrected, millikanVelocity, rng } from '../../science/modernlab'

const VIEW = 3 // mm of field height
const LINES = [0.5, 1.5, 2.5] // reticle lines (mm from the bottom); timing between the outer pair = 2 mm
type Drop = { r: number; n: number; y: number }

export default function Millikan() {
  const { p, set, spec } = useParams()
  useTicker(20)
  const rand = useRef(rng(1234))
  const spray = (): Drop => ({ r: (0.45 + 0.8 * rand.current()) * 1e-6, n: 1 + Math.floor(rand.current() * 6), y: 2.7 })
  const drop = useRef<Drop>(spray())
  const [fieldOn, setFieldOn] = useState(false)
  const [sw, setSw] = useState<{ running: boolean; t0: number; t: number }>({ running: false, t0: 0, t: 0 })
  const simT = useRef(0)
  const [auto, setAuto] = useState(true)
  const cross = useRef<{ dir: 0 | 1 | -1; start: number | null }>({ dir: 0, start: null })
  const [times, setTimes] = useState<{ fall: number | null; rise: number | null }>({ fall: null, rise: null })
  const E = fieldOn ? p.voltage / (p.sep / 1000) : 0
  const v = millikanVelocity(drop.current.r, drop.current.n * Q_E, E) // m/s, upward positive
  const D = (K_BOLTZ * 296 * (1 + 8.2e-3 / (101325 * drop.current.r))) / (6 * Math.PI * AIR_ETA * drop.current.r)
  const gauss = () => { const u = Math.max(1e-12, rand.current()); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand.current()) }
  useSimFrame((dt) => {
    simT.current += dt
    const dr = drop.current
    const prev = dr.y
    dr.y += v * 1000 * dt + Math.sqrt(2 * D * dt) * 1000 * gauss()
    dr.y = Math.max(0, Math.min(VIEW, dr.y))
    // Automatic timing between the outer reticle lines (an optional aid; the stopwatch is always available).
    if (auto) {
      const [a, , b] = LINES
      if (prev > b && dr.y <= b) cross.current = { dir: -1, start: simT.current }
      if (prev < a && dr.y >= a) cross.current = { dir: 1, start: simT.current }
      const st0 = cross.current.start
      if (st0 !== null) {
        if (cross.current.dir === -1 && prev > a && dr.y <= a) { const t = simT.current - st0; setTimes((s) => ({ ...s, fall: t })); cross.current = { dir: 0, start: null } }
        if (cross.current.dir === 1 && prev < b && dr.y >= b) { const t = simT.current - st0; setTimes((s) => ({ ...s, rise: t })); cross.current = { dir: 0, start: null } }
      }
    }
    if (sw.running) setSw((s) => ({ ...s, t: simT.current - s.t0 }))
  })
  useOnReset(() => { drop.current = spray(); setTimes({ fall: null, rise: null }); setFieldOn(false) })
  const obs = useObservations<{ tf: number; tr: number; r: number; q: number; qe: number; qeRaw: number }>()
  const dist = (LINES[2] - LINES[0]) / 1000
  const addRow = () => {
    if (!times.fall || !times.rise) return
    const vf = dist / times.fall, vr = dist / times.rise
    const q = millikanChargeCorrected(vf, vr, p.voltage / (p.sep / 1000))
    obs.add({ tf: times.fall, tr: times.rise, r: millikanRadiusCorrected(vf) * 1e6, q: q / 1e-19, qe: q / Q_E, qeRaw: millikanCharge(vf, vr, p.voltage / (p.sep / 1000)) / Q_E })
  }
  // Best common divisor: the e that makes all charges closest to whole numbers (search 1.2–2.2 ×10⁻¹⁹ C).
  let eBest: number | null = null
  if (obs.rows.length >= 3) {
    let best = 1e9
    for (let e = 1.2; e <= 2.2; e += 0.0005) { let s = 0; for (const r of obs.rows) { const k = r.q / e; s += (k - Math.round(k)) ** 2 / Math.max(1, Math.round(k)) } if (s < best) { best = s; eBest = e } }
  }
  const balanceV = ((4 / 3) * Math.PI * drop.current.r ** 3 * (886 - 1.2) * 9.81 * (p.sep / 1000)) / (drop.current.n * Q_E)
  return (
    <SimLayout
      camera={{ position: [0.6, 1.0, 1.8], target: [0, 0.45, 0] }}
      overlay={<div className='space-y-1'>
        <svg width={150} height={170} className='rounded shadow-lg'>
          <rect width={150} height={170} fill='#020617' />
          {LINES.map((l, i) => <line key={l} x1={10} x2={140} y1={160 - (l / VIEW) * 150} y2={160 - (l / VIEW) * 150} stroke={i === 1 ? '#334155' : '#64748b'} strokeWidth={i === 1 ? 0.6 : 1} />)}
          <circle cx={75} cy={160 - (drop.current.y / VIEW) * 150} r={3} fill='#fef08a' />
        </svg>
        <div className='rounded bg-white/80 px-2 py-0.5 text-[10px] text-slate-700'>Microscope view (shown upright) · lines 1 mm apart</div>
      </div>}
      scene={<group>
        <Bench width={2.6} depth={1.4} />
        {[0, 1].map((i) => <mesh key={i} position={[0, 0.25 + i * (0.08 + p.sep * 0.01), 0]}><cylinderGeometry args={[0.2, 0.2, 0.02, 40]} /><meshStandardMaterial color='#a1a1aa' metalness={0.9} /></mesh>)}
        <mesh position={[0, 0.25 + (0.08 + p.sep * 0.01) / 2, 0]}><cylinderGeometry args={[0.2, 0.2, 0.08 + p.sep * 0.01, 40, 1, true]} /><meshPhysicalMaterial color='#e2e8f0' transparent opacity={0.2} side={2} depthWrite={false} /></mesh>
        <mesh position={[0.45, 0.32, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.04, 0.05, 0.4, 16]} /><meshStandardMaterial color='#1f2937' /></mesh>
        <Label position={[0.45, 0.45, 0]} small always>microscope</Label>
        <mesh position={[-0.45, 0.32, 0]}><sphereGeometry args={[0.06, 16, 12]} /><meshStandardMaterial color='#fef3c7' emissive='#fde68a' emissiveIntensity={1} /></mesh>
        <mesh position={[0, 0.7, 0]}><coneGeometry args={[0.05, 0.12, 16]} /><meshStandardMaterial color='#78716c' /></mesh>
        <Label position={[0, 0.82, 0]} small always>atomiser</Label>
        <Label position={[0.3, 0.12, 0.3]} small always>{fieldOn ? `E = ${(E / 1000).toFixed(0)} kV/m` : 'field off'}</Label>
      </group>}
      graph={<Graph title='Charges measured' xLabel='drop/reading #' yLabel='q (×10⁻¹⁹ C)' series={[{ label: 'q', color: '#dc2626', dots: true, width: 0, points: obs.rows.map((r, i) => [i + 1, r.q] as [number, number]) }]} hlines={eBest ? [1, 2, 3, 4, 5, 6, 7, 8].map((k) => ({ y: k * eBest!, label: `${k}e` })) : []} height={160} legend={false} />}
      controls={<div className='space-y-3'>
        <Slider spec={spec('voltage')} value={p.voltage} onChange={(x) => set('voltage', x)} />
        <Slider spec={spec('sep')} value={p.sep} onChange={(x) => set('sep', x)} />
        <Toggle label='Field on (drop rises)' checked={fieldOn} onChange={setFieldOn} />
        <Toggle label='Auto-time between the outer lines' checked={auto} onChange={setAuto} />
        <div className='flex flex-wrap gap-2'>
          <Btn onClick={() => setSw(sw.running ? { ...sw, running: false } : { running: true, t0: simT.current, t: 0 })}>{sw.running ? 'Stop' : 'Start'} stopwatch</Btn>
          <Btn disabled={sw.running || sw.t <= 0} onClick={() => setTimes((s) => ({ ...s, [fieldOn ? 'rise' : 'fall']: sw.t }))}>Use stopwatch as {fieldOn ? 'rise' : 'fall'} time</Btn>
        </div>
        <div className='flex flex-wrap gap-2'>
          <Btn tone='primary' disabled={!times.fall || !times.rise} onClick={addRow}>Record drop</Btn>
          <Btn onClick={() => { const dr = drop.current; dr.n = Math.max(1, dr.n + (rand.current() < 0.5 ? -1 : 1) * (1 + Math.floor(rand.current() * 2))); setTimes({ fall: null, rise: null }) }}>Ionise (change charge)</Btn>
          <Btn onClick={() => { drop.current = spray(); setTimes({ fall: null, rise: null }) }}>New drop</Btn>
        </div>
        <ObsTable columns={[{ key: 'tf', label: 't_fall (s)', digits: 2 }, { key: 'tr', label: 't_rise (s)', digits: 2 }, { key: 'r', label: 'r (µm)', digits: 3 }, { key: 'q', label: 'q (10⁻¹⁹ C)', digits: 3 }, { key: 'qe', label: 'q/e', digits: 2 }, { key: 'qeRaw', label: 'q/e no slip corr.', digits: 2 }]} rows={obs.rows} onClear={obs.clear} file='millikan' />
        <Note>Keep the drop in view: switch the field on before it reaches the bottom. A long fall time (a small drop) shows more Brownian jitter.</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Stopwatch' value={sw.t} unit='s' digits={2} />
        <Readout label='Fall time (2 mm)' value={times.fall} unit='s' />
        <Readout label='Rise time (2 mm)' value={times.rise} unit='s' />
        <Readout label='Balancing voltage for this drop' value={balanceV} unit='V' hint='the drop hovers here' />
        <Readout label='Elementary charge (common divisor)' value={eBest} unit='×10⁻¹⁹ C' strong hint='needs ≥ 3 readings' />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>All charges cluster at whole multiples of 1.6 × 10⁻¹⁹ C.</li><li>For drops below about 1 µm the uncorrected Stokes formula overestimates q: the air is no longer a continuum.</li></ul>}
    />
  )
}
