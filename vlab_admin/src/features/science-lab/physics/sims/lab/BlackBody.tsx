/** Stefan's law with a tungsten filament lamp: V and I give the power and (via R/R₀) the filament temperature. */
import { useMemo, useRef } from 'react'
// Frames are relayed through the simulation clock: this component is rendered outside the <Canvas>.
import { useAnyFrame as useFrame } from '../../../engine/core'
import * as THREE from 'three'
import { SimLayout } from '../../../engine/Shell'
import { Graph } from '../../../engine/Graph'
import { Btn, Note, Readout, Slider } from '../../../engine/ui'
import { useParams } from '../../../engine/core'
import { Bench, Label, wavelengthToColor } from '../../../engine/three'
import { Meter3D, ObsTable, useObservations } from '../../instruments'
import { SIGMA_SB, filamentSteady, linfit, planck, wienPeakNm } from '../../science/heatlab'

const R0 = 0.45 // cold resistance at 20 °C (Ω), a 12 V / 21 W lamp
/** Approximate sRGB colour of a black body at T kelvin (Tanner Helland fit). */
export function kelvinColour(T: number) {
  const t = T / 100
  const r = t <= 66 ? 255 : 329.7 * (t - 60) ** -0.1332
  const g = t <= 66 ? 99.47 * Math.log(t) - 161.12 : 288.12 * (t - 60) ** -0.0755
  const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04
  const c = (v: number) => Math.max(0, Math.min(255, v)) / 255
  return new THREE.Color(c(r), c(g), c(b))
}

