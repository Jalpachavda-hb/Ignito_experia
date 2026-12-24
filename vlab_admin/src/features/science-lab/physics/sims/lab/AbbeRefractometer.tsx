/**
 * Abbe refractometer. The eyepiece shows the critical-angle boundary. Its offset from the cross-wires is set by
 * (knob − n). Its colour fringe is set by the sample dispersion minus the compensator's correction.
 */
import { useState } from 'react'
import { SimLayout } from '../../../engine/Shell'
import { Graph } from '../../../engine/Graph'
import { Btn, Note, Readout, Select, Slider } from '../../../engine/ui'
import { useParams } from '../../../engine/core'
import { Bench, Label } from '../../../engine/three'
import { Thermometer3D, ObsTable, useObservations } from '../../instruments'
import { ABBE_SAMPLES, abbeCritical, abbeN, type AbbeId } from '../../science/modernlab'

const PX_PER_N = 3000 // eyepiece pixels per unit of refractive index
/** Compensator setting that cancels a sample's mean dispersion n_F − n_C = (n_D − 1)/V. */
const compNeeded = (D: number) => (D - 0.011) / 0.006

function Eyepiece({ offset, fringe }: { offset: number; fringe: number }) {
  const R = 70
  const y = Math.max(-R, Math.min(R, offset))
  const fw = Math.min(30, Math.abs(fringe))
  return (
    <svg width={2 * R + 8} height={2 * R + 8} className='rounded-full shadow-lg'>
      <defs><clipPath id='abbe-clip'><circle cx={R + 4} cy={R + 4} r={R} /></clipPath></defs>
      <g clipPath='url(#abbe-clip)'>
        <rect x={0} y={0} width={2 * R + 8} height={2 * R + 8} fill='#0b0b0b' />
        <rect x={0} y={0} width={2 * R + 8} height={R + 4 + y} fill='#fef9c3' />
        {fw > 0.5 && <rect x={0} y={R + 4 + y - (fringe > 0 ? fw : 0)} width={2 * R + 8} height={fw} fill={fringe > 0 ? '#ef4444' : '#3b82f6'} opacity={0.7} />}
        {fw > 0.5 && <rect x={0} y={R + 4 + y - (fringe > 0 ? 0 : fw)} width={2 * R + 8} height={fw} fill={fringe > 0 ? '#3b82f6' : '#ef4444'} opacity={0.5} />}
        <line x1={4} y1={4} x2={2 * R + 4} y2={2 * R + 4} stroke='#111827' strokeWidth={1} />
        <line x1={2 * R + 4} y1={4} x2={4} y2={2 * R + 4} stroke='#111827' strokeWidth={1} />
      </g>
      <circle cx={R + 4} cy={R + 4} r={R} fill='none' stroke='#334155' strokeWidth={4} />
    </svg>
  )
}

