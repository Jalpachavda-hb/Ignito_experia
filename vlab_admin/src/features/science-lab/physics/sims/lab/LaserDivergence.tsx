/**
 * Gaussian laser beam. A slit photodetector is scanned across the beam at distance z. The 1/e² radius comes from a
 * Gaussian fit to the student's readings (ln P against x²); the divergence comes from radii at two distances.
 */
import { useMemo, useRef, useState } from 'react'
import { SimLayout } from '../../../engine/Shell'
import { Graph } from '../../../engine/Graph'
import { Btn, Note, Readout, Select, Slider } from '../../../engine/ui'
import { useParams, useSimFrame } from '../../../engine/core'
import { Bench, Label, Polyline, wavelengthToColor } from '../../../engine/three'
import { Meter3D, ObsTable, useObservations } from '../../instruments'
import { LASERS, beamW, focusedWaist, gaussI, halfDivergence, rayleigh, type LaserId } from '../../science/laser'
import { linfit } from '../../science/heatlab'

const Z_LENS = 0.5 // m from the laser waist
const SLIT = 10e-6 // m
const P_TOT = 1e-3 // W

/** Beam radius at z with an optional thin lens at Z_LENS (far-field approximation for the new waist at the focus). */
function radiusAt(z: number, w0: number, lam: number, M2: number, f: number) {
  if (f <= 0 || z <= Z_LENS) return beamW(z, w0, lam, M2)
  const wL = beamW(Z_LENS, w0, lam, M2)
  const w0p = focusedWaist(wL, f, lam, M2)
  return beamW(z - Z_LENS - f, w0p, lam, M2)
}

