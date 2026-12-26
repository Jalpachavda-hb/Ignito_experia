/**
 * Newton's rings seen in reflection through a travelling microscope. The student steps the cross-wire across
 * the dark rings; D² against n gives λ (air film) or μ (liquid film).
 */
import { useState } from 'react'
import { SimLayout } from '../../../engine/Shell'
import { Graph } from '../../../engine/Graph'
import { Btn, Note, Readout, Segmented, Select, Slider } from '../../../engine/ui'
import { useParams } from '../../../engine/core'
import { Bench, Label } from '../../../engine/three'
import { ObsTable, PatternScreen, useObservations } from '../../instruments'
import { RING_LIQUIDS, ringsI, type RingLiquidId } from '../../science/laser'
import { linfit } from '../../science/heatlab'

const LAMBDA = 589.3e-9
const WINDOW = 1.0e-3 // microscope field half-width (m)
type Mode = 'wavelength' | 'liquid'

export default function NewtonsRings({ initialMode }: { initialMode?: string }) {
  const { p, set, spec } = useParams()
  const [mode, setMode] = useState<Mode>(initialMode === 'liquid' ? 'liquid' : 'wavelength')
  const [liq, setLiq] = useState<RingLiquidId>('water')
  const medium: RingLiquidId = mode === 'wavelength' ? 'air' : liq
  const mu = RING_LIQUIDS[medium].n
  const R = p.R / 100
  const x0 = p.cross / 1000
  const [ringN, setRingN] = useState(10)
  const [left, setLeft] = useState<number | null>(null)
  const obs = useObservations<{ medium: string; n: number; xL: number; xR: number; D2: number }>()
  const slopeFor = (name: string) => { const rows = obs.rows.filter((r) => r.medium === name); return rows.length >= 2 ? linfit(rows.map((r) => [r.n, r.D2] as [number, number])) : null }
  const fAir = slopeFor(RING_LIQUIDS.air.name)
  const fLiq = mode === 'liquid' ? slopeFor(RING_LIQUIDS[liq].name) : null
  const lamMeas = fAir ? (fAir.m * 1e-6) / (4 * R) : null // D² in mm²
  const muMeas = fAir && fLiq ? fAir.m / fLiq.m : null
  const series = [RING_LIQUIDS.air.name, ...(mode === 'liquid' ? [RING_LIQUIDS[liq].name] : [])].map((name, k) => ({ label: name, color: k ? '#2563eb' : '#dc2626', dots: true, points: obs.rows.filter((r) => r.medium === name).map((r) => [r.n, r.D2] as [number, number]) }))
  return (
    <SimLayout
      camera={{ position: [0.3, 1.0, 1.6], target: [0, 0.35, 0] }}
      scene={<group>
        <Bench width={2.4} depth={1.6} />
        <mesh position={[0, 0.1, 0]}><boxGeometry args={[0.5, 0.03, 0.4]} /><meshStandardMaterial color='#94a3b8' metalness={0.5} /></mesh>
        <mesh position={[0, 0.12, 0]} scale={[1, 0.25, 1]}><sphereGeometry args={[0.12, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2]} /><meshPhysicalMaterial color='#e0f2fe' transmission={0.85} transparent opacity={0.6} /></mesh>
        <mesh position={[0, 0.32, 0.05]} rotation={[Math.PI / 4, 0, 0]}><boxGeometry args={[0.2, 0.2, 0.01]} /><meshPhysicalMaterial color='#c7d2fe' transparent opacity={0.4} /></mesh>
        <mesh position={[0, 0.32, 0.6]}><sphereGeometry args={[0.07, 16, 12]} /><meshStandardMaterial color='#fde68a' emissive='#f59e0b' emissiveIntensity={1.5} /></mesh>
        <Label position={[0, 0.45, 0.6]} small always>sodium lamp</Label>
        <group position={[x0 * 40, 0, 0]}>
          <mesh position={[0, 0.65, 0]}><cylinderGeometry args={[0.04, 0.05, 0.45, 16]} /><meshStandardMaterial color='#1f2937' /></mesh>
          <Label position={[0, 0.95, 0]} small always>travelling microscope {p.cross.toFixed(3)} mm</Label>
        </group>
        <PatternScreen position={[0.75, 0.55, 0]} rotation={[0, -0.5, 0]} size={0.45} res={220} round version={`${x0}|${R}|${mu}`} color={[255, 196, 64]} intensity={(u, v) => {
          if (Math.abs(u) < 0.006 || Math.abs(v) < 0.006) return 0.05 // cross-wires
          const x = x0 + u * WINDOW, y = v * WINDOW
          return 0.05 + 0.95 * ringsI(Math.hypot(x, y), R, mu, LAMBDA)
        }} />
        <Label position={[0.75, 0.85, 0]} small always>eyepiece view</Label>
      </group>}
      graph={<Graph title='D² against ring number' xLabel='n' yLabel='D² (mm²)' series={series} height={160} />}
      controls={<div className='space-y-3'>
        <Segmented label='Experiment' value={mode} onChange={(m) => { setMode(m); setLeft(null) }} options={[{ value: 'wavelength', label: 'Wavelength (air film)' }, { value: 'liquid', label: 'Liquid index' }]} />
        {mode === 'liquid' && <Select label='Liquid in the gap' value={liq} onChange={(l) => { setLiq(l); setLeft(null) }} options={(Object.keys(RING_LIQUIDS) as RingLiquidId[]).filter((k) => k !== 'air').map((k) => ({ value: k, label: RING_LIQUIDS[k].name }))} />}
        {mode === 'liquid' && <Note>Record the air rings first (switch to Wavelength), then the liquid rings: μ = slope_air / slope_liquid.</Note>}
        <Slider spec={spec('R')} value={p.R} onChange={(v) => { set('R', v); obs.clear() }} />
        <Slider spec={spec('cross')} value={p.cross} onChange={(v) => set('cross', v)} />
        <Select label='Ring number on the cross-wire' value={String(ringN)} onChange={(v) => setRingN(+v)} options={Array.from({ length: 20 }, (_, k) => ({ value: String(k + 1), label: `Dark ring ${k + 1}` }))} />
        <div className='flex flex-wrap gap-2'>
          <Btn onClick={() => setLeft(p.cross)}>Record left edge</Btn>
          <Btn tone='primary' disabled={left === null} onClick={() => { if (left === null) return; const D = Math.abs(p.cross - left); obs.add({ medium: RING_LIQUIDS[medium].name, n: ringN, xL: left, xR: p.cross, D2: D * D }); setLeft(null) }}>Record right edge</Btn>
        </div>
        {left !== null && <Note>Left of ring {ringN} at {left.toFixed(3)} mm. Now cross to the same ring on the right.</Note>}
        <ObsTable columns={[{ key: 'medium', label: 'film' }, { key: 'n', label: 'n', digits: 0 }, { key: 'xL', label: 'left (mm)', digits: 3 }, { key: 'xR', label: 'right (mm)', digits: 3 }, { key: 'D2', label: 'D² (mm²)', digits: 4 }]} rows={obs.rows} onClear={obs.clear} file='newtons-rings' />
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Film thickness under cross-wire' value={(x0 * x0) / (2 * R) * 1e9} unit='nm' />
        <Readout label='Slope (air)' value={fAir ? fAir.m : null} unit='mm²/ring' />
        <Readout label='λ = slope/(4R)' value={lamMeas !== null ? lamMeas * 1e9 : null} unit='nm' strong hint='Sodium D mean 589.3 nm' />
        {mode === 'liquid' && <Readout label='μ = slope_air/slope_liquid' value={muMeas} digits={4} strong />}
        <Readout label='Dark rings out to the cross-wire' value={Math.floor((2 * mu * ((x0 * x0) / (2 * R))) / LAMBDA)} digits={0} hint='count them as you step outward' />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>The centre is dark: the reflection from the plate gains a half-wave phase change.</li><li>Rings crowd together outward because the film thickness grows as r².</li><li>A liquid shrinks every ring diameter by √μ.</li></ul>}
    />
  )
}
