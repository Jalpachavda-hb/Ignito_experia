/**
 * Ray optics: thin lenses and mirrors with principal-ray construction, the human eye (accommodation,
 * myopia, hypermetropia and correction) and optical instruments (magnifier, microscope, telescope).
 */
import { useState, type ReactElement } from 'react'
import { SimLayout } from '../../engine/Shell'
import { Note, Range, Readout, Segmented, Select, Slider } from '../../engine/ui'
import { useParams } from '../../engine/core'
import { Label, Polyline, useDrag, type V3 } from '../../engine/three'
import * as THREE from 'three'
import { EYE, correction, describeImage, eyeFocal, image, magnifierM, microscopeM, power, signedF, telescopeM, type OpticKind } from '../science/optics'

const S = 0.05 // scene units per cm
type Mode = 'element' | 'eye' | 'instrument'
const KINDS: { value: OpticKind; label: string }[] = [
  { value: 'convex-lens', label: 'Convex (converging) lens' }, { value: 'concave-lens', label: 'Concave (diverging) lens' },
  { value: 'concave-mirror', label: 'Concave mirror' }, { value: 'convex-mirror', label: 'Convex mirror' }, { value: 'plane-mirror', label: 'Plane mirror' },
]

export default function RayOptics() {
  const [mode, setMode] = useState<Mode>('element')
  const mp = { modes: [{ value: 'element', label: 'Lenses and mirrors' }, { value: 'eye', label: 'Human eye' }, { value: 'instrument', label: 'Instruments' }], mode, onMode: (m: string) => setMode(m as Mode) }
  return mode === 'element' ? <Element {...mp} /> : mode === 'eye' ? <Eye {...mp} /> : <Instrument {...mp} />
}
type MP = { modes: { value: string; label: string }[]; mode: Mode; onMode: (m: string) => void }

const ray = (pts: [number, number][], color: string, dashed = false) => <Polyline points={pts.map(([x, y]) => [x * S, y * S, dashed ? -0.01 : 0] as V3)} color={color} radius={dashed ? 0.004 : 0.008} opacity={dashed ? 0.5 : 1} />
const extend = (a: [number, number], b: [number, number], toX: number): [number, number] => { const k = (toX - a[0]) / (b[0] - a[0] || 1e-9); return [toX, a[1] + (b[1] - a[1]) * k] }

function ArrowObj({ x, h, color, label }: { x: number; h: number; color: string; label: string }) {
  if (!Number.isFinite(x) || !Number.isFinite(h) || Math.abs(x) > 400) return null
  const up = h >= 0
  return <group position={[x * S, 0, 0]}>
    <mesh position={[0, (h * S) / 2, 0]}><boxGeometry args={[0.02, Math.abs(h * S), 0.02]} /><meshStandardMaterial color={color} /></mesh>
    <mesh position={[0, h * S, 0]} rotation={[0, 0, up ? 0 : Math.PI]}><coneGeometry args={[0.05, 0.12, 12]} /><meshStandardMaterial color={color} /></mesh>
    <Label position={[0, h * S + (up ? 0.2 : -0.2), 0]} small>{label}</Label>
  </group>
}

function Axis({ from, to }: { from: number; to: number }) {
  return <group>
    <Polyline points={[[from * S, 0, 0], [to * S, 0, 0]]} color='#94a3b8' radius={0.004} />
    {Array.from({ length: Math.floor((to - from) / 10) + 1 }, (_, i) => from + i * 10).map((x) => <mesh key={x} position={[x * S, 0, 0]}><boxGeometry args={[0.005, 0.06, 0.005]} /><meshBasicMaterial color='#64748b' /></mesh>)}
  </group>
}

function Optic({ kind, f, x = 0, height = 10 }: { kind: OpticKind; f: number; x?: number; height?: number }) {
  const lens = kind.endsWith('lens')
  const F = signedF(kind, f)
  return <group position={[x * S, 0, 0]}>
    {lens ? <mesh scale={[F > 0 ? 0.12 : 0.05, height * S, 0.5]}><sphereGeometry args={[1, 32, 16]} /><meshPhysicalMaterial color='#bae6fd' transparent opacity={0.45} roughness={0.05} /></mesh>
      : <mesh position={[0, 0, 0]}><boxGeometry args={[0.04, height * S * 2, 0.4]} /><meshStandardMaterial color='#cbd5e1' metalness={0.9} roughness={0.15} /></mesh>}
    {Number.isFinite(F) && [1, -1].map((s) => <group key={s} position={[s * Math.abs(F) * S, 0, 0]}><mesh><sphereGeometry args={[0.03, 10, 8]} /><meshStandardMaterial color='#0f172a' /></mesh><Label position={[0, -0.18, 0]} small>F</Label></group>)}
  </group>
}