export default function LaserDivergence() {
  const { p, set, spec } = useParams()
  const [laser, setLaser] = useState<Exclude<LaserId, 'sodium'>>('hene')
  const lam = LASERS[laser].nm * 1e-9
  const w0 = LASERS[laser].w0mm * 1e-3
  const f = p.lensF / 1000
  const w = radiusAt(p.z, w0, lam, p.M2, f)
  const x = p.scan / 1000
  const P = ((P_TOT * Math.sqrt(2 / Math.PI)) / w) * SLIT * gaussI(x, w) // W through the slit
  const obs = useObservations<{ z: number; x: number; P: number }>()
  // Play scans the detector from −8 mm to +8 mm, recording a reading every 0.1 s.
  const acc = useRef(0)
  useSimFrame((dt) => {
    acc.current += dt
    if (acc.current < 0.1) return
    acc.current = 0
    const step = Math.max(0.01, Math.min(0.2, (w * 1000) / 10))
    const nx = p.scan + step > 8 ? -8 : +(p.scan + step).toFixed(3)
    set('scan', nx)
    const xn = nx / 1000
    const Pn = ((P_TOT * Math.sqrt(2 / Math.PI)) / w) * SLIT * gaussI(xn, w)
    if (Pn > 1e-9) obs.add({ z: p.z, x: nx, P: Pn * 1e6 })
  })
  // Fit each distance: ln P = ln P₀ − 2x²/w², so w = √(−2/slope).
  const fits = useMemo(() => {
    const byZ = new Map<number, { x: number; P: number }[]>()
    for (const r of obs.rows) { const k = +r.z.toFixed(3); if (!byZ.has(k)) byZ.set(k, []); byZ.get(k)!.push(r) }
    const out: { z: number; w: number }[] = []
    for (const [z, rows] of byZ) {
      const good = rows.filter((r) => r.P > 0)
      if (good.length < 4) continue
      const fit = linfit(good.map((r) => [(r.x / 1000) ** 2, Math.log(r.P)] as [number, number]))
      if (fit && fit.m < 0) out.push({ z, w: Math.sqrt(-2 / fit.m) })
    }
    return out.sort((a, b) => a.z - b.z)
  }, [obs.rows])
  const div = fits.length >= 2 ? (fits[fits.length - 1].w - fits[0].w) / (fits[fits.length - 1].z - fits[0].z) : null
  const cur = obs.rows.filter((r) => Math.abs(r.z - p.z) < 1e-6)
  const colour = wavelengthToColor(LASERS[laser].nm)
  const zs = Array.from({ length: 41 }, (_, k) => (k / 40) * Math.max(p.z, 1))
  return (
    <SimLayout
      camera={{ position: [0, 1.2, 2.6], target: [0, 0.3, 0] }}
      scene={<group>
        <Bench width={4.4} depth={1.2} />
        <mesh position={[-1.9, 0.3, 0]}><boxGeometry args={[0.4, 0.14, 0.14]} /><meshStandardMaterial color='#1f2937' /></mesh>
        {/* Beam envelope drawn to an exaggerated transverse scale (×50) */}
        <Polyline points={zs.map((z) => [-1.7 + (z / Math.max(p.z, 1)) * 3.4, 0.3 + 50 * radiusAt(z, w0, lam, p.M2, f), 0] as [number, number, number])} color={colour} radius={0.004} />
        <Polyline points={zs.map((z) => [-1.7 + (z / Math.max(p.z, 1)) * 3.4, 0.3 - 50 * radiusAt(z, w0, lam, p.M2, f), 0] as [number, number, number])} color={colour} radius={0.004} />
        {f > 0 && <mesh position={[-1.7 + (Z_LENS / Math.max(p.z, 1)) * 3.4, 0.3, 0]} rotation={[0, 0, Math.PI / 2]} scale={[1, 0.15, 1]}><sphereGeometry args={[0.1, 20, 12]} /><meshPhysicalMaterial color='#e0f2fe' transparent opacity={0.6} /></mesh>}
        <group position={[1.7, 0.3, 0]}>
          <mesh position={[0, 0, x * 50]}><boxGeometry args={[0.04, 0.2, 0.02]} /><meshStandardMaterial color='#334155' /></mesh>
          <Label position={[0, 0.2, 0]} small always>slit detector at z = {p.z.toFixed(2)} m</Label>
        </group>
        <Meter3D position={[1.7, 0.7, 0.2]} label='power meter' value={P * 1e6} unit='µW' digits={3} />
        <Label position={[0, -0.05, 0.5]} small always>transverse scale ×50</Label>
      </group>}
      graph={<Graph title={`Profile at z = ${p.z.toFixed(2)} m`} xLabel='x (mm)' yLabel='P (µW)' series={[{ label: 'readings', color: '#dc2626', dots: true, width: 0, points: cur.map((r) => [r.x, r.P] as [number, number]) }]} markers={[{ x: p.scan, y: P * 1e6 }]} height={160} legend={false} />}
      controls={<div className='space-y-3'>
        <Select label='Laser' value={laser} onChange={(l) => { setLaser(l); obs.clear() }} options={(['hene', 'green', 'diode'] as const).map((k) => ({ value: k, label: LASERS[k].name }))} />
        <Slider spec={spec('z')} value={p.z} onChange={(v) => set('z', v)} />
        <Slider spec={spec('scan')} value={p.scan} onChange={(v) => set('scan', v)} />
        <Slider spec={spec('M2')} value={p.M2} onChange={(v) => { set('M2', v); obs.clear() }} />
        <Slider spec={spec('lensF')} value={p.lensF} onChange={(v) => { set('lensF', v); obs.clear() }} />
        <Btn tone='primary' onClick={() => obs.add({ z: p.z, x: p.scan, P: P * 1e6 })}>Record reading</Btn>
        <ObsTable columns={[{ key: 'z', label: 'z (m)', digits: 2 }, { key: 'x', label: 'x (mm)', digits: 3 }, { key: 'P', label: 'P (µW)', digits: 4 }]} rows={obs.rows} onClear={obs.clear} file='laser-divergence' />
        <Note>Press Play to scan automatically. Scan at two or more distances; each distance needs at least four readings above zero.</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Power through slit' value={P * 1e6} unit='µW' />
        {fits.map((q) => <Readout key={q.z} label={`1/e² diameter at ${q.z.toFixed(2)} m`} value={2 * q.w * 1000} unit='mm' />)}
        <Readout label='Full divergence 2θ = (d₂ − d₁)/(z₂ − z₁)' value={div !== null ? 2 * div * 1000 : null} unit='mrad' strong hint={f > 0 ? 'Measure both distances beyond the focus' : undefined} />
        <Readout label='Waist from far-field θ: w₀ = M²λ/(πθ)' value={div !== null && div > 0 ? ((p.M2 * lam) / (Math.PI * div)) * 1000 : null} unit='mm' />
        <Readout label='Rayleigh range z_R' value={rayleigh(w0, lam, p.M2)} unit='m' hint={`theory θ = ${(halfDivergence(w0, lam, p.M2) * 1000).toFixed(3)} mrad`} />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>Beyond the Rayleigh range the diameter grows linearly with distance.</li><li>A short-focus lens gives a tiny waist but a large divergence after it: w₀θ is conserved.</li></ul>}
    />
  )
}
