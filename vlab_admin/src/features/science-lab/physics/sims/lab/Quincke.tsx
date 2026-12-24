/** Quincke's method: rise of a paramagnetic solution between the poles of an electromagnet. */
import { useMemo, useRef, useState } from 'react'
// Frames are relayed through the simulation clock: this component is rendered outside the <Canvas>.
import { useAnyFrame as useFrame } from '../../../engine/core'
import * as THREE from 'three'
import { SimLayout } from '../../../engine/Shell'
import { Graph } from '../../../engine/Graph'
import { Btn, Readout, Select, Slider } from '../../../engine/ui'
import { useParams, useTicker } from '../../../engine/core'
import { Bench, Label } from '../../../engine/three'
import { Meter3D, ObsTable, useObservations } from '../../instruments'
import { MU_0, QUINCKE_LIQUIDS, electromagnetB, quinckeChi, quinckeRho, quinckeRise, type QuinckeId } from '../../science/emlab'
import { linfit } from '../../science/heatlab'

const TURNS = 1500

export default function Quincke() {
  const { p, set, spec } = useParams()
  useTicker(12)
  const [liq, setLiq] = useState<QuinckeId>('mncl2')
  const molar = liq === 'water' ? 0 : p.molar
  const B = electromagnetB(TURNS, p.current, p.gap / 1000)
  const chi = quinckeChi(liq, molar), rho = quinckeRho(liq, molar)
  const hEq = quinckeRise(chi, B, rho)
  const h = useRef(0)
  useFrame((_, dt) => { h.current += (hEq - h.current) * Math.min(1, dt / 0.6) }) // viscous settling of the meniscus (~0.6 s)
  const obs = useObservations<{ I: number; B: number; B2: number; h: number }>()
  const fit = useMemo(() => linfit(obs.rows.map((o) => [o.B2, o.h] as [number, number])), [obs.rows])
  const chiMeas = fit ? (fit.m * 2 * MU_0 * rho * 9.81) + 3.7e-7 : null
  const S = 40 // scene units per metre (exaggerates the mm rise)
  const level = 0.6 + h.current * S
  return (
    <SimLayout
      camera={{ position: [0.6, 1.0, 2.0], target: [0, 0.6, 0] }}
      scene={<group>
        <Bench width={2.6} depth={1.4} />
        {/* Electromagnet pole pieces around the narrow arm. */}
        {[-1, 1].map((sgn) => <group key={sgn}>
          <mesh position={[sgn * (0.05 + p.gap / 2000 * 3), 0.6, 0]}><boxGeometry args={[0.08, 0.3, 0.3]} /><meshStandardMaterial color='#475569' metalness={0.8} /></mesh>
          <mesh position={[sgn * 0.35, 0.6, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.13, 0.13, 0.45, 24]} /><meshStandardMaterial color='#b45309' metalness={0.6} /></mesh>
        </group>)}
        {/* U-tube: narrow arm between the poles, wide reservoir arm to the side. */}
        <mesh position={[0, 0.65, 0]}><cylinderGeometry args={[0.02, 0.02, 0.7, 16, 1, true]} /><meshPhysicalMaterial color='#e0f2fe' transparent opacity={0.35} side={2} /></mesh>
        <mesh position={[0, (0.3 + level) / 2, 0]}><cylinderGeometry args={[0.017, 0.017, Math.max(0.01, level - 0.3), 16]} /><meshStandardMaterial color={liq === 'water' ? '#bae6fd' : liq === 'mncl2' ? '#f9a8d4' : liq === 'fecl3' ? '#f59e0b' : '#38bdf8'} transparent opacity={0.85} /></mesh>
        <mesh position={[0.75, 0.45, 0]}><cylinderGeometry args={[0.12, 0.12, 0.4, 24, 1, true]} /><meshPhysicalMaterial color='#e0f2fe' transparent opacity={0.3} side={2} /></mesh>
        <mesh position={[0.75, 0.45, 0]}><cylinderGeometry args={[0.11, 0.11, 0.3, 24]} /><meshStandardMaterial color={liq === 'water' ? '#bae6fd' : liq === 'mncl2' ? '#f9a8d4' : liq === 'fecl3' ? '#f59e0b' : '#38bdf8'} transparent opacity={0.6} /></mesh>
        <mesh position={[0.37, 0.27, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.015, 0.015, 0.75, 8]} /><meshPhysicalMaterial color='#e0f2fe' transparent opacity={0.4} /></mesh>
        <mesh position={[0, 0.6, 0.02]}><planeGeometry args={[0.08, 0.002]} /><meshBasicMaterial color='#0f172a' /></mesh>
        <Label position={[-0.18, 0.6, 0.1]} small always>field-off level</Label>
        <Meter3D position={[-0.9, 0.35, 0.3]} label='Gauss meter' value={B} unit='T' digits={3} />
        <Meter3D position={[-0.9, 0.85, 0.3]} label='Travelling microscope' value={h.current * 1000} unit='mm' digits={3} />
      </group>}
      graph={<Graph title='Rise against B²' xLabel='B² (T²)' yLabel='h (mm)' series={[{ label: 'Readings', color: '#dc2626', dots: true, width: 0, points: obs.rows.map((o) => [o.B2, o.h * 1000] as [number, number]).sort((a, b) => a[0] - b[0]) }, ...(fit ? [{ label: 'fit', color: '#2563eb', dashed: true, points: [[0, fit.c * 1000], [3.3, (fit.c + 3.3 * fit.m) * 1000]] as [number, number][] }] : [])]} height={160} />}
      controls={<div className='space-y-3'>
        <Select label='Liquid' value={liq} onChange={(v) => { setLiq(v); obs.clear() }} options={(Object.keys(QUINCKE_LIQUIDS) as QuinckeId[]).map((k) => ({ value: k, label: QUINCKE_LIQUIDS[k].name }))} />
        {liq !== 'water' && <Slider spec={spec('molar')} value={p.molar} onChange={(v) => { set('molar', v); obs.clear() }} />}
        <Slider spec={spec('current')} value={p.current} onChange={(v) => set('current', v)} />
        <Slider spec={spec('gap')} value={p.gap} onChange={(v) => set('gap', v)} />
        <Btn tone='primary' onClick={() => obs.add({ I: p.current, B, B2: B * B, h: h.current })}>Record B and h</Btn>
        <ObsTable columns={[{ key: 'I', label: 'I (A)', digits: 2 }, { key: 'B', label: 'B (T)', digits: 3 }, { key: 'h', label: 'h (m)' }]} rows={obs.rows} onClear={obs.clear} file='quincke' />
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Field in the gap' value={B} unit='T' />
        <Readout label='Meniscus rise h' value={h.current * 1000} unit='mm' strong />
        <Readout label='Solution density' value={rho} unit='kg/m³' />
        <Readout label='χ from your slope' value={chiMeas !== null ? chiMeas.toExponential(3) : null} strong hint={`Reference ${chi.toExponential(3)}`} />
        {chiMeas !== null && molar > 0 && <Readout label='Molar susceptibility' value={((chiMeas + 9.04e-6) / (molar * 1000)).toExponential(3)} unit='m³/mol' />}
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>Paramagnetic solutions are pulled into the field and rise; pure water (diamagnetic) is pushed down very slightly.</li><li>h is proportional to B²: doubling the field quadruples the rise until the iron saturates.</li><li>Stronger solutions contain more paramagnetic ions, so χ grows with concentration.</li></ul>}
    />
  )
}
