/**
 * Hall effect in a semiconductor slab between electromagnet poles. The measured voltage includes a misalignment
 * offset (∝ ρI), which reversing B removes: V_H = (V₊B − V₋B)/2.
 */
import { useMemo, useState } from 'react'
import { SimLayout } from '../../../engine/Shell'
import { Graph } from '../../../engine/Graph'
import { Btn, Note, Readout, Select, Slider } from '../../../engine/ui'
import { useParams } from '../../../engine/core'
import { Bench, Label, Arrow } from '../../../engine/three'
import { Meter3D, ObsTable, useObservations } from '../../instruments'
import { SEMIS, hallCoefficient, hallVoltage, resistivity, type SemiId } from '../../science/solidstate'
import { linfit } from '../../science/heatlab'

const Q = 1.602176634e-19
const WIDTH = 5e-3, MISALIGN = 20e-6 // m

export default function HallEffect() {
  const { p, set, spec } = useParams()
  const [id, setId] = useState<SemiId>('pGe')
  const Tk = p.T + 273.15
  const I = p.I / 1000, t = p.t / 1000
  const RH = hallCoefficient(id, Tk)
  const rho = resistivity(id, Tk)
  const Voff = (rho * I * MISALIGN) / (WIDTH * t)
  const Vm = hallVoltage(RH, I, p.B, t) + Voff
  const obs = useObservations<{ I: number; B: number; V: number }>()
  // Fit V against B at the current I: the slope is R_H·I/t; the intercept is the offset.
  const rowsI = obs.rows.filter((r) => Math.abs(r.I - p.I) < 1e-9)
  const fit = useMemo(() => (rowsI.length >= 2 ? linfit(rowsI.map((r) => [r.B, r.V / 1000] as [number, number])) : null), [rowsI])
  const RHobs = fit ? (fit.m * t) / I : null
  const carrier = RHobs === null ? null : RHobs > 0 ? 'holes (p-type)' : 'electrons (n-type)'
  return (
    <SimLayout
      camera={{ position: [0.4, 1.1, 1.8], target: [0, 0.4, 0] }}
      scene={<group>
        <Bench width={2.6} depth={1.4} />
        {[-1, 1].map((s) => <group key={s}>
          <mesh position={[-0.35, 0.4 + s * 0.2, 0]}><cylinderGeometry args={[0.15, 0.15, 0.2, 32]} /><meshStandardMaterial color='#475569' metalness={0.7} /></mesh>
          <mesh position={[-0.35, 0.4 + s * 0.2, 0]}><torusGeometry args={[0.17, 0.035, 12, 32]} /><meshStandardMaterial color='#b45309' /></mesh>
        </group>)}
        <mesh position={[-0.35, 0.4, 0]}><boxGeometry args={[0.2, Math.max(0.004, p.t * 0.01), 0.1]} /><meshStandardMaterial color='#57534e' /></mesh>
        {Math.abs(p.B) > 0.01 && <Arrow from={[-0.6, 0.4 - Math.sign(p.B) * 0.12, 0.15]} vec={[0, Math.sign(p.B) * 0.24, 0]} color='#2563eb' label='B' />}
        {Math.abs(p.I) > 0.05 && <Arrow from={[-0.35 - Math.sign(p.I) * 0.12, 0.43, 0.08]} vec={[Math.sign(p.I) * 0.24, 0, 0]} color='#dc2626' label='I' />}
        <Label position={[-0.35, 0.75, 0]} small always>{SEMIS[id].name} · B = {p.B.toFixed(3)} T</Label>
        <mesh position={[0.7, 0.3, 0]}><boxGeometry args={[0.9, 0.45, 0.5]} /><meshStandardMaterial color='#334155' /></mesh>
        <Meter3D position={[0.55, 0.4, 0.26]} label='I' value={p.I} unit='mA' digits={2} />
        <Meter3D position={[0.85, 0.4, 0.26]} label='V (Hall probes)' value={Vm * 1000} unit='mV' digits={3} color='#4ade80' />
      </group>}
      graph={<Graph title={`Probe voltage against B at I = ${p.I} mA`} xLabel='B (T)' yLabel='V (mV)' series={[{ label: 'readings', color: '#dc2626', dots: true, width: 0, points: rowsI.map((r) => [r.B, r.V] as [number, number]) }, ...(fit ? [{ label: 'fit', color: '#2563eb', dashed: true, points: [-1, 1].map((b) => [b, (fit.c + fit.m * b) * 1000] as [number, number]) }] : [])]} height={160} />}
      controls={<div className='space-y-3'>
        <Select label='Sample' value={id} onChange={(v) => { setId(v); obs.clear() }} options={(Object.keys(SEMIS) as SemiId[]).map((k) => ({ value: k, label: SEMIS[k].name }))} />
        <Slider spec={spec('I')} value={p.I} onChange={(v) => set('I', v)} />
        <Slider spec={spec('B')} value={p.B} onChange={(v) => set('B', v)} />
        <Slider spec={spec('t')} value={p.t} onChange={(v) => { set('t', v); obs.clear() }} />
        <Slider spec={spec('T')} value={p.T} onChange={(v) => { set('T', v); obs.clear() }} />
        <Btn tone='primary' onClick={() => obs.add({ I: p.I, B: p.B, V: Vm * 1000 })}>Record (I, B, V)</Btn>
        <ObsTable columns={[{ key: 'I', label: 'I (mA)', digits: 2 }, { key: 'B', label: 'B (T)', digits: 3 }, { key: 'V', label: 'V (mV)', digits: 4 }]} rows={obs.rows} onClear={obs.clear} file='hall-effect' />
        <Note>Record at several fields, including reversed ones. The fit separates the Hall slope from the misalignment offset.</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Offset at B = 0 (fit intercept)' value={fit ? fit.c * 1000 : null} unit='mV' />
        <Readout label='Hall coefficient R_H = slope·t/I' value={RHobs} unit='m³/C' strong />
        <Readout label='Carriers' value={carrier} />
        <Readout label='Carrier density 1/(e|R_H|)' value={RHobs ? 1 / (Q * Math.abs(RHobs)) : null} unit='m⁻³' />
        <Readout label='ρ (from the four-probe value)' value={rho} unit='Ω·m' />
        <Readout label='Hall mobility |R_H|/ρ' value={RHobs ? Math.abs(RHobs) / rho : null} unit='m²/V·s' strong />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>V_H ∝ I·B/t; its sign tells you the majority carrier.</li><li>Heating germanium makes it intrinsic: R_H shrinks, and in p-Ge it can even change sign because electrons are more mobile.</li></ul>}
    />
  )
}
