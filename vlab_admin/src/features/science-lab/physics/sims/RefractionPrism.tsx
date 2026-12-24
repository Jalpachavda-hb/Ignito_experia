/**
 * Refraction: a laser at a boundary (Snell, Fresnel reflectance, total internal reflection), a
 * prism traced with vector refraction (dispersion with Cauchy indices), and a raindrop (rainbow
 * angles from Descartes rays). All rays are traced, none are drawn from fixed pictures.
 */
import { useMemo, useState } from 'react'
import * as THREE from 'three'
import { SimLayout } from '../../engine/Shell'
import { Note, Readout, Segmented, Select, Slider, Toggle } from '../../engine/ui'
import { Graph } from '../../engine/Graph'
import { useParams } from '../../engine/core'
import { Label, Polyline, wavelengthToColor, type V3 } from '../../engine/three'
import { MEDIA, criticalAngle, deg, fresnel, minDeviation, nAt, prism, rad, rainbowAngle, secondaryRainbowAngle, snell, type MediumId } from '../science/optics'

type P2 = [number, number]
type Mode = 'boundary' | 'prism' | 'rainbow'
const WHITE = [410, 450, 490, 530, 570, 610, 650, 690]
const MEDIUM_OPTS = (Object.keys(MEDIA) as MediumId[]).map((k) => ({ value: k, label: MEDIA[k].name }))

const dot = (a: P2, b: P2) => a[0] * b[0] + a[1] * b[1]
const add = (a: P2, b: P2, k = 1): P2 => [a[0] + b[0] * k, a[1] + b[1] * k]
const norm = (a: P2): P2 => { const l = Math.hypot(a[0], a[1]); return [a[0] / l, a[1] / l] }
const rot = (a: P2, t: number): P2 => [a[0] * Math.cos(t) - a[1] * Math.sin(t), a[0] * Math.sin(t) + a[1] * Math.cos(t)]
/** Vector Snell's law; nrm points back toward the incident side. Returns the new direction and whether TIR occurred. */
function refract(d: P2, nrm: P2, n1: number, n2: number): { d: P2; tir: boolean } {
  const ci = -dot(nrm, d), eta = n1 / n2, k = 1 - eta * eta * (1 - ci * ci)
  if (k < 0) return { d: add(d, nrm, 2 * ci), tir: true }
  return { d: norm(add([d[0] * eta, d[1] * eta], nrm, eta * ci - Math.sqrt(k))), tir: false }
}
/** Trace through a convex polygon (counter-clockwise) of index n in air. */
function traceConvex(poly: P2[], start: P2, dir: P2, n: number, maxEvents = 6) {
  const pts: P2[] = [start]
  let p = start, d = dir, inside = false, tirCount = 0, lastEdge = -1
  for (let ev = 0; ev < maxEvents; ev++) {
    let best = Infinity, edge = -1
    for (let i = 0; i < poly.length; i++) {
      if (i === lastEdge) continue
      const a = poly[i], b = poly[(i + 1) % poly.length]
      const e: P2 = [b[0] - a[0], b[1] - a[1]]
      const den = d[0] * e[1] - d[1] * e[0]
      if (Math.abs(den) < 1e-12) continue
      const t = ((a[0] - p[0]) * e[1] - (a[1] - p[1]) * e[0]) / den
      const s = ((a[0] - p[0]) * d[1] - (a[1] - p[1]) * d[0]) / den
      if (t > 1e-9 && s >= 0 && s <= 1 && t < best) { best = t; edge = i }
    }
    if (edge < 0) break
    p = add(p, d, best); pts.push(p)
    const a = poly[edge], b = poly[(edge + 1) % poly.length]
    const out = norm([b[1] - a[1], -(b[0] - a[0])]) // outward normal for CCW polygon
    const nrm: P2 = inside ? [-out[0], -out[1]] : out
    const r = refract(d, nrm, inside ? n : 1, inside ? 1 : n)
    if (r.tir) tirCount++
    else inside = !inside
    d = r.d; lastEdge = edge
    if (!inside && !r.tir) { pts.push(add(p, d, 3)); return { pts, tirCount, exit: d } }
  }
  pts.push(add(p, d, 3))
  return { pts, tirCount, exit: d }
}
const to3 = (pts: P2[], z = 0): V3[] => pts.map(([x, y]) => [x, y, z])

export default function RefractionPrism() {
  const [mode, setMode] = useState<Mode>('boundary')
  const mp = { modes: [{ value: 'boundary', label: 'Refraction at a boundary' }, { value: 'prism', label: 'Prism and dispersion' }, { value: 'rainbow', label: 'Rainbow formation' }], mode, onMode: (m: string) => setMode(m as Mode) }
  return mode === 'boundary' ? <Boundary {...mp} /> : mode === 'prism' ? <Prism {...mp} /> : <Rainbow {...mp} />
}
type MP = { modes: { value: string; label: string }[]; mode: Mode; onMode: (m: string) => void }

