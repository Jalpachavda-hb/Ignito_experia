/** NTC thermistor in a thermostatted oil bath: R against T, the β constant from ln R against 1/T, and self-heating. */
import { useMemo, useRef, useState } from 'react'
import { SimLayout } from '../../../engine/Shell'
import { Graph } from '../../../engine/Graph'
import { Btn, Note, Readout, Segmented, Select, Slider } from '../../../engine/ui'
import { useParams, useSimFrame, useTicker } from '../../../engine/core'
import { Bench, Label } from '../../../engine/three'
import { Meter3D, ObsTable, Thermometer3D, useObservations } from '../../instruments'
import { THERMISTORS, thermSelfHeated, type ThermistorId } from '../../science/solidstate'
import { linfit } from '../../science/heatlab'

const TAU_BATH = 25 // s

export default function Thermistor() {
  const { p, set, spec } = useParams()
  useTicker(10)
  const [id, setId] = useState<ThermistorId>('ntc10k')
  const [view, setView] = useState<'RT' | 'lnR'>('RT')
  // The bath approaches its set-point with a first-order lag; readings are only meaningful once it has settled.
  const Tb = useRef(p.Tbath)
  useSimFrame((dt) => { Tb.current += ((p.Tbath - Tb.current) * Math.min(1, dt / TAU_BATH)) })
  const I = p.I / 1000
  const bead = thermSelfHeated(id, Tb.current + 273.15, I)
  const V = I * bead.R
  const obs = useObservations<{ T: number; R: number; invT: number; lnR: number }>()
  const fit = useMemo(() => (obs.rows.length >= 2 ? linfit(obs.rows.map((r) => [r.invT, r.lnR] as [number, number])) : null), [obs.rows])
  const R25fit = fit ? Math.exp(fit.c + fit.m / 298.15) : null
  const settled = Math.abs(Tb.current - p.Tbath) < 0.2
  return (
    <SimLayout
      camera={{ position: [0, 1.0, 2.0], target: [0, 0.4, 0] }}
      scene={<group>
        <Bench width={2.6} depth={1.4} />
        <mesh position={[-0.4, 0.3, 0]}><cylinderGeometry args={[0.25, 0.25, 0.45, 40, 1, true]} /><meshPhysicalMaterial color='#cbd5e1' transparent opacity={0.3} side={2} depthWrite={false} /></mesh>
        <mesh position={[-0.4, 0.27, 0]}><cylinderGeometry args={[0.24, 0.24, 0.38, 40]} /><meshPhysicalMaterial color='#fde68a' transparent opacity={0.4} depthWrite={false} /></mesh>
        <mesh position={[-0.35, 0.25, 0]}><sphereGeometry args={[0.025, 16, 12]} /><meshStandardMaterial color='#1f2937' /></mesh>
        <mesh position={[-0.35, 0.45, 0]}><cylinderGeometry args={[0.004, 0.004, 0.4, 6]} /><meshStandardMaterial color='#b91c1c' /></mesh>
        <Label position={[-0.35, 0.7, 0]} small always>thermistor bead</Label>
        <Thermometer3D position={[-0.5, 0.35, 0.05]} T={Tb.current} min={0} max={160} height={0.7} />
        <mesh position={[-0.4, 0.04, 0]}><cylinderGeometry args={[0.27, 0.27, 0.06, 32]} /><meshStandardMaterial color={p.Tbath > Tb.current + 0.5 ? '#dc2626' : '#475569'} emissive={p.Tbath > Tb.current + 0.5 ? '#dc2626' : '#000000'} emissiveIntensity={0.5} /></mesh>
        <mesh position={[0.7, 0.3, 0]}><boxGeometry args={[0.9, 0.45, 0.5]} /><meshStandardMaterial color='#334155' /></mesh>
        <Meter3D position={[0.55, 0.4, 0.26]} label='I (const.)' value={p.I} unit='mA' digits={3} />
        <Meter3D position={[0.85, 0.4, 0.26]} label='V' value={V} unit='V' digits={4} color='#4ade80' />
      </group>}
      graph={view === 'RT'
        ? <Graph title='Resistance against temperature' xLabel='T (°C)' yLabel='R (kΩ)' series={[{ label: 'readings', color: '#dc2626', dots: true, points: obs.rows.slice().sort((a, b) => a.T - b.T).map((r) => [r.T, r.R / 1000] as [number, number]) }]} height={160} legend={false} />
        : <Graph title='ln R against 1/T' xLabel='1/T (10⁻³ K⁻¹)' yLabel='ln R' series={[{ label: 'readings', color: '#dc2626', dots: true, width: 0, points: obs.rows.map((r) => [r.invT * 1000, r.lnR] as [number, number]) }, ...(fit ? [{ label: 'fit', color: '#2563eb', dashed: true, points: [2.3, 3.7].map((x) => [x, fit.c + (fit.m * x) / 1000] as [number, number]) }] : [])]} height={160} />}
      controls={<div className='space-y-3'>
        <Select label='Thermistor' value={id} onChange={(v) => { setId(v); obs.clear() }} options={(Object.keys(THERMISTORS) as ThermistorId[]).map((k) => ({ value: k, label: THERMISTORS[k].name }))} />
        <Slider spec={spec('Tbath')} value={p.Tbath} onChange={(v) => set('Tbath', v)} label='Bath set-point (°C)' />
        <Slider spec={spec('I')} value={p.I} onChange={(v) => set('I', v)} />
        <Btn tone='primary' onClick={() => obs.add({ T: Tb.current, R: V / I, invT: 1 / (Tb.current + 273.15), lnR: Math.log(V / I) })}>Record (T, R = V/I)</Btn>
        <Segmented label='Graph' value={view} onChange={setView} options={[{ value: 'RT', label: 'R vs T' }, { value: 'lnR', label: 'ln R vs 1/T' }]} />
        <ObsTable columns={[{ key: 'T', label: 'T (°C)', digits: 1 }, { key: 'R', label: 'R (Ω)', digits: 1 }, { key: 'lnR', label: 'ln R', digits: 4 }]} rows={obs.rows} onClear={obs.clear} file='thermistor' />
        <Note>Press Play so that the bath can heat or cool. Record only when the thermometer has settled.</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Bath temperature' value={Tb.current} unit='°C' hint={settled ? 'Settled' : 'Changing: wait'} />
        <Readout label='R = V/I' value={V / I} unit='Ω' strong />
        <Readout label='Bead above bath (self-heating)' value={bead.T - 273.15 - Tb.current} unit='K' hint={bead.T - 273.15 - Tb.current > 0.5 ? 'Lower the measuring current' : undefined} />
        <Readout label='β = slope of ln R vs 1/T' value={fit ? fit.m : null} unit='K' strong />
        <Readout label='R₂₅ from the fit' value={R25fit} unit='Ω' />
        <Readout label='Temperature coefficient −β/T² at 25 °C' value={fit ? (-fit.m / 298.15 ** 2) * 100 : null} unit='%/K' />
        <Readout label='Activation energy β·k' value={fit ? (fit.m * 1.380649e-23) / 1.602176634e-19 : null} unit='eV' />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>R falls roughly exponentially with T: ln R against 1/T is straight.</li><li>Large measuring currents heat the bead, so it reads too low a resistance.</li></ul>}
    />
  )
}
