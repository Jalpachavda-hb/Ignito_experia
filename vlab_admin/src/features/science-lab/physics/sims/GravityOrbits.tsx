/** Gravity: free fall and pendulums on different planets, and satellite orbits around Earth (Verlet). */
import { useMemo, useRef, useState } from 'react'
import { SimLayout } from '../../engine/Shell'
import { substeps, useOnReset, useParams, useSim, useSimFrame, useTicker } from '../../engine/core'
import { Btn, Note, Range, Readout, Segmented, Select, Slider } from '../../engine/ui'
import { Label, Polyline, type V3 } from '../../engine/three'
import { WARP3 } from '../scene'
import { BODIES, G, circularV, escapeV, fallTime, orbitElements, orbitStep, surfaceG } from '../science/mechanics'
import { pendulumPeriod } from '../science/waves'

type Mode = 'fall' | 'orbit'
export default function GravityOrbits() {
  const [mode, setMode] = useState<Mode>('fall')
  const { clock } = useSim()
  const mp = { modes: [{ value: 'fall', label: 'Free fall on planets' }, { value: 'orbit', label: 'Orbits and escape' }], mode, onMode: (m: string) => { clock.reset(); setMode(m as Mode) } }
  return mode === 'fall' ? <Fall {...mp} /> : <Orbit {...mp} />
}
type MP = { modes: { value: string; label: string }[]; mode: Mode; onMode: (m: string) => void }

const FALL_BODIES = BODIES.filter((b) => ['moon', 'mars', 'earth', 'jupiter'].includes(b.id))