function Boundary(mp: MP) {
  const { p, set, spec } = useParams()
  const [top, setTop] = useState<MediumId>('air')
  const [bottom, setBottom] = useState<MediumId>('bk7')
  const n1 = nAt(top, p.wavelength), n2 = nAt(bottom, p.wavelength)
  const th = rad(p.angle)
  const t = snell(n1, n2, th)
  const R = fresnel(n1, n2, th)
  const col = wavelengthToColor(p.wavelength)
  const L = 2.2
  const inc: P2 = [-Math.sin(th) * L, Math.cos(th) * L]
  const refl: P2 = [Math.sin(th) * L, Math.cos(th) * L]
  const refr: P2 | null = t == null ? null : [Math.sin(t) * L, -Math.cos(t) * L]
  const crit = criticalAngle(n1, n2)
  return (
    <SimLayout
      {...mp}
      camera={{ position: [0, 0, 5.5], target: [0, 0, 0], enableRotate: false }}
      scene={<group>
        <mesh position={[0, 1.2, -0.05]}><planeGeometry args={[6, 2.4]} /><meshStandardMaterial color={top === 'air' ? '#f8fafc' : '#dbeafe'} /></mesh>
        <mesh position={[0, -1.2, -0.05]}><planeGeometry args={[6, 2.4]} /><meshStandardMaterial color={bottom === 'air' ? '#f8fafc' : bottom === 'water' ? '#bae6fd' : '#cbd5e1'} transparent opacity={0.9} /></mesh>
        <Polyline points={[[0, 2.2, 0], [0, -2.2, 0]]} color='#94a3b8' radius={0.006} />
        <Polyline points={to3([inc, [0, 0]])} color={col} radius={0.025} />
        <Polyline points={to3([[0, 0], refl])} color={col} radius={0.025} opacity={Math.max(0.08, R)} />
        {refr && <Polyline points={to3([[0, 0], refr])} color={col} radius={0.025} opacity={Math.max(0.15, 1 - R)} />}
        <Label position={[inc[0] - 0.2, inc[1], 0]} small>{MEDIA[top].name} n = {n1.toFixed(4)}</Label>
        <Label position={[-2.2, -2, 0]} small>{MEDIA[bottom].name} n = {n2.toFixed(4)}</Label>
        <Label position={[0.5, 0.35, 0]} measure>θᵢ = θᵣ = {p.angle.toFixed(1)}°</Label>
        {refr && <Label position={[refr[0] * 0.6 + 0.4, refr[1] * 0.6, 0]} measure>θₜ = {deg(t!).toFixed(2)}°</Label>}
        {!refr && <Label position={[0, -0.5, 0]} always>Total internal reflection</Label>}
      </group>}
      graph={<Graph title='Reflectance and refraction angle against incidence' xLabel='θᵢ (°)' yLabel='R (%) / θₜ (°)' series={[{ label: 'R %', color: '#dc2626', points: Array.from({ length: 90 }, (_, i) => [i, fresnel(n1, n2, rad(i)) * 100] as [number, number]) }, { label: 'θₜ', color: '#2563eb', points: Array.from({ length: 90 }, (_, i) => [i, snell(n1, n2, rad(i))]).filter((q) => q[1] != null).map(([a, b]) => [a as number, deg(b as number)] as [number, number]) }]} vlines={[{ x: p.angle, label: 'now' }, ...(crit ? [{ x: deg(crit), label: 'θc' }] : [])]} height={150} />}
      controls={<div className='space-y-3'>
        <Select label='Upper medium (incident side)' value={top} onChange={setTop} options={MEDIUM_OPTS} />
        <Select label='Lower medium' value={bottom} onChange={setBottom} options={MEDIUM_OPTS} />
        <Slider spec={spec('angle')} value={p.angle} onChange={(v) => set('angle', v)} />
        <Slider spec={spec('wavelength')} value={p.wavelength} onChange={(v) => set('wavelength', v)} />
        <Note>To see total internal reflection, put glass or water on top and air below, then increase the angle.</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='n₁ sin θ₁' value={n1 * Math.sin(th)} digits={4} />
        <Readout label='n₂ sin θ₂' value={t == null ? null : n2 * Math.sin(t)} digits={4} />
        <Readout label='Refraction angle' value={t == null ? 'TIR' : deg(t)} unit={t == null ? '' : '°'} strong />
        <Readout label='Critical angle' value={crit == null ? 'none (n₁ < n₂)' : deg(crit)} unit={crit == null ? '' : '°'} />
        <Readout label='Reflected fraction (Fresnel)' value={R * 100} unit='%' />
        <Readout label='Transmitted fraction' value={(1 - R) * 100} unit='%' />
        <Readout label='Speed in lower medium c/n' value={299792.458 / n2} unit='km/s' />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>Light bends toward the normal when it slows down (n₂ &gt; n₁) and away from it when it speeds up.</li><li>The angle of reflection always equals the angle of incidence.</li>{crit && <li>Beyond θc = {deg(crit).toFixed(1)}° all the light is reflected: this is how optical fibres work.</li>}</ul>}
    />
  )
}

