/** Seebeck effect: thermo-emf of a thermocouple against hot-junction temperature (cold junction in ice). */
import { useMemo, useRef, useState } from 'react'
import { SimLayout } from '../../../engine/Shell'
import { Graph } from '../../../engine/Graph'
import { Btn, Readout, Select, Slider, Toggle } from '../../../engine/ui'
import { useOnReset, useParams, useSimFrame, useTicker } from '../../../engine/core'
import { Bench, Label, Polyline } from '../../../engine/three'
import { Meter3D, ObsTable, Thermometer3D, useObservations } from '../../instruments'
import { THERMOCOUPLES, neutralTemp, tcE, thermoEmf, type CoupleId } from '../../science/heatlab'

const WIRE_COLOUR: Record<CoupleId, [string, string]> = { T: ['#b45309', '#a1a1aa'], K: ['#facc15', '#ef4444'], J: ['#475569', '#a1a1aa'], CuFe: ['#b45309', '#475569'] }

export default function Thermocouple() {
  const { p, set, spec } = useParams()
  useTicker(8)
  const [id, setId] = useState<CoupleId>('T')
  const [heater, setHeater] = useState(false)
  const Th = useRef(p.Th)
  useOnReset(() => { Th.current = p.Th })
  // Hot bath with heater: dT/dt = (P − h(T − Tₐ))/C, equilibrium near 320 °C (oil bath).
  useSimFrame((dt) => {
    const target = heater ? 320 : 25
    Th.current += ((target - Th.current) / 400) * dt * 10
    Th.current = Math.min(300, Math.max(0, Th.current))
  })
  const T = Th.current
  const E = thermoEmf(id, T, p.Tc)
  const S = THERMOCOUPLES[id].a + 2 * THERMOCOUPLES[id].b * T
  const obs = useObservations<{ Th: number; Tc: number; E: number }>()
  const curve: [number, number][] = useMemo(() => Array.from({ length: 61 }, (_, i) => [i * 5, thermoEmf(id, i * 5, p.Tc) / 1000]), [id, p.Tc])
  const Tn = neutralTemp(id)
  // Inverse calibration: temperature read from the emf using the selected couple's curve.
  const inferred = useMemo(() => { let lo = -50, hi = 400; const e0 = E + tcE(id, p.Tc); if (THERMOCOUPLES[id].b < 0 && Tn !== null) hi = Tn; for (let k = 0; k < 60; k++) { const m = (lo + hi) / 2; if (tcE(id, m) < e0) lo = m; else hi = m } return (lo + hi) / 2 }, [E, id, p.Tc, Tn])
  const [ca, cb] = WIRE_COLOUR[id]
  return (
    <SimLayout
      camera={{ position: [0, 1.5, 2.8], target: [0, 0.5, 0] }}
      scene={<group>
        <Bench width={3.4} depth={1.4} />
        <group position={[-0.9, 0, 0]}>
          <mesh position={[0, 0.25, 0]}><cylinderGeometry args={[0.28, 0.25, 0.5, 32, 1, true]} /><meshPhysicalMaterial color='#e0f2fe' transparent opacity={0.3} side={2} /></mesh>
          <mesh position={[0, 0.2, 0]}><cylinderGeometry args={[0.26, 0.24, 0.38, 32]} /><meshStandardMaterial color={`hsl(${Math.max(0, 40 - T / 10)}, 80%, ${55 - T / 20}%)`} transparent opacity={0.7} /></mesh>
          <mesh position={[0, 0.05, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.18, 0.012, 8, 32]} /><meshStandardMaterial color='#7f1d1d' emissive='#ef4444' emissiveIntensity={heater ? 1 : 0} /></mesh>
          <Thermometer3D position={[0.15, 0.1, 0.1]} T={T} min={0} max={320} height={0.75} />
          <Label position={[0, -0.12, 0.3]} small always>Hot junction</Label>
        </group>
        <group position={[0.9, 0, 0]}>
          <mesh position={[0, 0.25, 0]}><cylinderGeometry args={[0.28, 0.25, 0.5, 32, 1, true]} /><meshPhysicalMaterial color='#e0f2fe' transparent opacity={0.3} side={2} /></mesh>
          {Array.from({ length: 8 }, (_, i) => <mesh key={i} position={[Math.cos(i) * 0.12, 0.08 + (i % 3) * 0.08, Math.sin(i) * 0.12]} rotation={[i, i * 2, 0]}><boxGeometry args={[0.09, 0.09, 0.09]} /><meshPhysicalMaterial color='#f0f9ff' transparent opacity={0.8} roughness={0.1} /></mesh>)}
          <Label position={[0, -0.12, 0.3]} small always>Cold junction ({p.Tc} °C)</Label>
        </group>
        <Polyline points={[[-0.9, 0.15, 0], [-0.9, 0.7, 0], [0, 0.9, 0], [0.9, 0.7, 0], [0.9, 0.15, 0]]} color={ca} radius={0.008} />
        <Polyline points={[[-0.9, 0.15, 0.01], [-0.6, 0.6, 0.2], [0, 0.55, 0.45]]} color={cb} radius={0.008} />
        <Polyline points={[[0.9, 0.15, 0.01], [0.6, 0.6, 0.2], [0.15, 0.55, 0.45]]} color={cb} radius={0.008} />
        <Meter3D position={[0.05, 0.4, 0.55]} label='Millivoltmeter' value={E / 1000} unit='mV' digits={3} />
      </group>}
      graph={<Graph title='Thermo-emf against hot-junction temperature' xLabel='T_h (°C)' yLabel='E (mV)' series={[{ label: THERMOCOUPLES[id].name, color: '#94a3b8', dashed: true, points: curve }, { label: 'Your readings', color: '#dc2626', dots: true, width: 0, points: obs.rows.filter((r) => r.Tc === p.Tc).map((r) => [r.Th, r.E / 1000] as [number, number]).sort((a, b) => a[0] - b[0]) }]} markers={[{ x: T, y: E / 1000 }]} vlines={Tn !== null && Tn < 300 ? [{ x: Tn, label: 'neutral T' }] : []} height={170} />}
      controls={<div className='space-y-3'>
        <Select label='Thermocouple' value={id} onChange={(v) => { setId(v); obs.clear() }} options={(Object.keys(THERMOCOUPLES) as CoupleId[]).map((k) => ({ value: k, label: THERMOCOUPLES[k].name }))} />
        <Slider spec={spec('Th')} value={T} onChange={(v) => { set('Th', v); Th.current = v }} />
        <Slider spec={spec('Tc')} value={p.Tc} onChange={(v) => set('Tc', v)} />
        <Toggle label='Bath heater on (while playing)' checked={heater} onChange={setHeater} />
        <Btn tone='primary' onClick={() => obs.add({ Th: T, Tc: p.Tc, E })}>Record emf</Btn>
        <ObsTable columns={[{ key: 'Th', label: 'T_h (°C)', digits: 1 }, { key: 'Tc', label: 'T_c (°C)', digits: 1 }, { key: 'E', label: 'E (µV)', digits: 0 }]} rows={obs.rows} onClear={obs.clear} file='thermocouple' />
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Hot junction' value={T} unit='°C' />
        <Readout label='Thermo-emf' value={E / 1000} unit='mV' strong />
        <Readout label='Seebeck coefficient dE/dT at T_h' value={S} unit='µV/°C' />
        <Readout label='Neutral temperature' value={Tn !== null ? Tn : 'none in range'} unit={Tn !== null ? '°C' : undefined} />
        <Readout label='Temperature read from emf (calibration)' value={inferred} unit='°C' />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>The emf depends only on the two junction temperatures, not on the wire lengths.</li><li>Type K and T couples are nearly linear; the copper–iron couple reaches a maximum emf at its neutral temperature and then falls.</li><li>Raising the cold-junction temperature lowers the emf by E(T_c).</li></ul>}
    />
  )
}