function Fall(mp: MP) {
  const { p, set, spec } = useParams()
  useTicker(15)
  const t = useRef(0)
  const [L, setL] = useState(1)
  useOnReset(() => { t.current = 0 })
  useSimFrame((dt) => { t.current += dt })
  const H = p.dropHeight
  const sc = 4 / H
  return (
    <SimLayout
      {...mp}
      camera={{ position: [0, 2.5, 9], target: [0, 2, 0] }}
      scene={<group>
        {FALL_BODIES.map((b, i) => {
          const g = surfaceG(b)
          const y = Math.max(0, H - 0.5 * g * t.current ** 2)
          const x = (i - 1.5) * 2
          const th = 0.3 * Math.cos(2 * Math.PI * t.current / pendulumPeriod(L, g, 0.3))
          return (
            <group key={b.id} position={[x, 0, 0]}>
              <mesh position={[0, -0.05, 0]} receiveShadow><boxGeometry args={[1.8, 0.1, 1.5]} /><meshStandardMaterial color={b.colour} /></mesh>
              <mesh position={[-0.4, 2.05, 0]}><boxGeometry args={[0.04, 4.1, 0.04]} /><meshStandardMaterial color='#94a3b8' /></mesh>
              <mesh position={[-0.2, y * sc + 0.1, 0]} castShadow><sphereGeometry args={[0.1, 16, 12]} /><meshStandardMaterial color='#0f172a' /></mesh>
              <group position={[0.45, 2.5, 0]} rotation={[0, 0, th]}>
                <mesh position={[0, -L * 0.6, 0]}><cylinderGeometry args={[0.006, 0.006, L * 1.2, 6]} /><meshStandardMaterial color='#334155' /></mesh>
                <mesh position={[0, -L * 1.2, 0]}><sphereGeometry args={[0.07, 14, 10]} /><meshStandardMaterial color='#dc2626' /></mesh>
              </group>
              <Label position={[0, 4.4, 0]} always>{b.name}: g = {g.toFixed(2)} m/s²</Label>
              <Label position={[0, -0.3, 0.9]} small>{y > 0 ? `${y.toFixed(1)} m` : `landed at ${fallTime(H, g).toFixed(2)} s`}</Label>
            </group>
          )
        })}
      </group>}
      controls={<div className='space-y-3'>
        <Slider spec={spec('dropHeight')} value={p.dropHeight} onChange={(v) => { set('dropHeight', v); t.current = 0 }} />
        <Range label='Pendulum length (m)' value={L} min={0.2} max={3} step={0.1} onChange={setL} />
        <Note>All four balls are released together. With no air (vacuum), a feather and a hammer fall at the same rate.</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Time' value={t.current} unit='s' />
        {BODIES.map((b) => { const g = surfaceG(b); return <Readout key={b.id} label={`${b.name}: g · fall time · pendulum T`} value={`${g.toFixed(2)} m/s² · ${fallTime(H, g).toFixed(2)} s · ${pendulumPeriod(L, g, 0.3).toFixed(2)} s`} /> })}
        <Readout label='Weight of 1 kg on Earth / Moon' value={`${surfaceG(BODIES[2]).toFixed(2)} N / ${surfaceG(BODIES[3]).toFixed(2)} N`} />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>g = GM/R² depends on the planet's mass and radius, not on the falling object.</li><li>Pendulums swing slower where g is smaller (T = 2π√(L/g)).</li></ul>}
    />
  )
}

function Orbit(mp: MP) {
  const { p, set, spec } = useParams()
  const { clock } = useSim()
  useTicker(12)
  const earth = BODIES.find((b) => b.id === 'earth')!
  const GM = G * earth.M
  const [warp, setWarp] = useState('100')
  const [fpa, setFpa] = useState(0)
  const [target, setTarget] = useState<'body' | 'none'>('body')
  const init = () => { const r = earth.R + p.altitude * 1000; const v = p.speed * 1000, a = (fpa * Math.PI) / 180; return { x: r, y: 0, vx: v * Math.sin(a), vy: v * Math.cos(a), t: 0, crashed: false, trail: [] as [number, number][] } }
  const s = useRef(init())
  useOnReset(() => { s.current = init() })
  useSimFrame((dt) => {
    const x = s.current
    if (x.crashed) return
    substeps(dt * Number(warp) * 10, 5, (h) => {
      if (x.crashed) return
      const n = orbitStep(x, GM, h)
      x.x = n.x; x.y = n.y; x.vx = n.vx; x.vy = n.vy; x.t += h
      if (Math.hypot(x.x, x.y) < earth.R) x.crashed = true
    })
    const tr = x.trail
    const last = tr[tr.length - 1]
    if (!last || Math.hypot(x.x - last[0], x.y - last[1]) > earth.R * 0.03) { tr.push([x.x, x.y]); if (tr.length > 1500) tr.shift() }
  })
  const x = s.current
  const r0 = earth.R + p.altitude * 1000
  const el = orbitElements(r0, p.speed * 1000, GM, fpa)
  const S = 1 / earth.R
  const view = Math.max(3, Math.min(40, (Number.isFinite(el.ra) ? el.ra : r0 * 4) * S * 1.2))
  const trail: V3[] = useMemo(() => x.trail.map(([a, b]) => [a * S, 0, -b * S] as V3), [x.trail.length]) // eslint-disable-line react-hooks/exhaustive-deps
  const r = Math.hypot(x.x, x.y), v = Math.hypot(x.vx, x.vy)
  return (
    <SimLayout
      {...mp}
      camera={{ position: [0, view * 1.6, view * 0.9], target: [0, 0, 0], maxDistance: 120 }}
      scene={<group>
        <mesh><sphereGeometry args={[1, 48, 32]} /><meshStandardMaterial color='#2563eb' roughness={0.6} /></mesh>
        <mesh scale={1.01}><sphereGeometry args={[1, 32, 24]} /><meshStandardMaterial color='#bfdbfe' transparent opacity={0.15} /></mesh>
        {trail.length > 1 && <Polyline points={trail} color='#f59e0b' radius={0.02 * Math.max(1, view / 6)} />}
        <mesh position={[x.x * S, 0, -x.y * S]}><sphereGeometry args={[0.05 * Math.max(1, view / 6), 12, 8]} /><meshStandardMaterial color={x.crashed ? '#dc2626' : '#0f172a'} /></mesh>
        {target === 'body' && <mesh position={[384400e3 * S, 0, 0]}><sphereGeometry args={[0.27, 24, 16]} /><meshStandardMaterial color='#d4d4d8' /></mesh>}
        <Label position={[x.x * S, 0.3, -x.y * S]} always>{x.crashed ? 'crashed' : `${((r - earth.R) / 1000).toFixed(0)} km · ${(v / 1000).toFixed(2)} km/s`}</Label>
      </group>}
      controls={<div className='space-y-3'>
        <Slider spec={spec('altitude')} value={p.altitude} onChange={(v) => { set('altitude', v); clock.reset() }} label='Launch altitude (resets)' />
        <Slider spec={spec('speed')} value={p.speed} onChange={(v) => { set('speed', v); clock.reset() }} label='Launch speed (resets)' />
        <Range label='Flight-path angle (°)' value={fpa} min={-30} max={30} step={1} onChange={(v) => { setFpa(v); clock.reset() }} />
        <div className='grid grid-cols-2 gap-1.5'>
          <Btn onClick={() => { set('speed', +(circularV(earth, r0) / 1000).toFixed(2)); setFpa(0); clock.reset() }}>Circular speed</Btn>
          <Btn onClick={() => { set('speed', Math.min(13, +(escapeV(earth, r0) / 1000 + 0.01).toFixed(2))); setFpa(0); clock.reset() }}>Escape speed</Btn>
        </div>
        <Segmented label='Time compression (× 10)' value={warp} onChange={setWarp} options={WARP3} />
        <Select label='Show the Moon' value={target} onChange={setTarget} options={[{ value: 'body', label: 'Yes (to scale distance)' }, { value: 'none', label: 'No' }]} />
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Orbit type' value={el.kind} strong />
        <Readout label='Circular speed at launch radius' value={circularV(earth, r0) / 1000} unit='km/s' />
        <Readout label='Escape speed at launch radius' value={escapeV(earth, r0) / 1000} unit='km/s' />
        <Readout label='Eccentricity' value={el.e} />
        <Readout label='Period' value={Number.isFinite(el.period) ? el.period / 60 : null} unit='min' />
        <Readout label='Perigee / apogee altitude' value={`${((el.rp - earth.R) / 1000).toFixed(0)} km / ${Number.isFinite(el.ra) ? ((el.ra - earth.R) / 1000).toFixed(0) + ' km' : '∞'}`} />
        <Readout label='Specific energy KE + U (per kg)' value={(v * v) / 2 - GM / Math.max(r, 1)} unit='J/kg' />
        <Readout label='g at this height' value={GM / (r * r)} unit='m/s²' />
        <Readout label='Elapsed' value={x.t / 3600} unit='h' />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>Below the circular speed the orbit becomes an ellipse with its apogee at the launch point; too slow and it hits Earth.</li><li>At or above √(2GM/r) the satellite escapes: its total energy is zero or positive.</li><li>A satellite is in continuous free fall: it falls around the Earth.</li></ul>}
    />
  )
}
