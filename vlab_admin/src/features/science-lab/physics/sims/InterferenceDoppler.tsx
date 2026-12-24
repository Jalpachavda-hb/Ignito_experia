/** Two-source interference in a ripple tank, and the Doppler effect / shock waves for a moving sound source. */
import { useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { SimLayout } from '../../engine/Shell'
import { Note, Range, Readout, Segmented, Slider, Toggle } from '../../engine/ui'
import { useOnReset, useParams, useSim, useSimFrame, useTicker } from '../../engine/core'
import { Label } from '../../engine/three'
import { SPEED_OF_SOUND, dopplerBehind, dopplerFront, machAngle, pathOrder, rippleHeight } from '../science/waves'

const RIPPLE_V = 0.2 // m/s, water ripples
const TANK = 0.6 // m (square)
const RES = 140

type Mode = 'ripple' | 'doppler'
export default function InterferenceDoppler({ initialMode }: { initialMode?: string }) {
  const [mode, setMode] = useState<Mode>(initialMode === 'doppler' ? 'doppler' : 'ripple')
  const { clock } = useSim()
  const mp = { modes: [{ value: 'ripple', label: 'Ripple tank: interference' }, { value: 'doppler', label: 'Doppler effect' }], mode, onMode: (m: string) => { clock.reset(); setMode(m as Mode) } }
  return mode === 'ripple' ? <Ripple {...mp} /> : <Doppler {...mp} />
}
type MP = { modes: { value: string; label: string }[]; mode: Mode; onMode: (m: string) => void }

function Ripple(mp: MP) {
  const { p, set, spec } = useParams()
  useTicker(8)
  const [phase, setPhase] = useState(0)
  const [two, setTwo] = useState(true)
  const [probe, setProbe] = useState<[number, number]>([0.1, 0.35])
  const lambda = RIPPLE_V / p.frequency
  const d = p.separation / 100
  const sources: [number, number][] = two ? [[-d / 2, -0.25], [d / 2, -0.25]] : [[0, -0.25]]
  const t = useRef(0)
  useOnReset(() => { t.current = 0 })
  useSimFrame((dt) => { t.current += dt })
  const order = two ? pathOrder(probe[0], probe[1], sources[0], sources[1], lambda) - phase / (2 * Math.PI) : 0
  const frac = Math.abs(order - Math.round(order))
  const maxima = two ? Math.floor(d / lambda) : 0
  return (
    <SimLayout
      {...mp}
      camera={{ position: [0, 0.9, 0.55], target: [0, 0, 0.02] }}
      scene={<Tank sources={sources} lambda={lambda} f={p.frequency} t={t} phase={phase} probe={probe} onProbe={setProbe} />}
      controls={<div className='space-y-3'>
        <Slider spec={spec('frequency')} value={p.frequency} onChange={(v) => set('frequency', v)} />
        <Slider spec={spec('separation')} value={p.separation} onChange={(v) => set('separation', v)} />
        <Range label='Phase difference of source 2 (°)' value={(phase * 180) / Math.PI} min={0} max={360} step={5} onChange={(v) => setPhase((v * Math.PI) / 180)} />
        <Toggle label='Two coherent sources' checked={two} onChange={setTwo} />
        <Note>Click the water to move the probe and measure the path difference there.</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Wavelength λ = v/f' value={lambda * 100} unit='cm' strong />
        <Readout label='Ripple speed' value={RIPPLE_V * 100} unit='cm/s' />
        {two && <>
          <Readout label='Probe path difference Δr' value={order * lambda * 100} unit='cm' />
          <Readout label='Δr / λ' value={order} digits={3} strong />
          <Readout label='At the probe' value={frac < 0.15 ? 'Constructive (antinodal line)' : frac > 0.35 ? 'Destructive (nodal line)' : 'In between'} strong />
          <Readout label='Antinodal lines either side of centre' value={maxima} digits={0} />
          <Readout label='Angle of 1st maximum sin θ = λ/d' value={lambda / d <= 1 ? (Math.asin(lambda / d) * 180) / Math.PI : null} unit='°' />
        </>}
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>Where crests meet crests (Δr = nλ) the waves add up; where crests meet troughs (Δr = (n + ½)λ) they cancel.</li><li>Moving the sources further apart, or raising the frequency, makes the nodal lines closer together.</li></ul>}
    />
  )
}

function Tank({ sources, lambda, f, t, phase, probe, onProbe }: { sources: [number, number][]; lambda: number; f: number; t: React.MutableRefObject<number>; phase: number; probe: [number, number]; onProbe: (p: [number, number]) => void }) {
  const geo = useMemo(() => new THREE.PlaneGeometry(TANK, TANK, RES, RES), [])
  const colors = useMemo(() => new Float32Array((RES + 1) * (RES + 1) * 3), [])
  useMemo(() => geo.setAttribute('color', new THREE.BufferAttribute(colors, 3)), [geo, colors])
  const live = useRef({ sources, lambda, f, phase }); live.current = { sources, lambda, f, phase }
  const c = useMemo(() => new THREE.Color(), [])
  useFrame(() => {
    const { sources, lambda, f, phase } = live.current
    const pos = geo.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i)
      const h = rippleHeight(x, y, t.current, sources, lambda, f, phase)
      pos.setZ(i, h * 0.006)
      c.setHSL(0.55, 0.7, 0.45 + h * 0.18)
      colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b
    }
    pos.needsUpdate = true
    ;(geo.attributes.color as THREE.BufferAttribute).needsUpdate = true
    geo.computeVertexNormals()
  })
  return (
    <group rotation={[-Math.PI / 2, 0, 0]}>
      <mesh geometry={geo} onClick={(e) => { e.stopPropagation(); const q = e.point; onProbe([q.x, -q.z]) }}><meshStandardMaterial vertexColors roughness={0.3} side={THREE.DoubleSide} /></mesh>
      {sources.map(([x, y], i) => <mesh key={i} position={[x, y, 0.01]}><sphereGeometry args={[0.008, 12, 8]} /><meshStandardMaterial color='#0f172a' /></mesh>)}
      <mesh position={[probe[0], probe[1], 0.02]}><sphereGeometry args={[0.007, 12, 8]} /><meshStandardMaterial color='#dc2626' /></mesh>
      <Label position={[probe[0], probe[1], 0.05]} small>probe</Label>
    </group>
  )
}

