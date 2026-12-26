/** Temperature coefficient of resistance: a coil in a heated oil bath measured by a Wheatstone bridge. */
import { useMemo, useRef, useState } from 'react'
import { SimLayout } from '../../../engine/Shell'
import { Graph } from '../../../engine/Graph'
import { Btn, Readout, Segmented, Select, Slider } from '../../../engine/ui'
import { substeps, useOnReset, useParams, useSimFrame, useTicker } from '../../../engine/core'
import { Bench, Label } from '../../../engine/three'
import { WARP3 } from '../../scene'
import { Meter3D, ObsTable, Thermometer3D, useObservations } from '../../instruments'
import { WIRES, resAt, type WireId } from '../../science/emlab'
import { linfit } from '../../science/heatlab'

const C_BATH = 3000, LOSS = 1.5, E = 2, RG = 50

export default function TempCoefficient() {
  const { p, set, spec } = useParams()
  useTicker(8)
  const [wire, setWire] = useState<WireId>('copper')
  const [ratio, setRatio] = useState('1')
  const [warp, setWarp] = useState('10')
  const Ta = 25
  const T = useRef(Ta)
  useOnReset(() => { T.current = Ta })
  useSimFrame((dt) => substeps(dt * Number(warp), 0.5, (h) => { T.current += ((p.heater - LOSS * (T.current - Ta)) / C_BATH) * h }))
  const Tb = T.current
  const R = resAt(p.R0, WIRES[wire].alpha, Tb)
  // Bridge: P (A–B), Q (B–C), R (A–D), S (D–C); battery across A–C; galvanometer B–D (Thevenin).
  const Q = 10, P = Q * Number(ratio)
  const VB = (E * Q) / (P + Q), VD = (E * p.S) / (R + p.S)
  const Rth = (P * Q) / (P + Q) + (R * p.S) / (R + p.S)
  const Ig = (VD - VB) / (Rth + RG)
  const obs = useObservations<{ T: number; S: number; R: number }>()
  const fit = useMemo(() => linfit(obs.rows.map((o) => [o.T, o.R] as [number, number])), [obs.rows])
  const alphaMeas = fit ? fit.m / fit.c : null
  return (
    <SimLayout
      camera={{ position: [0, 1.6, 2.8], target: [0, 0.5, 0] }}
      scene={<group>
        <Bench width={3.4} depth={1.6} />
        <group position={[-0.8, 0, 0]}>
          <mesh position={[0, 0.35, 0]}><cylinderGeometry args={[0.35, 0.33, 0.7, 32, 1, true]} /><meshPhysicalMaterial color='#e0f2fe' transparent opacity={0.3} side={2} /></mesh>
          <mesh position={[0, 0.3, 0]}><cylinderGeometry args={[0.33, 0.31, 0.56, 32]} /><meshStandardMaterial color='#fde68a' transparent opacity={0.45} /></mesh>
          {Array.from({ length: 12 }, (_, i) => <mesh key={i} position={[0, 0.15 + i * 0.03, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.12, 0.008, 6, 24]} /><meshStandardMaterial color={wire === 'copper' ? '#b45309' : '#a1a1aa'} metalness={0.7} /></mesh>)}
          <mesh position={[0, 0.06, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.24, 0.012, 6, 32]} /><meshStandardMaterial color='#7f1d1d' emissive='#ef4444' emissiveIntensity={p.heater / 300} /></mesh>
          <Thermometer3D position={[0.2, 0.1, 0.1]} T={Tb} min={0} max={200} height={0.8} />
          <Label position={[0, -0.1, 0.4]} small always>Oil bath</Label>
        </group>
        <mesh position={[0.8, 0.06, 0]}><boxGeometry args={[1.1, 0.1, 0.6]} /><meshStandardMaterial color='#78350f' /></mesh>
        <Label position={[0.8, 0.2, 0.2]} small always>Wheatstone bridge P/Q = {ratio}</Label>
        <Meter3D position={[0.8, 0.5, 0]} label='Galvanometer' value={Ig * 1e6} unit='µA' digits={2} color={Math.abs(Ig) < 2e-7 ? '#4ade80' : '#facc15'} />
      </group>}
      graph={<Graph title='Resistance against temperature' xLabel='T (°C)' yLabel='R (Ω)' series={[{ label: 'Balanced readings', color: '#dc2626', dots: true, width: 0, points: obs.rows.map((o) => [o.T, o.R] as [number, number]).sort((a, b) => a[0] - b[0]) }, ...(fit ? [{ label: 'fit', color: '#2563eb', dashed: true, points: [[0, fit.c], [200, fit.c + 200 * fit.m]] as [number, number][] }] : [])]} height={160} />}
      controls={<div className='space-y-3'>
        <Select label='Coil wire' value={wire} onChange={(v) => { setWire(v); obs.clear() }} options={(Object.keys(WIRES) as WireId[]).map((k) => ({ value: k, label: WIRES[k].name }))} />
        <Slider spec={spec('R0')} value={p.R0} onChange={(v) => set('R0', v)} />
        <Slider spec={spec('heater')} value={p.heater} onChange={(v) => set('heater', v)} />
        <Segmented label='Ratio arms P/Q' value={ratio} onChange={setRatio} options={[{ value: '0.1', label: '0.1' }, { value: '1', label: '1' }, { value: '10', label: '10' }]} />
        <Slider spec={spec('S')} value={p.S} onChange={(v) => set('S', v)} />
        <Segmented label='Time warp' value={warp} onChange={setWarp} options={WARP3} />
        <Btn tone='primary' onClick={() => obs.add({ T: Tb, S: p.S, R: (p.S * P) / Q })}>Record balance (R = S·P/Q)</Btn>
        <ObsTable columns={[{ key: 'T', label: 'T (°C)', digits: 1 }, { key: 'S', label: 'S (Ω)', digits: 2 }, { key: 'R', label: 'R (Ω)', digits: 3 }]} rows={obs.rows} onClear={obs.clear} file='tcr' />
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Bath temperature' value={Tb} unit='°C' strong />
        <Readout label='Galvanometer current' value={Ig * 1e6} unit='µA' strong hint={Math.abs(Ig) < 2e-7 ? 'Balanced' : 'Adjust S toward zero current'} />
        <Readout label='R from balance S·P/Q' value={(p.S * P) / Q} unit='Ω' />
        <Readout label='α from your readings (slope/intercept)' value={alphaMeas} unit='/°C' strong hint={`Reference ${WIRES[wire].alpha} /°C`} />
        {fit && <Readout label='R₀ (intercept at 0 °C)' value={fit.c} unit='Ω' />}
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>Metal resistance rises almost linearly with temperature; copper's α ≈ 0.0039 /°C.</li><li>Manganin and nichrome barely change: they are used in standard resistors and heaters.</li><li>The galvanometer reverses direction as you pass the balance point.</li></ul>}
    />
  )
}
