/**
 * Michelson interferometer with circular fringes on a screen. Modes: the laser wavelength from mirror travel
 * (N = 2d/λ), and a glass plate's refractive index from fringes counted while it rotates.
 */
import { useState } from 'react'
import { SimLayout } from '../../../engine/Shell'
import { Graph } from '../../../engine/Graph'
import { Btn, Note, Readout, Segmented, Select, Slider } from '../../../engine/ui'
import { useParams } from '../../../engine/core'
import { Bench, Label, Polyline, wavelengthToColor } from '../../../engine/three'
import { ObsTable, PatternScreen, hexToRgb, useObservations } from '../../instruments'
import { GLASSES, LASERS, michelsonI, plateIndexApprox, plateIndexFromFringes, plateOPD, type GlassId, type LaserId } from '../../science/laser'
import { linfit } from '../../science/heatlab'

const D0 = 0.6e-3 // base path difference (m) so that several rings are visible
const THETA_MAX = 0.1 // rad at the edge of the screen (after the expanding lens)
type Mode = 'wavelength' | 'plate'

export default function Michelson({ initialMode }: { initialMode?: string }) {
  const { p, set, spec } = useParams()
  const [mode, setMode] = useState<Mode>(initialMode === 'plate' ? 'plate' : 'wavelength')
  const [laser, setLaser] = useState<LaserId>('hene')
  const [glass, setGlass] = useState<GlassId | 'unknown'>('unknown')
  const [unknownN] = useState(() => 1.45 + Math.round(Math.random() * 300) / 1000)
  const lam = LASERS[laser].nm * 1e-9
  const nPlate = glass === 'unknown' ? unknownN : GLASSES[glass].n
  const t = p.thickness * 1e-3
  const i = (p.plateAngle * Math.PI) / 180
  const delta = D0 + 2 * p.mirror * 1e-6 + (mode === 'plate' ? plateOPD(t, nPlate, i) : 0)
  // Fringe counter at the centre of the pattern: counts whole fringes passing since it was zeroed.
  const [zero, setZero] = useState(delta)
  const N = Math.floor(Math.abs(delta - zero) / lam + 1e-9)
  const obs = useObservations<{ d: number; N: number }>()
  const plateObs = useObservations<{ i: number; N: number; n: number; nApprox: number }>()
  const fit = obs.rows.length >= 2 ? linfit(obs.rows.map((r) => [r.N, r.d] as [number, number])) : null // d (µm) vs N
  const lamMeas = fit ? 2 * fit.m * 1000 : null // nm
  const colour = wavelengthToColor(LASERS[laser].nm)
  const rgb = hexToRgb(colour)
  const nFromN = N > 0 && i > 0 ? plateIndexFromFringes(N, lam, t, i) : null
  return (
    <SimLayout
      camera={{ position: [0, 1.8, 2.2], target: [0, 0.3, 0] }}
      scene={<group>
        <Bench width={3} depth={2.2} />
        <mesh position={[-1.1, 0.3, 0]}><boxGeometry args={[0.5, 0.14, 0.14]} /><meshStandardMaterial color='#1f2937' /></mesh>
        <Label position={[-1.1, 0.45, 0]} small always>{LASERS[laser].name}</Label>
        <Polyline points={[[-0.85, 0.3, 0], [0, 0.3, 0]]} color={colour} radius={0.006} />
        {/* Beam splitter */}
        <mesh position={[0, 0.3, 0]} rotation={[0, Math.PI / 4, 0]}><boxGeometry args={[0.2, 0.2, 0.01]} /><meshPhysicalMaterial color='#c7d2fe' transparent opacity={0.45} /></mesh>
        {/* Movable mirror M1 (along +x) and fixed mirror M2 (along −z) */}
        <Polyline points={[[0, 0.3, 0], [0.75 + p.mirror * 0.004, 0.3, 0]]} color={colour} radius={0.004} opacity={0.7} />
        <mesh position={[0.78 + p.mirror * 0.004, 0.3, 0]}><boxGeometry args={[0.02, 0.2, 0.2]} /><meshStandardMaterial color='#e5e7eb' metalness={1} roughness={0.05} /></mesh>
        <Label position={[0.8, 0.5, 0]} small always>M₁ (micrometer)</Label>
        <Polyline points={[[0, 0.3, 0], [0, 0.3, -0.75]]} color={colour} radius={0.004} opacity={0.7} />
        <mesh position={[0, 0.3, -0.78]}><boxGeometry args={[0.2, 0.2, 0.02]} /><meshStandardMaterial color='#e5e7eb' metalness={1} roughness={0.05} /></mesh>
        {mode === 'plate' && <mesh position={[0, 0.3, -0.4]} rotation={[0, i, 0]}><boxGeometry args={[0.16, 0.16, Math.max(0.01, p.thickness * 0.01)]} /><meshPhysicalMaterial color='#a5f3fc' transparent opacity={0.5} /></mesh>}
        {/* Compensating path to the screen */}
        <Polyline points={[[0, 0.3, 0], [0, 0.3, 0.75]]} color={colour} radius={0.006} />
        <PatternScreen position={[0, 0.35, 0.85]} size={0.5} res={220} round version={`${delta.toExponential(6)}|${laser}`} color={rgb} intensity={(u, v) => michelsonI(delta, THETA_MAX * Math.hypot(u, v), lam)} />
        <Label position={[0, 0.65, 0.85]} small always>screen · counter {N}</Label>
      </group>}
      graph={mode === 'wavelength'
        ? <Graph title='Mirror travel against fringe count' xLabel='N' yLabel='d (µm)' series={[{ label: 'readings', color: '#dc2626', dots: true, width: 0, points: obs.rows.map((r) => [r.N, r.d] as [number, number]) }, ...(fit ? [{ label: 'fit', color: '#2563eb', dashed: true, points: [[0, fit.c], [Math.max(...obs.rows.map((r) => r.N)), fit.c + fit.m * Math.max(...obs.rows.map((r) => r.N))]] as [number, number][] }] : [])]} height={150} />
        : <Graph title='Fringes against plate angle' xLabel='i (°)' yLabel='N' series={[{ label: 'readings', color: '#dc2626', dots: true, width: 0, points: plateObs.rows.map((r) => [r.i, r.N] as [number, number]) }]} height={150} legend={false} />}
      controls={<div className='space-y-3'>
        <Segmented label='Experiment' value={mode} onChange={(m) => { setMode(m); set('plateAngle', 0); set('mirror', 0); setZero(D0) }} options={[{ value: 'wavelength', label: 'Wavelength' }, { value: 'plate', label: 'Glass plate index' }]} />
        <Select label='Source' value={laser} onChange={(l) => { setLaser(l); obs.clear() }} options={(Object.keys(LASERS) as LaserId[]).map((k) => ({ value: k, label: LASERS[k].name }))} />
        {mode === 'wavelength' ? <>
          <Slider spec={spec('mirror')} value={p.mirror} onChange={(v) => set('mirror', v)} />
          <div className='flex gap-2'><Btn onClick={() => setZero(delta)}>Zero counter</Btn><Btn tone='primary' onClick={() => obs.add({ d: p.mirror, N })}>Record (d, N)</Btn></div>
          <ObsTable columns={[{ key: 'd', label: 'd (µm)', digits: 3 }, { key: 'N', label: 'N', digits: 0 }]} rows={obs.rows} onClear={obs.clear} file='michelson-wavelength' />
          <Note>Zero the counter with the mirror at 0, then advance the mirror and record d at several counts.</Note>
        </> : <>
          <Select label='Plate' value={glass} onChange={(g) => { setGlass(g); plateObs.clear() }} options={[{ value: 'unknown', label: 'Unknown plate' }, ...(Object.keys(GLASSES) as GlassId[]).filter((k) => k !== 'water').map((k) => ({ value: k as GlassId | 'unknown', label: GLASSES[k].name }))]} />
          <Slider spec={spec('thickness')} value={p.thickness} onChange={(v) => set('thickness', v)} />
          <Slider spec={spec('plateAngle')} value={p.plateAngle} onChange={(v) => set('plateAngle', v)} />
          <div className='flex gap-2'><Btn onClick={() => { set('plateAngle', 0); setZero(D0 + 2 * p.mirror * 1e-6) }}>Plate normal + zero counter</Btn><Btn tone='primary' disabled={N === 0 || nFromN === null} onClick={() => nFromN !== null && plateObs.add({ i: p.plateAngle, N, n: nFromN, nApprox: plateIndexApprox(N, lam, t, i) })}>Record</Btn></div>
          <ObsTable columns={[{ key: 'i', label: 'i (°)', digits: 2 }, { key: 'N', label: 'N', digits: 0 }, { key: 'n', label: 'n (exact)', digits: 4 }, { key: 'nApprox', label: 'n (approx.)', digits: 4 }]} rows={plateObs.rows} onClear={plateObs.clear} file='michelson-plate' />
        </>}
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Fringes counted N' value={N} digits={0} strong />
        <Readout label='Path difference Δ' value={delta * 1e3} unit='mm' digits={5} />
        {mode === 'wavelength' ? <>
          <Readout label='λ = 2 × slope(d vs N)' value={lamMeas} unit='nm' strong hint={`Nominal ${LASERS[laser].nm} nm`} />
        </> : <>
          <Readout label='Extra path from the plate' value={plateOPD(t, nPlate, i) * 1e6} unit='µm' />
          <Readout label='n from N (exact formula)' value={nFromN} digits={4} strong />
          <Readout label='Mean n of recorded rows' value={plateObs.rows.length ? plateObs.rows.reduce((s, r) => s + r.n, 0) / plateObs.rows.length : null} digits={4} hint={glass !== 'unknown' ? `Catalogue ${GLASSES[glass].n}` : undefined} />
        </>}
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>Moving M₁ by λ/2 makes one fringe appear or vanish at the centre.</li><li>The rings grow fewer and wider as the path difference falls toward zero.</li><li>The plate adds path slowly at first (∝ i²), so the fringe count rises faster at larger angles.</li></ul>}
    />
  )
}