function Prism(mp: MP) {
  const { p, set, spec } = useParams()
  const [white, setWhite] = useState(true)
  const [mat, setMat] = useState<MediumId>('flint')
  const A = rad(p.apex)
  const H = 1.8, b = H * Math.tan(A / 2)
  const poly: P2[] = [[-b, -0.6], [b, -0.6], [0, H - 0.6]]
  const edgeL: P2 = [b, H], nIn = norm([H, -b])
  const hitPoint: P2 = add([-b, -0.6], edgeL, 0.45)
  const dIn = norm(rot(nIn, rad(p.angle)))
  const start = add(hitPoint, dIn, -2.5)
  const lams = white ? WHITE : [p.wavelength]
  const shape = useMemo(() => { const s = new THREE.Shape(); s.moveTo(poly[0][0], poly[0][1]); s.lineTo(poly[1][0], poly[1][1]); s.lineTo(poly[2][0], poly[2][1]); s.closePath(); return s }, [p.apex]) // eslint-disable-line react-hooks/exhaustive-deps
  const traces = useMemo(() => lams.map((nm) => ({ nm, ...traceConvex(poly, start, dIn, nAt(mat, nm)) })), [lams.join(','), mat, p.apex, p.angle]) // eslint-disable-line react-hooks/exhaustive-deps
  const n = nAt(mat, p.wavelength)
  const an = prism(n, A, rad(p.angle))
  const red = prism(nAt(mat, 690), A, rad(p.angle)), violet = prism(nAt(mat, 410), A, rad(p.angle))
  return (
    <SimLayout
      {...mp}
      dark
      camera={{ position: [0, 0.3, 6], target: [0.3, 0.2, 0], enableRotate: false }}
      scene={<group>
        <mesh position={[0, 0, 0]}><extrudeGeometry args={[shape, { depth: 0.5, bevelEnabled: false }]} /><meshPhysicalMaterial color='#e0f2fe' transparent opacity={0.25} roughness={0.05} /></mesh>
        {traces.map((tr) => <Polyline key={tr.nm} points={to3(tr.pts, 0.25)} color={wavelengthToColor(tr.nm)} radius={white ? 0.012 : 0.02} />)}
        <Label position={[start[0], start[1] + 0.2, 0.25]} always>{white ? 'white light' : `${p.wavelength} nm laser`}</Label>
      </group>}
      graph={<Graph title='Deviation against angle of incidence' xLabel='i (°)' yLabel='D (°)' series={[690, 550, 410].map((nm) => ({ label: `${nm} nm`, color: wavelengthToColor(nm), points: Array.from({ length: 90 }, (_, k) => { const r = prism(nAt(mat, nm), A, rad(k)); return [k, r.deviation == null ? NaN : deg(r.deviation)] as [number, number] }).filter((q) => Number.isFinite(q[1])) }))} vlines={[{ x: p.angle, label: 'now' }]} height={150} />}
      controls={<div className='space-y-3'>
        <Select label='Prism material' value={mat} onChange={setMat} options={MEDIUM_OPTS.filter((o) => o.value !== 'air')} />
        <Slider spec={spec('angle')} value={p.angle} onChange={(v) => set('angle', v)} />
        <Slider spec={spec('apex')} value={p.apex} onChange={(v) => set('apex', v)} />
        <Toggle label='White light (8 wavelengths)' checked={white} onChange={setWhite} />
        {!white && <Slider spec={spec('wavelength')} value={p.wavelength} onChange={(v) => set('wavelength', v)} />}
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label={`n at ${p.wavelength} nm`} value={n} digits={5} />
        <Readout label='Deviation D (this λ)' value={an.deviation == null ? 'TIR at the 2nd face' : deg(an.deviation)} unit={an.deviation == null ? '' : '°'} strong />
        <Readout label='Minimum deviation' value={deg(minDeviation(n, A))} unit='°' />
        <Readout label='Angular dispersion (violet − red)' value={red.deviation != null && violet.deviation != null ? deg(violet.deviation - red.deviation) : null} unit='°' strong />
        <Readout label='n(410 nm) / n(690 nm)' value={`${nAt(mat, 410).toFixed(4)} / ${nAt(mat, 690).toFixed(4)}`} />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>Violet light has the higher refractive index, so it is bent most: white light spreads into a spectrum.</li><li>The deviation is smallest when the ray passes through the prism symmetrically.</li></ul>}
    />
  )
}