export default function AbbeRefractometer() {
  const { p, set, spec } = useParams()
  const [sample, setSample] = useState<AbbeId>('water')
  const n = abbeN(sample, p.T, p.brix)
  const D = (ABBE_SAMPLES[sample].nD - 1) / ABBE_SAMPLES[sample].V
  const offset = (p.knob - n) * PX_PER_N
  const fringe = (p.comp - compNeeded(D)) * 0.006 * PX_PER_N
  const aligned = Math.abs(offset) < 1.5
  const sharp = Math.abs(fringe) < 1.5
  const obs = useObservations<{ sample: string; T: number; nT: number; n20: number }>()
  const n20 = p.knob - ABBE_SAMPLES[sample].dndT * (p.T - 20)
  // Sugar: invert n = 1.333 + 0.001427 B + 4.6e-6 B² at 20 °C.
  const brixFrom = (nn: number) => { const a = 4.6e-6, b = 0.001427, c = 1.333 - nn; return (-b + Math.sqrt(b * b - 4 * a * c)) / (2 * a) }
  const sugarRows = obs.rows.filter((r) => r.sample === ABBE_SAMPLES.sugar.name)
  return (
    <SimLayout
      camera={{ position: [0.3, 1.0, 1.8], target: [0, 0.45, 0] }}
      overlay={<div className='space-y-1'><Eyepiece offset={offset} fringe={fringe} /><div className='rounded bg-white/80 px-2 py-0.5 text-[10px] text-slate-700'>Eyepiece field: bring the boundary onto the cross-wires</div></div>}
      scene={<group>
        <Bench width={2.6} depth={1.4} />
        <mesh position={[0, 0.15, 0]}><boxGeometry args={[0.5, 0.2, 0.4]} /><meshStandardMaterial color='#1f2937' /></mesh>
        <group position={[0, 0.45, 0]} rotation={[0, 0, -0.5]}>
          <mesh><cylinderGeometry args={[0.05, 0.05, 0.6, 20]} /><meshStandardMaterial color='#334155' metalness={0.6} /></mesh>
          <mesh position={[0, 0.32, 0]}><cylinderGeometry args={[0.035, 0.035, 0.08, 16]} /><meshStandardMaterial color='#111827' /></mesh>
        </group>
        <mesh position={[-0.2, 0.3, 0.12]} rotation={[0, 0, 0.4]}><boxGeometry args={[0.18, 0.1, 0.12]} /><meshStandardMaterial color='#64748b' metalness={0.5} /></mesh>
        <mesh position={[-0.2, 0.36, 0.12]}><boxGeometry args={[0.16, 0.01, 0.1]} /><meshPhysicalMaterial color='#e0f2fe' transmission={0.8} transparent opacity={0.6} /></mesh>
        <mesh position={[0.28, 0.25, 0.22]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.06, 0.06, 0.04, 24]} /><meshStandardMaterial color='#0f172a' /></mesh>
        <Label position={[0.28, 0.36, 0.25]} small always>index knob</Label>
        <Thermometer3D position={[-0.45, 0.1, 0.1]} T={p.T} min={0} max={50} height={0.5} />
        <mesh position={[-0.7, 0.4, 0.2]}><sphereGeometry args={[0.07, 16, 12]} /><meshStandardMaterial color='#fde68a' emissive='#facc15' emissiveIntensity={1.2} /></mesh>
        <Label position={[-0.7, 0.55, 0.2]} small always>white light</Label>
      </group>}
      graph={<Graph title='Sugar solutions: n against concentration' xLabel='°Bx' yLabel='n' series={[{ label: 'readings', color: '#dc2626', dots: true, width: 0, points: sugarRows.map((r) => [brixFrom(r.n20), r.n20] as [number, number]) }]} height={140} legend={false} />}
      controls={<div className='space-y-3'>
        <Select label='Sample' value={sample} onChange={setSample} options={(Object.keys(ABBE_SAMPLES) as AbbeId[]).map((k) => ({ value: k, label: ABBE_SAMPLES[k].name }))} />
        {sample === 'sugar' && <Slider spec={spec('brix')} value={p.brix} onChange={(v) => set('brix', v)} />}
        <Slider spec={spec('knob')} value={p.knob} onChange={(v) => set('knob', v)} />
        <Slider spec={spec('comp')} value={p.comp} onChange={(v) => set('comp', v)} />
        <Slider spec={spec('T')} value={p.T} onChange={(v) => set('T', v)} />
        <Btn tone='primary' onClick={() => obs.add({ sample: ABBE_SAMPLES[sample].name, T: p.T, nT: p.knob, n20 })}>Record reading</Btn>
        <ObsTable columns={[{ key: 'sample', label: 'Sample' }, { key: 'T', label: 'T (°C)', digits: 1 }, { key: 'nT', label: 'n (read)', digits: 4 }, { key: 'n20', label: 'n₂₀', digits: 4 }]} rows={obs.rows} onClear={obs.clear} file='abbe' />
        <Note>The reading is only valid when the boundary is on the cross-wires and colourless.</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Scale reading' value={p.knob} digits={4} strong />
        <Readout label='Boundary' value={aligned ? 'On the cross-wires' : offset > 0 ? 'Below centre: lower the reading' : 'Above centre: raise the reading'} />
        <Readout label='Boundary colour' value={sharp ? 'Sharp, achromatic' : 'Coloured fringe: turn the compensator'} />
        <Readout label='Corrected to 20 °C' value={n20} digits={4} />
        <Readout label='Critical angle in prism' value={abbeCritical(p.knob)} unit='°' />
        {sample === 'sugar' && <Readout label='Concentration from reading' value={brixFrom(n20)} unit='°Bx' strong />}
        <Readout label='Dispersion n_F − n_C (from compensator)' value={sharp ? 0.011 + 0.006 * p.comp : null} digits={5} />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>Liquids lose index as they warm (dn/dT ≈ −10⁻⁴ to −6×10⁻⁴ /K).</li><li>The compensator setting measures the dispersion: benzene needs far more correction than water.</li></ul>}
    />
  )
}