/**
 * Principal rays for one thin element at lensX. After a lens the rays travel +x, after a mirror −x.
 * Ray 1 leaves parallel to the axis and passes through (or appears to come from) a focal point.
 * Ray 2 passes through the optical centre (lens) or reflects symmetrically at the pole (mirror).
 * Virtual images are located by dashed backward extensions.
 */
function stageRays({ lensX, F, mirror, objX, objH, imgX, imgH, real, atInfinity, far }: { lensX: number; F: number; mirror: boolean; objX: number; objH: number; imgX: number; imgH: number; real: boolean; atInfinity: boolean; far: number }) {
  const u = lensX - objX, h = objH
  const dir = mirror ? -1 : 1
  const out: ReactElement[] = []
  const lines: ((X: number) => number)[] = []
  if (!Number.isFinite(F)) {
    // Plane mirror: reflected ray from the top of the object.
    const hit: [number, number] = [lensX, h / 2]
    out.push(ray([[objX, h], hit], '#dc2626'), ray([hit, [lensX - far, h / 2 - (h / 2 / u) * far]], '#dc2626'), ray([hit, [imgX, imgH]], '#dc2626', true))
    return out
  }
  lines.push(mirror ? (X) => h + (h / F) * X : (X) => h - (h / F) * X)
  lines.push(mirror ? (X) => (h / u) * X : (X) => (-h / u) * X)
  const colors = ['#dc2626', '#2563eb']
  const hits: [number, number][] = [[lensX, h], [lensX, 0]]
  lines.forEach((L, i) => {
    out.push(ray([[objX, h], hits[i]], colors[i]))
    const endX = real && !atInfinity ? Math.max(far * 0.4, Math.abs(imgX - lensX) * 1.3) : far
    out.push(ray([hits[i], [lensX + dir * endX, L(dir * endX)]], colors[i]))
    if (!real && !atInfinity) out.push(ray([hits[i], [imgX, L(imgX - lensX)]], colors[i], true))
  })
  return out
}

function Element(mp: MP) {
  const { p, set, spec } = useParams()
  const [kind, setKind] = useState<OpticKind>('convex-lens')
  const im = image(kind, p.f, p.u)
  const F = signedF(kind, p.f)
  const mirror = kind.endsWith('mirror')
  // Object at x = −u (left). Lens images appear at +v (right) if real; mirror images at −v (left) if real.
  const ix = mirror ? -im.v : im.v
  const ih = p.h * im.m
  const drag = useDrag(new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), (q) => set('u', Math.round(Math.max(spec('u').min, Math.min(spec('u').max, -q.x / S)))))
  const rays = stageRays({ lensX: 0, F, mirror, objX: -p.u, objH: p.h, imgX: ix, imgH: ih, real: im.real, atInfinity: im.atInfinity, far: 90 })
  return (
    <SimLayout
      {...mp}
      camera={{ position: [0, 0, 6], target: [0, 0, 0], enableRotate: false }}
      scene={<group>
        <Axis from={-90} to={90} />
        <Optic kind={kind} f={p.f} />
        <group {...drag}><ArrowObj x={-p.u} h={p.h} color='#16a34a' label='object (drag)' /></group>
        {rays}
        {!im.atInfinity && <ArrowObj x={ix} h={ih} color={im.real ? '#9333ea' : '#c084fc'} label={im.real ? 'real image' : 'virtual image'} />}
      </group>}
      controls={<div className='space-y-3'>
        <Select label='Optical element' value={kind} onChange={setKind} options={KINDS} />
        <Slider spec={spec('u')} value={p.u} onChange={(v) => set('u', v)} />
        <Slider spec={spec('f')} value={p.f} onChange={(v) => set('f', v)} disabled={kind === 'plane-mirror'} />
        <Slider spec={spec('h')} value={p.h} onChange={(v) => set('h', v)} />
        <Note>Drag the object along the axis. Solid rays are real light; dashed lines are extensions that locate virtual images.</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Focal length (signed)' value={Number.isFinite(F) ? F : '∞'} unit='cm' />
        <Readout label='Power P = 1/f' value={Number.isFinite(F) ? power(F) : 0} unit='D' />
        <Readout label='Image distance v' value={im.atInfinity ? '∞' : im.v} unit='cm' strong />
        <Readout label='Magnification m = −v/u' value={im.atInfinity ? '∞' : im.m} strong />
        <Readout label='Image height' value={im.atInfinity ? '∞' : ih} unit='cm' />
        <Readout label='Nature' value={describeImage(kind, p.f, p.u)} strong />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'>
        {kind === 'convex-lens' && <li>{p.u > 2 * p.f ? 'Beyond 2F: real, inverted, diminished (camera).' : p.u > p.f ? 'Between F and 2F: real, inverted, magnified (projector).' : p.u < p.f ? 'Inside F: virtual, upright, magnified (magnifying glass).' : 'At F: the rays leave parallel and the image is at infinity.'}</li>}
        {(kind === 'concave-lens' || kind === 'convex-mirror') && <li>Always virtual, upright and diminished (peepholes, car wing mirrors).</li>}
        {kind === 'concave-mirror' && <li>{p.u < p.f ? 'Inside F: virtual and magnified (shaving or make-up mirror).' : 'Outside F: real and inverted, and it can be caught on a screen.'}</li>}
        {kind === 'plane-mirror' && <li>The image is as far behind the mirror as the object is in front; angle of incidence = angle of reflection.</li>}
      </ul>}
      liveEquations={<div className='font-mono text-[11px]'>1/f = 1/u + 1/v → 1/{Number.isFinite(F) ? F.toFixed(1) : '∞'} = 1/{p.u} + 1/{im.atInfinity ? '∞' : im.v.toFixed(2)}</div>}
    />
  )
}