export default function BlackBody() {
  const { p, set, spec } = useParams()
  const A = p.area * 1e-6
  const s = filamentSteady(p.voltage, R0, A, p.eps)
  const obs = useObservations<{ V: number; I: number; R: number; T: number; P: number; sigma: number }>()
  const fit = useMemo(() => linfit(obs.rows.map((r) => [Math.log10(r.T), Math.log10(r.P)] as [number, number])), [obs.rows])
  const meanSigma = obs.rows.length ? obs.rows.reduce((a, r) => a + r.sigma, 0) / obs.rows.length : null
  const spectrum: [number, number][] = useMemo(() => Array.from({ length: 141 }, (_, i) => { const nm = 200 + i * 20; return [nm, planck(nm * 1e-9, s.T) / 1e12] }), [s.T])
  const glow = useRef<THREE.MeshStandardMaterial>(null)
  const light = useRef<THREE.PointLight>(null)
  const shown = useRef(293)
  useFrame((_, dt) => {
    // The filament's thermal time constant (~0.3 s) makes the glow follow the steady temperature smoothly.
    shown.current += (s.T - shown.current) * Math.min(1, dt / 0.3)
    const T = shown.current
    const vis = Math.max(0, (T - 900) / 2000)
    glow.current?.emissive.copy(kelvinColour(T))
    if (glow.current) glow.current.emissiveIntensity = vis * 3
    if (light.current) { light.current.intensity = vis * vis * 6; light.current.color.copy(kelvinColour(T)) }
  })
  const coil = useMemo(() => {
    const pts: THREE.Vector3[] = []
    for (let i = 0; i <= 240; i++) { const a = (i / 240) * Math.PI * 2 * 12; pts.push(new THREE.Vector3(-0.18 + (i / 240) * 0.36, Math.cos(a) * 0.03, Math.sin(a) * 0.03)) }
    return new THREE.CatmullRomCurve3(pts)
  }, [])
  return (
    <SimLayout
      camera={{ position: [0, 1.6, 3.4], target: [0, 0.9, 0] }}
      scene={<group>
        <Bench width={4} depth={1.6} />
        <group position={[0, 1.1, 0]}>
          <mesh><sphereGeometry args={[0.32, 32, 24]} /><meshPhysicalMaterial color='#f8fafc' transparent opacity={0.18} roughness={0.05} depthWrite={false} /></mesh>
          <mesh><tubeGeometry args={[coil, 240, 0.006, 6, false]} /><meshStandardMaterial ref={glow} color='#52525b' emissive='#000000' /></mesh>
          {[-0.18, 0.18].map((x) => <mesh key={x} position={[x, -0.18, 0]}><cylinderGeometry args={[0.005, 0.005, 0.36, 6]} /><meshStandardMaterial color='#94a3b8' /></mesh>)}
          <mesh position={[0, -0.42, 0]}><cylinderGeometry args={[0.12, 0.14, 0.22, 24]} /><meshStandardMaterial color='#a1a1aa' metalness={0.7} /></mesh>
          <pointLight ref={light} distance={4} />
        </group>
        <mesh position={[-1.4, 0.25, 0.2]}><boxGeometry args={[0.8, 0.4, 0.5]} /><meshStandardMaterial color='#334155' /></mesh>
        <Label position={[-1.4, 0.55, 0.2]} small always>DC supply</Label>
        <Meter3D position={[1.1, 0.35, 0.3]} label='Voltmeter' value={p.voltage} unit='V' digits={2} />
        <Meter3D position={[1.1, 0.85, 0.3]} label='Ammeter' value={s.I} unit='A' digits={3} />
      </group>}
      graph={<div className='grid gap-2 md:grid-cols-2'>
        <Graph title='log P against log T (your readings)' xLabel='log₁₀ T (K)' yLabel='log₁₀ P (W)' series={[{ label: 'Readings', color: '#dc2626', points: obs.rows.map((r) => [Math.log10(r.T), Math.log10(r.P)] as [number, number]).sort((a, b) => a[0] - b[0]), dots: true, width: 0 }, ...(fit ? [{ label: `fit slope ${fit.m.toFixed(2)}`, color: '#2563eb', dashed: true, points: obs.rows.map((r) => Math.log10(r.T)).sort((a, b) => a - b).map((x) => [x, fit.m * x + fit.c] as [number, number]) }] : [])]} height={160} />
        <Graph title={`Planck spectrum at ${s.T.toFixed(0)} K`} xLabel='λ (nm)' yLabel='B (TW·sr⁻¹·m⁻³)' series={[{ label: 'B(λ)', color: '#f97316', points: spectrum }]} vlines={[{ x: 380, label: 'violet' }, { x: 750, label: 'red' }, { x: wienPeakNm(s.T), label: 'λmax' }]} height={160} legend={false} />
      </div>}
      controls={<div className='space-y-3'>
        <Slider spec={spec('voltage')} value={p.voltage} onChange={(v) => set('voltage', v)} />
        <Slider spec={spec('eps')} value={p.eps} onChange={(v) => set('eps', v)} />
        <Slider spec={spec('area')} value={p.area} onChange={(v) => set('area', v)} />
        <Btn tone='primary' onClick={() => obs.add({ V: p.voltage, I: s.I, R: s.R, T: s.T, P: s.P, sigma: s.P / (p.eps * A * (s.T ** 4 - 293.15 ** 4)) })}>Record reading</Btn>
        <ObsTable columns={[{ key: 'V', label: 'V (V)', digits: 2 }, { key: 'I', label: 'I (A)' }, { key: 'R', label: 'R (Ω)' }, { key: 'T', label: 'T (K)', digits: 0 }, { key: 'P', label: 'P (W)', digits: 2 }]} rows={obs.rows} onClear={obs.clear} file='stefan-law' />
        <Note>Cold resistance R₀ = {R0} Ω at 293 K. The temperature is calculated from R/R₀, as in the real experiment.</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Current I' value={s.I} unit='A' />
        <Readout label='Resistance R = V/I' value={s.R} unit='Ω' />
        <Readout label='R/R₀' value={s.R / R0} />
        <Readout label='Filament temperature' value={s.T} unit='K' digits={4} strong />
        <Readout label='Power P = VI' value={s.P} unit='W' strong />
        <Readout label='Peak wavelength (Wien)' value={wienPeakNm(s.T)} unit='nm' />
        {fit && <Readout label='Slope of log P vs log T' value={fit.m} hint='Stefan predicts 4 (well above room temperature)' strong />}
        {meanSigma !== null && <Readout label='σ from your readings' value={meanSigma.toExponential(4)} unit='W·m⁻²·K⁻⁴' hint={`Accepted ${SIGMA_SB.toExponential(4)}`} />}
      </div>}
      liveEquations={<p className='font-mono text-[11px]'>P = εσA(T⁴ − T₀⁴) = {p.eps}·σ·{p.area} mm²·({s.T.toFixed(0)}⁴ − 293⁴) ≈ {s.P.toFixed(2)} W</p>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>The filament glows dull red near 1000 K and white near 2800 K; the spectrum peak moves to shorter wavelengths (Wien).</li><li>Doubling the temperature multiplies the radiated power by about 16.</li><li>Most of the radiation is infrared even when the lamp looks bright: λ_max = {wienPeakNm(s.T).toFixed(0)} nm.</li></ul>}
      overlay={<div className='flex h-3 w-56 overflow-hidden rounded'>{Array.from({ length: 28 }, (_, i) => { const nm = 380 + i * 13.3; return <div key={i} className='flex-1' style={{ background: wavelengthToColor(nm), opacity: Math.min(1, planck(nm * 1e-9, s.T) / Math.max(1e-30, planck(Math.min(750, Math.max(380, wienPeakNm(s.T))) * 1e-9, s.T))) }} /> })}</div>}
    />
  )
}