function Rainbow(mp: MP) {
  const [order, setOrder] = useState<'primary' | 'secondary'>('primary')
  const [nm, setNm] = useState(650)
  const R = 1.2
  const k = order === 'primary' ? 1 : 2
  // Descartes: for impact parameter b, i = asin(b), r = asin(b/n); deviation D = 2(i − r) + k(π − 2r).
  const dev = (bb: number, n: number) => { const i = Math.asin(bb), r = Math.asin(bb / n); return 2 * (i - r) + k * (Math.PI - 2 * r) }
  const path = (bb: number, n: number): P2[] => {
    const i = Math.asin(bb), r = Math.asin(bb / n)
    const pts: P2[] = [[-3, bb * R], [-R * Math.cos(i), bb * R]]
    let ang = Math.PI - i // polar angle of the entry point
    for (let j = 0; j <= k; j++) { ang -= Math.PI - 2 * r; pts.push([R * Math.cos(ang), R * Math.sin(ang)]) }
    const D = dev(bb, n)
    const exitDir: P2 = [Math.cos(D), -Math.sin(D)] // deviation is clockwise in this drawing
    const last = pts[pts.length - 1]
    pts.push(add(last, exitDir, 2.5))
    return pts
  }
  const bs = [0.3, 0.5, 0.7, 0.8, 0.86, 0.9, 0.95]
  const n = nAt('water', nm)
  const angle = order === 'primary' ? rainbowAngle(n) : secondaryRainbowAngle(n)
  return (
    <SimLayout
      {...mp}
      camera={{ position: [0, 0, 6], target: [0, 0, 0], enableRotate: false }}
      scene={<group>
        <mesh><sphereGeometry args={[R, 48, 32]} /><meshPhysicalMaterial color='#bae6fd' transparent opacity={0.25} roughness={0.05} /></mesh>
        {bs.map((bb) => <Polyline key={bb} points={to3(path(bb, n))} color={wavelengthToColor(nm)} radius={0.01} opacity={0.85} />)}
        <Label position={[-2.8, 1.3, 0]} always>sunlight</Label>
      </group>}
      graph={<Graph title='Scattering angle from the antisolar point (180° − D) against impact parameter' xLabel='b / R' yLabel='angle (°)' series={[690, 410].map((w) => ({ label: `${w} nm`, color: wavelengthToColor(w), points: Array.from({ length: 99 }, (_, i) => { const bb = (i + 1) / 100; const D = deg(dev(bb, nAt('water', w))); return [bb, order === 'primary' ? 180 - D : D - 180] as [number, number] }) }))} hlines={[{ y: angle, label: `${angle.toFixed(1)}°` }]} height={160} />}
      controls={<div className='space-y-3'>
        <Segmented label='Bow' value={order} onChange={setOrder} options={[{ value: 'primary', label: 'Primary (1 reflection)' }, { value: 'secondary', label: 'Secondary (2 reflections)' }]} />
        <Select label='Colour' value={String(nm)} onChange={(v) => setNm(Number(v))} options={[{ value: '650', label: 'Red 650 nm' }, { value: '590', label: 'Yellow 590 nm' }, { value: '530', label: 'Green 530 nm' }, { value: '470', label: 'Blue 470 nm' }, { value: '410', label: 'Violet 410 nm' }]} />
        <Note>The rays bunch up at the turning point of the curve: that concentration of light at one angle is the bow.</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Refractive index of water' value={n} digits={5} />
        <Readout label={`${order === 'primary' ? 'Primary' : 'Secondary'} rainbow angle`} value={angle} unit='°' strong />
        <Readout label='Red / violet angle' value={`${(order === 'primary' ? rainbowAngle(nAt('water', 690)) : secondaryRainbowAngle(nAt('water', 690))).toFixed(2)}° / ${(order === 'primary' ? rainbowAngle(nAt('water', 410)) : secondaryRainbowAngle(nAt('water', 410))).toFixed(2)}°`} />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>{order === 'primary' ? 'Primary bow at about 42°: red is on the outside.' : 'Secondary bow at about 51°: the colours are reversed (red inside) and it is fainter.'}</li><li>Each colour has its own index n, so each forms its bow at a slightly different angle.</li></ul>}
    />
  )
}