function Eye(mp: MP) {
  const [u, setU] = useState(25)
  const [defect, setDefect] = useState<'normal' | 'myopia' | 'hypermetropia'>('normal')
  const [corrected, setCorrected] = useState<'no' | 'yes'>('no')
  const [point, setPoint] = useState(defect === 'myopia' ? 200 : 100)
  // Normal eye: focal range from eyeFocal(∞) = 2.4 cm to eyeFocal(25 cm). Defects limit the range.
  const nearP = defect === 'hypermetropia' ? point : 25
  const farP = defect === 'myopia' ? point : Infinity
  const fMin = eyeFocal(nearP), fMax = Number.isFinite(farP) ? eyeFocal(farP) : EYE.retina
  const corr = defect === 'normal' ? null : correction(defect, point)
  // With a correcting lens at the eye, the eye sees the lens's image of the object.
  let uEff = u
  if (corr && corrected === 'yes') { const im = image(corr.f > 0 ? 'convex-lens' : 'concave-lens', Math.abs(corr.f), u); uEff = im.real ? Infinity : -im.v }
  const fNeeded = Number.isFinite(uEff) ? eyeFocal(uEff) : EYE.retina
  const f = Math.max(fMin, Math.min(fMax, fNeeded))
  const vImg = 1 / (1 / f - 1 / (Number.isFinite(uEff) ? uEff : 1e9))
  const sharp = Math.abs(vImg - EYE.retina) < 0.02
  const SC = 0.5
  return (
    <SimLayout
      {...mp}
      camera={{ position: [0, 0, 5], target: [0, 0, 0], enableRotate: false }}
      scene={<group>
        <mesh position={[1.2 * SC + 0.6, 0, 0]}><sphereGeometry args={[1.25, 40, 24]} /><meshPhysicalMaterial color='#f8fafc' transparent opacity={0.25} /></mesh>
        <mesh position={[0, 0, 0]} scale={[0.12 + (2.4 - f) * 0.8, 0.55, 0.5]}><sphereGeometry args={[1, 24, 16]} /><meshPhysicalMaterial color='#fde68a' transparent opacity={0.6} /></mesh>
        <mesh position={[EYE.retina * SC * 2 + 0.05, 0, 0]}><boxGeometry args={[0.03, 1.6, 0.6]} /><meshStandardMaterial color='#f43f5e' /></mesh>
        {corrected === 'yes' && corr && <mesh position={[-0.8, 0, 0]} scale={[corr.f > 0 ? 0.08 : 0.03, 0.7, 0.4]}><sphereGeometry args={[1, 24, 16]} /><meshPhysicalMaterial color='#bae6fd' transparent opacity={0.5} /></mesh>}
        {[-0.4, 0, 0.4].map((y0, i) => {
          const conv = (v: number) => Math.min(6, v * SC * 2)
          const yAtRetina = y0 * (1 - (EYE.retina) / Math.max(0.5, vImg))
          return <Polyline key={i} points={[[-3, y0 * 0.2, 0], [0, y0, 0], [conv(EYE.retina), yAtRetina, 0]]} color={sharp ? '#16a34a' : '#dc2626'} radius={0.01} />
        })}
        <Label position={[-2.6, 0.8, 0]} always>object at {u} cm</Label>
        <Label position={[EYE.retina * SC * 2, -1, 0]} small>retina</Label>
      </group>}
      controls={<div className='space-y-3'>
        <Range label='Object distance (cm)' value={u} min={10} max={1000} step={5} onChange={setU} />
        <Segmented label='Eye' value={defect} onChange={(v) => { setDefect(v); setPoint(v === 'myopia' ? 200 : 100) }} options={[{ value: 'normal', label: 'Normal' }, { value: 'myopia', label: 'Myopia' }, { value: 'hypermetropia', label: 'Hypermetropia' }]} />
        {defect !== 'normal' && <>
          <Range label={defect === 'myopia' ? 'Far point (cm)' : 'Near point (cm)'} value={point} min={defect === 'myopia' ? 50 : 30} max={defect === 'myopia' ? 500 : 300} step={5} onChange={setPoint} />
          <Segmented label='Spectacles' value={corrected} onChange={setCorrected} options={[{ value: 'no', label: 'Without' }, { value: 'yes', label: 'With correcting lens' }]} />
        </>}
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Eye-lens focal length now' value={f} unit='cm' />
        <Readout label='Accommodation range' value={`${fMin.toFixed(3)} – ${fMax.toFixed(3)} cm`} />
        <Readout label='Image on retina' value={sharp ? 'Sharp' : 'Blurred'} strong />
        <Readout label='Near point / far point' value={`${nearP} cm / ${Number.isFinite(farP) ? farP + ' cm' : '∞'}`} />
        {corr && <Readout label='Correcting lens' value={`${corr.f > 0 ? 'convex' : 'concave'}, f = ${corr.f.toFixed(1)} cm, P = ${corr.P.toFixed(2)} D`} strong />}
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>The ciliary muscles change the lens shape (accommodation) so images of near and far objects fall on the retina.</li>{defect === 'myopia' && <li>Short sight: distant objects focus in front of the retina, so a concave lens is needed.</li>}{defect === 'hypermetropia' && <li>Long sight: near objects focus behind the retina, so a convex lens is needed.</li>}</ul>}
    />
  )
}