function Doppler(mp: MP) {
  const { p, set, spec } = useParams()
  useTicker(10)
  const f = 1 // visual emission rate (wavefronts per second) – the readouts use the real sound frequency below
  const [fs, setFs] = useState(440)
  const t = useRef(0)
  const fronts = useRef<{ x: number; t0: number }[]>([])
  useOnReset(() => { t.current = 0; fronts.current = [] })
  const vs = p.sourceSpeed
  // Scene scale: 1 unit = 100 m; the source crosses the scene left to right.
  useSimFrame((dt) => {
    t.current += dt
    const n = Math.floor(t.current * f * 3)
    while (fronts.current.length < n) fronts.current.push({ x: -6 + ((fronts.current.length / (f * 3)) * vs) / 100, t0: fronts.current.length / (f * 3) })
    fronts.current = fronts.current.filter((q) => (t.current - q.t0) * SPEED_OF_SOUND / 100 < 14)
    if (-6 + (t.current * vs) / 100 > 8) { t.current = 0; fronts.current = [] }
  })
  const sx = -6 + (t.current * vs) / 100
  const ma = machAngle(SPEED_OF_SOUND, vs)
  return (
    <SimLayout
      {...mp}
      camera={{ position: [0, 12, 4], target: [0, 0, 0] }}
      scene={<group>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]}><planeGeometry args={[18, 10]} /><meshStandardMaterial color='#f8fafc' /></mesh>
        {fronts.current.map((q, i) => { const r = ((t.current - q.t0) * SPEED_OF_SOUND) / 100; return r > 0.02 ? <mesh key={i} position={[q.x, 0, 0]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[r - 0.02, r, 96]} /><meshBasicMaterial color='#2563eb' transparent opacity={Math.max(0.1, 1 - r / 14)} /></mesh> : null })}
        <mesh position={[sx, 0.15, 0]}><sphereGeometry args={[0.15, 16, 12]} /><meshStandardMaterial color='#dc2626' /></mesh>
        <mesh position={[7, 0.2, 0]}><boxGeometry args={[0.2, 0.4, 0.2]} /><meshStandardMaterial color='#16a34a' /></mesh>
        <mesh position={[-7, 0.2, 0]}><boxGeometry args={[0.2, 0.4, 0.2]} /><meshStandardMaterial color='#9333ea' /></mesh>
        <Label position={[7, 0.8, 0]} always>ahead: {Number.isFinite(dopplerFront(fs, SPEED_OF_SOUND, vs)) ? dopplerFront(fs, SPEED_OF_SOUND, vs).toFixed(0) + ' Hz' : 'shock'}</Label>
        <Label position={[-7, 0.8, 0]} always>behind: {dopplerBehind(fs, SPEED_OF_SOUND, vs).toFixed(0)} Hz</Label>
      </group>}
      controls={<div className='space-y-3'>
        <Slider spec={spec('sourceSpeed')} value={p.sourceSpeed} onChange={(v) => set('sourceSpeed', v)} />
        <Range label='Emitted frequency (Hz)' value={fs} min={100} max={2000} step={10} onChange={setFs} />
        <Note>Wavefronts are drawn three times a second so that they can be seen; their spacing and the frequencies follow the real speeds (v = 343 m/s). One grid unit is 100 m.</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Speed of sound' value={SPEED_OF_SOUND} unit='m/s' />
        <Readout label='Mach number vs/v' value={vs / SPEED_OF_SOUND} strong />
        <Readout label="Observer ahead f' = f v/(v − vs)" value={Number.isFinite(dopplerFront(fs, SPEED_OF_SOUND, vs)) ? dopplerFront(fs, SPEED_OF_SOUND, vs) : 'source faster than sound'} unit='Hz' strong />
        <Readout label="Observer behind f' = f v/(v + vs)" value={dopplerBehind(fs, SPEED_OF_SOUND, vs)} unit='Hz' strong />
        <Readout label='Wavelength ahead' value={(SPEED_OF_SOUND - vs) / fs} unit='m' />
        <Readout label='Wavelength behind' value={(SPEED_OF_SOUND + vs) / fs} unit='m' />
        <Readout label='Mach cone half-angle' value={ma == null ? null : (ma * 180) / Math.PI} unit='°' />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>Wavefronts bunch up ahead of the source (higher pitch) and spread out behind it (lower pitch).</li>{vs > SPEED_OF_SOUND && <li>Faster than sound: the wavefronts pile up into a cone, the shock wave heard as a sonic boom.</li>}</ul>}
    />
  )
}
