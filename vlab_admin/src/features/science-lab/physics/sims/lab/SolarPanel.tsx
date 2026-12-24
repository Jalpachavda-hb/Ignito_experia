/** Solar module I–V and P–V characteristics from the single-diode model, with a resistive load and tilt. */
import { useMemo, useRef, useState } from 'react'
import { SimLayout } from '../../../engine/Shell'
import { Graph } from '../../../engine/Graph'
import { Btn, Note, Readout, Segmented, Slider } from '../../../engine/ui'
import { useParams, useSimFrame } from '../../../engine/core'
import { Bench, Label } from '../../../engine/three'
import { Meter3D, ObsTable, useObservations } from '../../instruments'
import { solarLoad, solarModule, solarMpp } from '../../science/modernlab'

const AREA = 0.33 // m²

export default function SolarPanel() {
  const { p, set, spec } = useParams()
  const [view, setView] = useState<'iv' | 'pv'>('iv')
  const Geff = p.G * Math.cos((p.tilt * Math.PI) / 180)
  const mod = useMemo(() => solarModule(Geff, p.Tc), [Geff, p.Tc])
  const op = solarLoad(mod, p.load)
  const mpp = useMemo(() => solarMpp(mod), [mod])
  const obs = useObservations<{ R: number; V: number; I: number; P: number }>()
  // Play sweeps the rheostat logarithmically from short circuit to open circuit and records readings.
  const acc = useRef(0)
  useSimFrame((dt) => {
    acc.current += dt
    if (acc.current < 0.25) return
    acc.current = 0
    const R = p.load * 1.15 > spec('load').max ? spec('load').min : +(p.load * 1.15).toFixed(2)
    set('load', R)
    const o = solarLoad(mod, R)
    obs.add({ R, V: o.V, I: o.I, P: o.P })
  })
  const rec = obs.rows.slice().sort((a, b) => a.V - b.V)
  const best = rec.reduce<{ V: number; I: number; P: number } | null>((b, r) => (!b || r.P > b.P ? r : b), null)
  const Isc = rec.length ? Math.max(...rec.map((r) => r.I)) : null
  const Voc = rec.length ? Math.max(...rec.map((r) => r.V)) : null
  const FF = best && Isc && Voc ? best.P / (Isc * Voc) : null
  const tiltRad = (p.tilt * Math.PI) / 180
  return (
    <SimLayout
      camera={{ position: [0.4, 1.5, 3.0], target: [0, 0.7, 0] }}
      scene={<group>
        <Bench width={4} depth={1.8} />
        <group position={[-0.4, 0.7, 0]} rotation={[-Math.PI / 2 + 0.2 + tiltRad, 0, 0]}>
          <mesh><boxGeometry args={[1.2, 0.8, 0.03]} /><meshStandardMaterial color='#1e3a8a' metalness={0.4} roughness={0.3} /></mesh>
          {Array.from({ length: 36 }, (_, i) => <mesh key={i} position={[-0.5 + (i % 9) * 0.125, -0.3 + Math.floor(i / 9) * 0.2, 0.017]}><planeGeometry args={[0.115, 0.185]} /><meshStandardMaterial color='#172554' metalness={0.6} roughness={0.25} /></mesh>)}
        </group>
        <Label position={[-0.4, 1.25, 0]} small always>36-cell module · incidence {p.tilt}°</Label>
        <mesh position={[-0.4, 2.1, 0.4]}><sphereGeometry args={[0.12, 20, 16]} /><meshStandardMaterial color='#fef3c7' emissive='#fde68a' emissiveIntensity={(p.G / 1000) * 2} /></mesh>
        <mesh position={[0.9, 0.3, 0]}><boxGeometry args={[0.9, 0.45, 0.5]} /><meshStandardMaterial color='#334155' /></mesh>
        <Meter3D position={[0.75, 0.4, 0.26]} label='V' value={op.V} unit='V' digits={2} />
        <Meter3D position={[1.05, 0.4, 0.26]} label='I' value={op.I} unit='A' digits={3} color='#4ade80' />
      </group>}
      graph={view === 'iv'
        ? <Graph title='I–V characteristic' xLabel='V (V)' yLabel='I (A)' series={[{ label: 'recorded', color: '#2563eb', dots: true, points: rec.map((r) => [r.V, r.I] as [number, number]) }]} markers={[{ x: op.V, y: op.I }]} xDomain={[0, 24]} yDomain={[0, 6.5]} height={160} legend={false} />
        : <Graph title='P–V curve' xLabel='V (V)' yLabel='P (W)' series={[{ label: 'recorded', color: '#dc2626', dots: true, points: rec.map((r) => [r.V, r.P] as [number, number]) }]} markers={[{ x: op.V, y: op.P }]} xDomain={[0, 24]} height={160} legend={false} />}
      controls={<div className='space-y-3'>
        <Slider spec={spec('G')} value={p.G} onChange={(v) => set('G', v)} />
        <Slider spec={spec('tilt')} value={p.tilt} onChange={(v) => set('tilt', v)} />
        <Slider spec={spec('Tc')} value={p.Tc} onChange={(v) => set('Tc', v)} />
        <Slider spec={spec('load')} value={p.load} onChange={(v) => set('load', v)} />
        <Segmented label='Graph' value={view} onChange={setView} options={[{ value: 'iv', label: 'I–V' }, { value: 'pv', label: 'P–V' }]} />
        <Btn tone='primary' onClick={() => obs.add({ R: p.load, V: op.V, I: op.I, P: op.P })}>Record reading</Btn>
        <ObsTable columns={[{ key: 'R', label: 'R (Ω)', digits: 2 }, { key: 'V', label: 'V (V)', digits: 3 }, { key: 'I', label: 'I (A)', digits: 3 }, { key: 'P', label: 'P (W)', digits: 2 }]} rows={obs.rows} onClear={obs.clear} file='solar-panel' />
        <Note>Press Play to sweep the rheostat automatically. Each step records V and I. Clear the table after changing G, the angle or the temperature.</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Irradiance on panel G cos θ' value={Geff} unit='W/m²' />
        <Readout label='Power to load' value={op.P} unit='W' strong />
        <Readout label='I_sc (from readings)' value={Isc} unit='A' />
        <Readout label='V_oc (from readings)' value={Voc} unit='V' />
        <Readout label='P_max (from readings)' value={best?.P ?? null} unit='W' strong />
        <Readout label='Fill factor' value={FF} />
        <Readout label='Efficiency P_max/(G A)' value={best && Geff > 0 ? (best.P / (Geff * AREA)) * 100 : null} unit='%' />
        <Readout label='Model MPP (check)' value={mpp.P} unit='W' hint={`at ${mpp.V.toFixed(2)} V, R = ${(mpp.V / Math.max(mpp.I, 1e-9)).toFixed(2)} Ω`} />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>I_sc is proportional to the irradiance; V_oc grows only logarithmically.</li><li>Heating the panel lowers V_oc by about 0.33 %/K, so hot panels give less power.</li><li>Maximum power is drawn when the load equals V_mp/I_mp.</li></ul>}
    />
  )
}
