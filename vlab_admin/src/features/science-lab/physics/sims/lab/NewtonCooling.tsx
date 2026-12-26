/** Newton's law of cooling with two identical calorimeters; the cooling-time ratio gives the second liquid's specific heat. */
import { useRef, useState } from 'react'
import { SimLayout } from '../../../engine/Shell'
import { Graph } from '../../../engine/Graph'
import { Btn, Readout, Segmented, Select, Slider } from '../../../engine/ui'
import { Series, useOnReset, useParams, useSimFrame, useTicker } from '../../../engine/core'
import { Bench, Label } from '../../../engine/three'
import { WARP3 } from '../../scene'
import { Thermometer3D, ObsTable, useObservations } from '../../instruments'
import { LIQUIDS, coolingT, coolingTau, type LiquidId } from '../../science/heatlab'

const CAL_M = 0.05, CAL_C = 385 // copper calorimeter
const R = 0.035, HGT = 0.08
const AREA = 2 * Math.PI * R * HGT + Math.PI * R * R
const heatTint = (T: number) => `hsl(${Math.max(0, 210 - (T - 20) * 2.6)}, 80%, 55%)`

export default function NewtonCooling() {
  const { p, set, spec } = useParams()
  useTicker(8)
  const [liqB, setLiqB] = useState<LiquidId>('turpentine')
  const [warp, setWarp] = useState('10')
  const [view, setView] = useState<'T' | 'ln'>('T')
  const m = p.mass / 1000
  const tauA = coolingTau(m, LIQUIDS.water.c, CAL_M, CAL_C, p.h, AREA)
  const tauB = coolingTau(m, LIQUIDS[liqB].c, CAL_M, CAL_C, p.h, AREA)
  const st = useRef({ t: 0, cross: { A: [null, null] as (number | null)[], B: [null, null] as (number | null)[] } })
  const ser = useRef({ A: new Series(1200), B: new Series(1200) })
  useOnReset(() => { st.current = { t: 0, cross: { A: [null, null], B: [null, null] } }; ser.current.A.clear(); ser.current.B.clear() })
  const obs = useObservations<{ t: number; TA: number; TB: number }>()
  useSimFrame((dt) => {
    const s = st.current
    const t0 = s.t
    s.t += dt * Number(warp)
    const TA = coolingT(s.t, p.T0, p.Ta, tauA), TB = coolingT(s.t, p.T0, p.Ta, tauB)
    const pA = coolingT(t0, p.T0, p.Ta, tauA), pB = coolingT(t0, p.T0, p.Ta, tauB)
    // Stopwatch crossings at 70 °C and 50 °C (what a student times).
    ;([['A', pA, TA], ['B', pB, TB]] as const).forEach(([k, a, b]) => [70, 50].forEach((lvl, j) => { if (s.cross[k][j] === null && a > lvl && b <= lvl) s.cross[k][j] = t0 + ((a - lvl) / (a - b)) * (s.t - t0) }))
    ser.current.A.push(s.t, TA); ser.current.B.push(s.t, TB)
  })
  const t = st.current.t
  const TA = coolingT(t, p.T0, p.Ta, tauA), TB = coolingT(t, p.T0, p.Ta, tauB)
  const cr = st.current.cross
  const tA = cr.A[0] !== null && cr.A[1] !== null ? cr.A[1]! - cr.A[0]! : null
  const tB = cr.B[0] !== null && cr.B[1] !== null ? cr.B[1]! - cr.B[0]! : null
  const W = CAL_M * CAL_C
  const cB = tA && tB ? ((tB / tA) * (m * LIQUIDS.water.c + W) - W) / m : null
  const mapLn = (pts: [number, number][]) => pts.filter(([, T]) => T - p.Ta > 0.05).map(([x, T]) => [x, Math.log(T - p.Ta)] as [number, number])
  return (
    <SimLayout
      camera={{ position: [0, 1.4, 2.6], target: [0, 0.6, 0] }}
      scene={<group>
        <Bench width={3} depth={1.4} />
        {[[-0.5, TA, 'Water'], [0.5, TB, LIQUIDS[liqB].name]].map(([x, T, name]) => <group key={String(name) + x} position={[x as number, 0.02, 0]}>
          <mesh position={[0, 0.3, 0]}><cylinderGeometry args={[0.2, 0.2, 0.6, 32, 1, true]} /><meshStandardMaterial color='#b45309' metalness={0.8} roughness={0.3} side={2} /></mesh>
          <mesh position={[0, 0.25, 0]}><cylinderGeometry args={[0.19, 0.19, 0.48, 32]} /><meshStandardMaterial color={heatTint(T as number)} transparent opacity={0.65} /></mesh>
          <Thermometer3D position={[0.08, 0.15, 0]} T={T as number} min={0} max={100} height={0.9} />
          <Label position={[0, -0.12, 0.3]} small always>{name as string}</Label>
        </group>)}
      </group>}
      graph={<Graph title={view === 'T' ? 'Cooling curves' : 'ln(T − Tₐ) against time (straight line = Newton\'s law)'} xLabel='t (s)' yLabel={view === 'T' ? 'T (°C)' : 'ln(T − Tₐ)'} series={[{ label: 'Water', color: '#2563eb', points: view === 'T' ? ser.current.A.points.slice() : mapLn(ser.current.A.points) }, { label: LIQUIDS[liqB].name, color: '#dc2626', points: view === 'T' ? ser.current.B.points.slice() : mapLn(ser.current.B.points) }]} hlines={view === 'T' ? [{ y: 70, label: '70 °C' }, { y: 50, label: '50 °C' }] : []} height={170} />}
      controls={<div className='space-y-3'>
        <Select label='Second calorimeter liquid' value={liqB} onChange={setLiqB} options={(Object.keys(LIQUIDS) as LiquidId[]).filter((k) => k !== 'water').map((k) => ({ value: k, label: `${LIQUIDS[k].name}` }))} />
        <Slider spec={spec('T0')} value={p.T0} onChange={(v) => set('T0', v)} />
        <Slider spec={spec('Ta')} value={p.Ta} onChange={(v) => set('Ta', v)} />
        <Slider spec={spec('h')} value={p.h} onChange={(v) => set('h', v)} />
        <Slider spec={spec('mass')} value={p.mass} onChange={(v) => set('mass', v)} />
        <Segmented label='Time warp' value={warp} onChange={setWarp} options={WARP3} />
        <Segmented label='Graph' value={view} onChange={setView} options={[{ value: 'T', label: 'T vs t' }, { value: 'ln', label: 'ln(T − Tₐ) vs t' }]} />
        <Btn tone='primary' onClick={() => obs.add({ t, TA, TB })}>Record temperatures</Btn>
        <ObsTable columns={[{ key: 't', label: 't (s)', digits: 0 }, { key: 'TA', label: 'Water (°C)', digits: 2 }, { key: 'TB', label: `${LIQUIDS[liqB].name} (°C)`, digits: 2 }]} rows={obs.rows} onClear={obs.clear} file='newton-cooling' />
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Stopwatch' value={t} unit='s' digits={4} />
        <Readout label='Water temperature' value={TA} unit='°C' strong />
        <Readout label={`${LIQUIDS[liqB].name} temperature`} value={TB} unit='°C' strong />
        <Readout label='Cooling constant k (water) = 1/τ' value={1 / tauA} unit='s⁻¹' />
        <Readout label='Water: time from 70 to 50 °C' value={tA} unit='s' />
        <Readout label={`${LIQUIDS[liqB].name}: time from 70 to 50 °C`} value={tB} unit='s' />
        <Readout label='Specific heat of second liquid (from times)' value={cB} unit='J/kg·K' strong hint={`Reference ${LIQUIDS[liqB].c} J/kg·K`} />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>Both liquids cool fastest when hottest: the rate is proportional to the excess temperature.</li><li>The liquid with the smaller heat capacity cools faster through the same range.</li>{p.T0 <= 70 && <li>Set the initial temperature above 70 °C to time the 70 → 50 °C interval.</li>}</ul>}
    />
  )
}
