/** Uniform circular motion: a ball on a string; release it to see it leave along the tangent. */
import { useRef, useState } from 'react'
import { SimLayout } from '../../engine/Shell'
import { useOnReset, useParams, useSimFrame, useTicker } from '../../engine/core'
import { Btn, Note, Readout, Slider, Toggle } from '../../engine/ui'
import { Arrow, Label, Polyline, type V3 } from '../../engine/three'

export default function CircularMotion() {
  const { p, set, spec } = useParams()
  useTicker(12)
  const s = useRef({ th: 0, t: 0, released: false, x: 0, z: 0, vx: 0, vz: 0, revs: 0, lastRevT: 0, measuredT: 0 })
  const [vectors, setVectors] = useState(true)
  useOnReset(() => { s.current = { th: 0, t: 0, released: false, x: 0, z: 0, vx: 0, vz: 0, revs: 0, lastRevT: 0, measuredT: 0 } })
  useSimFrame((dt) => {
    const x = s.current
    x.t += dt
    if (!x.released) {
      const before = Math.floor(x.th / (2 * Math.PI))
      x.th += p.omega * dt
      const after = Math.floor(x.th / (2 * Math.PI))
      if (after > before) { x.revs++; if (x.lastRevT > 0) x.measuredT = x.t - x.lastRevT; x.lastRevT = x.t }
      x.x = p.radius * Math.cos(x.th); x.z = -p.radius * Math.sin(x.th)
    } else { x.x += x.vx * dt; x.z += x.vz * dt }
  })
  const release = () => { const x = s.current; x.released = true; x.vx = -p.radius * p.omega * Math.sin(x.th); x.vz = -p.radius * p.omega * Math.cos(x.th) }
  const x = s.current
  const v = p.omega * p.radius, a = p.omega * p.omega * p.radius, F = p.mass * a
  const ball: V3 = [x.x, 1, x.z]
  const vel: V3 = x.released ? [x.vx, 0, x.vz] : [-v * Math.sin(x.th), 0, -v * Math.cos(x.th)]
  const acc: V3 = x.released ? [0, 0, 0] : [-x.x * p.omega ** 2, 0, -x.z * p.omega ** 2]
  const circle: V3[] = Array.from({ length: 65 }, (_, i) => [p.radius * Math.cos((i / 64) * 2 * Math.PI), 1, p.radius * Math.sin((i / 64) * 2 * Math.PI)])
  return (
    <SimLayout
      camera={{ position: [0, 5, 5], target: [0, 1, 0] }}
      scene={<group>
        <mesh position={[0, -0.02, 0]} receiveShadow><cylinderGeometry args={[6, 6, 0.04, 64]} /><meshStandardMaterial color='#e2e8f0' /></mesh>
        <mesh position={[0, 0.5, 0]}><cylinderGeometry args={[0.04, 0.06, 1, 12]} /><meshStandardMaterial color='#64748b' metalness={0.6} /></mesh>
        <Polyline points={circle} color='#94a3b8' radius={0.008} />
        {!x.released && <Polyline points={[[0, 1, 0], ball]} color='#0f172a' radius={0.01} />}
        <mesh position={ball} castShadow><sphereGeometry args={[0.08 + Math.cbrt(p.mass) * 0.06, 24, 16]} /><meshStandardMaterial color='#dc2626' /></mesh>
        {vectors && <>
          <Arrow from={ball} vec={vel} scale={0.25} color='#2563eb' label={`v = ${v.toFixed(2)} m/s`} />
          {!x.released && <Arrow from={ball} vec={acc} scale={0.08} maxLength={p.radius * 0.95} color='#dc2626' label={`a = ${a.toFixed(2)} m/s²`} />}
        </>}
        <Label position={[0, 1.4, 0]} small>ω = {p.omega} rad/s</Label>
      </group>}
      controls={<div className='space-y-3'>
        {(['mass', 'radius', 'omega'] as const).map((k) => <Slider key={k} spec={spec(k)} value={p[k]} onChange={(v) => set(k, v)} />)}
        <Btn tone='danger' disabled={x.released} onClick={release}>Cut the string</Btn>
        <Toggle label='Show velocity and acceleration vectors' checked={vectors} onChange={setVectors} />
        <Note>The velocity is always tangent to the circle, and the acceleration always points to the centre.</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Speed v = ωr' value={v} unit='m/s' strong />
        <Readout label='Centripetal acceleration v²/r' value={a} unit='m/s²' />
        <Readout label='Centripetal force (string tension) mv²/r' value={x.released ? 0 : F} unit='N' strong />
        <Readout label='Period T = 2π/ω' value={(2 * Math.PI) / p.omega} unit='s' />
        <Readout label='Period measured (stopwatch)' value={x.measuredT || null} unit='s' />
        <Readout label='Frequency' value={p.omega / (2 * Math.PI)} unit='Hz' />
        <Readout label='Revolutions' value={x.revs} digits={0} />
        <Readout label='Angle turned' value={((x.th * 180) / Math.PI) % 360} unit='°' />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'>
        {x.released ? <li>With no centripetal force the ball moves in a straight line along the tangent (Newton's first law).</li> : <li>The speed is constant, but the velocity keeps changing direction, so the ball is accelerating.</li>}
        <li>Doubling ω quadruples the required force (F = mω²r).</li>
      </ul>}
    />
  )
}
