/**
 * Numerical aperture of a step-index fibre. Light is launched into a cone of half-angle θ_L. Rays steeper than the
 * acceptance angle leak, and a bend steepens rays by about √(4a/R_b). The output spot on a screen gives NA = r/√(r² + z²).
 */
import { useMemo, useState } from 'react'
import { SimLayout } from '../../../engine/Shell'
import { Graph } from '../../../engine/Graph'
import { Btn, Note, Readout, Select, Slider } from '../../../engine/ui'
import { useParams } from '../../../engine/core'
import { Bench, Label, Polyline, type V3 } from '../../../engine/three'
import { Meter3D, ObsTable, useObservations } from '../../instruments'
import { FIBRES, acceptanceAngle, numericalAperture, vNumber, type FibreId } from '../../science/laser'
import { linfit } from '../../science/heatlab'

const LAMBDA = 632.8e-9

export default function FibreNA() {
  const { p, set, spec } = useParams()
  const [fibre, setFibre] = useState<FibreId>('highNA')
  const F = FIBRES[fibre]
  const NA = numericalAperture(F.n1, F.n2)
  const a = F.core / 2
  const thL = (p.launch * Math.PI) / 180
  const phiC = Math.acos(F.n2 / F.n1) // largest internal ray angle that is still guided
  const delta = Math.sqrt((4 * a) / (p.bend / 100))
  const phiMax = Math.max(0, phiC - delta)
  const thAeff = Math.asin(Math.min(1, F.n1 * Math.sin(phiMax)))
  const thOut = Math.min(thL, thAeff)
  const frac = thL > 1e-6 ? Math.sin(thOut) ** 2 / Math.sin(thL) ** 2 : 1
  const z = p.z / 1000
  const r = z * Math.tan(thOut) + a // spot radius on the screen (m)
  const obs = useObservations<{ z: number; r: number; na: number }>()
  const fit = useMemo(() => (obs.rows.length >= 2 ? linfit(obs.rows.map((o) => [o.z, o.r] as [number, number])) : null), [obs.rows])
  const naFit = fit ? Math.sin(Math.atan(fit.m)) : null
  // Ray picture: magnified straight section, ray at the launch-cone edge.
  const phiL = Math.asin(Math.sin(thL) / F.n1)
  const guided = phiL <= phiMax + 1e-9
  const ray: V3[] = useMemo(() => {
    const pts: V3[] = [[-1.5, 0.35 - Math.tan(thL) * 0.3, 0], [-1.2, 0.35, 0]]
    const R = 0.06, L = 2.2
    let x = -1.2, y = 0, dir = 1
    const slope = Math.tan(phiL) * 6 // exaggerated
    if (slope < 1e-4) { pts.push([-1.2 + L, 0.35, 0]); return pts }
    while (x < -1.2 + L) {
      const dx = (dir > 0 ? R - y : y + R) / slope
      if (!guided && pts.length > 2) { pts.push([x + 0.3, 0.35 + y + dir * 0.25, 0]); break }
      x = Math.min(-1.2 + L, x + dx); y = dir > 0 ? R : -R
      pts.push([x, 0.35 + y, 0]); dir = -dir
    }
    return pts
  }, [phiL, guided, thL])
  const S = 6 // the spot is drawn at 6× its real size on the scene's screen
  return (
    <SimLayout
      camera={{ position: [0, 1.2, 2.6], target: [0.2, 0.35, 0] }}
      scene={<group>
        <Bench width={4} depth={1.4} />
        <mesh position={[-1.9, 0.35, 0]}><boxGeometry args={[0.4, 0.12, 0.12]} /><meshStandardMaterial color='#1f2937' /></mesh>
        <mesh position={[-1.55, 0.35, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.05, 0.03, 0.12, 20]} /><meshStandardMaterial color='#64748b' metalness={0.7} /></mesh>
        {/* Magnified fibre section: cladding and core */}
        <mesh position={[-0.1, 0.35, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.1, 0.1, 2.2, 24, 1, true]} /><meshPhysicalMaterial color='#bae6fd' transparent opacity={0.18} side={2} depthWrite={false} /></mesh>
        <mesh position={[-0.1, 0.35, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.06, 0.06, 2.2, 24, 1, true]} /><meshPhysicalMaterial color='#e0f2fe' transparent opacity={0.3} side={2} depthWrite={false} /></mesh>
        <Polyline points={ray} color='#ef4444' radius={0.005} />
        <Label position={[-0.1, 0.58, 0]} small always>{guided ? 'edge ray guided by total internal reflection' : 'edge ray leaks into the cladding'}</Label>
        {/* Bend loop */}
        <mesh position={[-0.1, 0.05, -0.35]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[Math.min(0.3, 0.02 + p.bend * 0.006), 0.008, 8, 48]} /><meshStandardMaterial color='#f59e0b' /></mesh>
        <Label position={[-0.1, 0.05, -0.1]} small always>bend radius {p.bend} cm</Label>
        {/* Screen with the output spot */}
        <group position={[1.4, 0.4, 0]} rotation={[0, -Math.PI / 2, 0]}>
          <mesh><planeGeometry args={[0.7, 0.7]} /><meshStandardMaterial color='#f8fafc' /></mesh>
          <mesh position={[0, 0, 0.002]}><circleGeometry args={[Math.min(0.34, r * S), 48]} /><meshBasicMaterial color='#ef4444' transparent opacity={Math.min(0.9, 0.2 + 0.7 * frac)} /></mesh>
          {Array.from({ length: 7 }, (_, k) => <mesh key={k} position={[-0.3 + k * 0.1, -0.33, 0.003]}><planeGeometry args={[0.003, 0.03]} /><meshBasicMaterial color='#0f172a' /></mesh>)}
        </group>
        <Label position={[1.4, 0.82, 0]} small always>screen at z = {p.z} mm (scale: 1 division = {(0.1 / S * 1000).toFixed(1)} mm)</Label>
        <Meter3D position={[1.1, 0.95, 0.3]} label='output power' value={frac * 100} unit='%' digits={1} />
      </group>}
      graph={<Graph title='Spot radius against screen distance' xLabel='z (mm)' yLabel='r (mm)' series={[{ label: 'readings', color: '#dc2626', dots: true, width: 0, points: obs.rows.map((o) => [o.z * 1000, o.r * 1000] as [number, number]) }, ...(fit ? [{ label: 'fit', color: '#2563eb', dashed: true, points: [[0, fit.c * 1000], [60, (fit.c + fit.m * 0.06) * 1000]] as [number, number][] }] : [])]} height={150} />}
      controls={<div className='space-y-3'>
        <Select label='Fibre' value={fibre} onChange={(f) => { setFibre(f); obs.clear() }} options={(Object.keys(FIBRES) as FibreId[]).map((k) => ({ value: k, label: FIBRES[k].name }))} />
        <Slider spec={spec('launch')} value={p.launch} onChange={(v) => set('launch', v)} />
        <Slider spec={spec('z')} value={p.z} onChange={(v) => set('z', v)} />
        <Slider spec={spec('bend')} value={p.bend} onChange={(v) => set('bend', v)} />
        <Btn tone='primary' onClick={() => obs.add({ z, r, na: r / Math.hypot(r, z) })}>Measure spot (r, z)</Btn>
        <ObsTable columns={[{ key: 'z', label: 'z (m)', digits: 4 }, { key: 'r', label: 'r (m)', digits: 5 }, { key: 'na', label: 'r/√(r²+z²)', digits: 4 }]} rows={obs.rows} onClear={obs.clear} file='fibre-na' />
        <Note>Overfill the fibre (launch angle above the acceptance angle) with the fibre straight, then measure r at several distances.</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Output cone half-angle' value={(thOut * 180) / Math.PI} unit='°' />
        <Readout label='Transmitted fraction of launched light' value={frac * 100} unit='%' />
        <Readout label='NA from slope of r vs z' value={naFit} digits={4} strong />
        <Readout label='Acceptance angle from NA' value={naFit !== null ? (Math.asin(Math.min(1, naFit)) * 180) / Math.PI : null} unit='°' />
        <Readout label='Theory √(n₁² − n₂²)' value={NA} digits={4} hint={`θ_a = ${((acceptanceAngle(NA) * 180) / Math.PI).toFixed(2)}°`} />
        <Readout label='V number' value={vNumber(a, NA, LAMBDA)} digits={1} hint='≫ 2.405: multimode' />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>Rays launched beyond θ_a are lost; the output cone never exceeds the NA.</li><li>Tight bends strip the steepest rays: the spot shrinks and the power falls.</li></ul>}
    />
  )
}