function Instrument(mp: MP) {
  const [inst, setInst] = useState<'magnifier' | 'microscope' | 'telescope'>('telescope')
  const [fo, setFo] = useState(40)
  const [fe, setFe] = useState(5)
  const [alpha, setAlpha] = useState(3) // telescope: angle of the incoming light (°)
  const M = inst === 'magnifier' ? magnifierM(fe) : inst === 'microscope' ? microscopeM(fo, fe) : telescopeM(fo, fe)
  const parts: ReactElement[] = []
  let span = 60
  if (inst === 'telescope') {
    // Parallel rays at angle α focus at (fₒ, fₒ tan α); the eyepiece (one fₑ further) sends them out parallel at angle β.
    const a = Math.tan((alpha * Math.PI) / 180), sep = fo + fe
    const yi = fo * a
    const slopeOut = -yi / fe
    span = sep + 25
    ;[-3, 0, 3].forEach((y0, i) => {
      const yEye = y0 + ((yi - y0) / fo) * sep
      parts.push(<group key={i}>{ray([[-15, y0 - 15 * a], [0, y0], [fo, yi], [sep, yEye]], '#dc2626')}{ray([[sep, yEye], [sep + 25, yEye + slopeOut * 25]], '#dc2626')}</group>)
    })
    parts.push(<Optic key='o' kind='convex-lens' f={fo} x={0} height={8} />, <Optic key='e' kind='convex-lens' f={fe} x={sep} height={5} />, <ArrowObj key='i' x={fo} h={yi} color='#9333ea' label='intermediate image' />)
  } else {
    // Magnifier: object inside f, virtual image at the near point (25 cm). Microscope: objective makes a real
    // image 16 cm beyond its focal point; the eyepiece views that image as a magnifier.
    const ue = 1 / (1 / fe + 1 / 25)
    let objX = -ue, objH = 1, eyeX = 0
    if (inst === 'microscope') {
      const v1 = fo + 16, u1 = 1 / (1 / fo - 1 / v1)
      objX = -u1; objH = 0.5
      const m1 = -v1 / u1
      parts.push(<Optic key='o' kind='convex-lens' f={fo} x={0} height={4} />)
      parts.push(...stageRays({ lensX: 0, F: fo, mirror: false, objX, objH, imgX: v1, imgH: objH * m1, real: true, atInfinity: false, far: 40 }))
      parts.push(<ArrowObj key='i1' x={v1} h={objH * m1} color='#9333ea' label='real image' />)
      eyeX = v1 + ue
      parts.push(<Optic key='e' kind='convex-lens' f={fe} x={eyeX} height={6} />)
      const m2 = 25 / ue
      parts.push(...stageRays({ lensX: eyeX, F: fe, mirror: false, objX: v1, objH: objH * m1, imgX: eyeX - 25, imgH: objH * m1 * m2, real: false, atInfinity: false, far: 15 }))
      parts.push(<ArrowObj key='i2' x={eyeX - 25} h={objH * m1 * m2} color='#c084fc' label='final virtual image' />)
      span = eyeX + 15
    } else {
      parts.push(<Optic key='e' kind='convex-lens' f={fe} x={0} height={5} />)
      parts.push(...stageRays({ lensX: 0, F: fe, mirror: false, objX, objH, imgX: -25, imgH: objH * (25 / ue), real: false, atInfinity: false, far: 15 }))
      parts.push(<ArrowObj key='i' x={-25} h={objH * (25 / ue)} color='#c084fc' label='virtual image (25 cm)' />)
      span = 40
    }
    parts.push(<ArrowObj key='obj' x={objX} h={objH} color='#16a34a' label='object' />)
  }
  const k = 9 / (span + 30)
  return (
    <SimLayout
      {...mp}
      camera={{ position: [0, 0, 6], target: [0, 0, 0], enableRotate: false }}
      scene={<group scale={[k / S, k / S, 1]} position={[-(span / 2 - 10) * k, 0, 0]}>
        <Axis from={-30} to={span + 10} />
        {parts}
      </group>}
      controls={<div className='space-y-3'>
        <Select label='Instrument' value={inst} onChange={(v) => { setInst(v); setFo(v === 'telescope' ? 40 : 1.5) }} options={[{ value: 'magnifier', label: 'Magnifying glass' }, { value: 'microscope', label: 'Compound microscope' }, { value: 'telescope', label: 'Astronomical telescope' }]} />
        {inst !== 'magnifier' && <Range label='Objective focal length (cm)' value={fo} min={inst === 'telescope' ? 20 : 0.5} max={inst === 'telescope' ? 100 : 4} step={inst === 'telescope' ? 1 : 0.1} onChange={setFo} />}
        <Range label='Eyepiece / lens focal length (cm)' value={fe} min={1.5} max={12} step={0.5} onChange={setFe} />
        {inst === 'telescope' && <Range label='Angle of the distant object (°)' value={alpha} min={0.5} max={6} step={0.5} onChange={setAlpha} />}
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Angular magnification' value={M} unit='×' strong />
        <Readout label='Formula' value={inst === 'magnifier' ? 'M = 25/f + 1 (image at the near point)' : inst === 'microscope' ? 'M = (L/fₒ)(25/fₑ), L = 16 cm' : 'M = fₒ/fₑ (normal adjustment)'} />
        {inst === 'telescope' && <Readout label='Exit angle β (from the ray diagram)' value={(Math.atan((fo * Math.tan((alpha * Math.PI) / 180)) / fe) * 180) / Math.PI} unit='°' />}
        {inst === 'telescope' && <Readout label='Tube length fₒ + fₑ' value={fo + fe} unit='cm' />}
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>A telescope needs a long-focus objective and a short-focus eyepiece; a microscope needs both to be short.</li><li>In both instruments the eyepiece acts as a magnifying glass looking at the image made by the objective.</li></ul>}
    />
  )
}
