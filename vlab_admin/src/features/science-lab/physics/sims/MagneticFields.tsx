/** Magnetic fields: bar magnets (pole model) with compasses and field lines, a solenoid (Biot–Savart) and a straight wire. */
import { useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { Line } from '@react-three/drei'
import * as THREE from 'three'
import { SimLayout } from '../../engine/Shell'
import { Graph } from '../../engine/Graph'
import { Note, Range, Readout, Segmented, Slider, Toggle } from '../../engine/ui'
import { useParams } from '../../engine/core'
import { Label, useDrag } from '../../engine/three'
import { MU0, barMagnetB, idealSolenoidB, loopB, solenoidAxisB, traceLine, wireB } from '../science/em'

type Mode = 'magnet' | 'solenoid' | 'wire'
const SC = 10 // scene units per metre
const MAG_L = 0.1, MAG_M = 2 // bar magnet length (m) and dipole moment (A·m²)

export default function MagneticFields() {
  const [mode, setMode] = useState<Mode>('magnet')
  const mp = { modes: [{ value: 'magnet', label: 'Bar magnets' }, { value: 'solenoid', label: 'Electromagnet (solenoid)' }, { value: 'wire', label: 'Straight wire' }], mode, onMode: (m: string) => setMode(m as Mode) }
  return mode === 'magnet' ? <Magnets {...mp} /> : mode === 'solenoid' ? <Solenoid {...mp} /> : <Wire {...mp} />
}
type MP = { modes: { value: string; label: string }[]; mode: Mode; onMode: (m: string) => void }

type Mag = { x: number; y: number; a: number }
function Compasses({ field, extent, n = 13 }: { field: (x: number, y: number) => [number, number]; extent: number; n?: number }) {
  const mesh = useRef<THREE.InstancedMesh>(null)
  const m4 = useMemo(() => new THREE.Matrix4(), [])
  const q = useMemo(() => new THREE.Quaternion(), [])
  const f = useRef(field); f.current = field
  useFrame(() => {
    if (!mesh.current) return
    let k = 0
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const x = -extent + (2 * extent * i) / (n - 1), y = -extent + (2 * extent * j) / (n - 1)
      const [bx, by] = f.current(x, y)
      q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.atan2(by, bx) - Math.PI / 2)
      m4.compose(new THREE.Vector3(x * SC, y * SC, 0.02), q, new THREE.Vector3(1, 1, 1))
      mesh.current.setMatrixAt(k++, m4)
    }
    mesh.current.instanceMatrix.needsUpdate = true
  })
  return <instancedMesh ref={mesh} args={[undefined, undefined, n * n]}><coneGeometry args={[0.05, 0.22, 3]} /><meshStandardMaterial color='#dc2626' /></instancedMesh>
}

function Magnets(mp: MP) {
  const [mags, setMags] = useState<Mag[]>([{ x: -0.06, y: 0, a: 0 }])
  const [compass, setCompass] = useState(true)
  const field = (x: number, y: number): [number, number] => mags.reduce<[number, number]>((acc, m) => { const b = barMagnetB(m.x, m.y, MAG_L, MAG_M, x, y, m.a); return [acc[0] + b[0], acc[1] + b[1]] }, [0, 0])
  const lines = useMemo(() => {
    const out: [number, number][][] = []
    for (const m of mags) {
      const nx = m.x + (Math.cos(m.a) * MAG_L) / 2, ny = m.y + (Math.sin(m.a) * MAG_L) / 2
      for (let i = 0; i < 14; i++) {
        const ang = (i / 14) * Math.PI * 2
        out.push(traceLine(field, nx + 0.006 * Math.cos(ang), ny + 0.006 * Math.sin(ang), 1, 0.004, 500, (x, y) => Math.abs(x) > 0.3 || Math.abs(y) > 0.3 || mags.some((q) => Math.hypot(x - (q.x - (Math.cos(q.a) * MAG_L) / 2), y - (q.y - (Math.sin(q.a) * MAG_L) / 2)) < 0.005)))
      }
    }
    return out
  }, [mags]) // eslint-disable-line react-hooks/exhaustive-deps
  const plane = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), [])
  const probe = field(0, 0.08)
  const force = mags.length === 2 ? forceBetween(mags[0], mags[1]) : null
  return (
    <SimLayout
      {...mp}
      camera={{ position: [0, 0, 6], target: [0, 0, 0], enableRotate: false }}
      scene={<group>
        <mesh position={[0, 0, -0.02]}><planeGeometry args={[6, 6]} /><meshStandardMaterial color='#f8fafc' /></mesh>
        {lines.map((pts, i) => pts.length > 1 && <Line key={i} points={pts.map(([x, y]) => [x * SC, y * SC, 0.01] as [number, number, number])} color='#475569' lineWidth={1} />)}
        {compass && <Compasses field={field} extent={0.26} />}
        {mags.map((m, i) => <MagnetMesh key={i} m={m} plane={plane} onMove={(x, y) => setMags((ms) => ms.map((q, k) => (k === i ? { ...q, x, y } : q)))} />)}
      </group>}
      controls={<div className='space-y-3'>
        <Segmented label='Magnets' value={String(mags.length)} onChange={(v) => setMags(v === '1' ? [{ x: -0.06, y: 0, a: 0 }] : [{ x: -0.12, y: 0, a: 0 }, { x: 0.12, y: 0, a: 0 }])} options={[{ value: '1', label: 'One' }, { value: '2', label: 'Two' }]} />
        {mags.map((m, i) => <Range key={i} label={`Magnet ${i + 1} orientation (°)`} value={Math.round((m.a * 180) / Math.PI)} min={0} max={360} step={15} onChange={(v) => setMags((ms) => ms.map((q, k) => (k === i ? { ...q, a: (v * Math.PI) / 180 } : q)))} />)}
        <Toggle label='Compass grid' checked={compass} onChange={setCompass} />
        <Note>Drag a magnet to move it. Turn magnet 2 to 180° to face like poles (repulsion), or 0° for unlike poles (attraction).</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='|B| 8 cm above the centre' value={Math.hypot(...probe) * 1e3} unit='mT' />
        <Readout label="Earth's field, for comparison" value={0.05} unit='mT' />
        {force != null && <Readout label='Force between the magnets (pole model)' value={force} unit={force > 0 ? 'N (repulsion)' : 'N (attraction)'} strong />}
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>Outside the magnet the field lines run from N to S; the compass needles (red end is N) follow them.</li><li>Like poles repel and unlike poles attract; the force falls off rapidly with distance.</li></ul>}
    />
  )
}
/** Force along the line joining two magnets: sum of pole–pole forces F = μ₀ q₁ q₂ / (4π r²). */
function forceBetween(a: Mag, b: Mag) {
  const q = MAG_M / MAG_L
  const poles = (m: Mag) => [[m.x + (Math.cos(m.a) * MAG_L) / 2, m.y + (Math.sin(m.a) * MAG_L) / 2, q], [m.x - (Math.cos(m.a) * MAG_L) / 2, m.y - (Math.sin(m.a) * MAG_L) / 2, -q]]
  const dx0 = b.x - a.x, dy0 = b.y - a.y, d = Math.hypot(dx0, dy0) || 1
  let F = 0
  for (const [x1, y1, q1] of poles(a)) for (const [x2, y2, q2] of poles(b)) { const dx = x2 - x1, dy = y2 - y1, r = Math.hypot(dx, dy) + 1e-4; F += ((MU0 / (4 * Math.PI)) * q1 * q2 / (r * r)) * ((dx * dx0 + dy * dy0) / (r * d)) }
  return F
}
function MagnetMesh({ m, plane, onMove }: { m: Mag; plane: THREE.Plane; onMove: (x: number, y: number) => void }) {
  const drag = useDrag(plane, (p) => onMove(p.x / SC, p.y / SC))
  return <group position={[m.x * SC, m.y * SC, 0.05]} rotation={[0, 0, m.a]} {...drag}>
    <mesh position={[MAG_L * SC / 4, 0, 0]}><boxGeometry args={[MAG_L * SC / 2, 0.25, 0.2]} /><meshStandardMaterial color='#dc2626' /></mesh>
    <mesh position={[-MAG_L * SC / 4, 0, 0]}><boxGeometry args={[MAG_L * SC / 2, 0.25, 0.2]} /><meshStandardMaterial color='#2563eb' /></mesh>
    <Label position={[MAG_L * SC / 4, 0, 0.15]} small always>N</Label>
    <Label position={[-MAG_L * SC / 4, 0, 0.15]} small always>S</Label>
  </group>
}

const SOL_L = 0.2, SOL_A = 0.025
function Solenoid(mp: MP) {
  const { p, set, spec } = useParams()
  const [core, setCore] = useState(false)
  const mur = core ? 200 : 1
  const loops = 16
  const field = useMemo(() => (x: number, y: number): [number, number] => {
    // Meridian plane: x = ρ (signed), y = z along the axis. Sum of N loops → scaled by turns/loops.
    let br = 0, bz = 0
    for (let k = 0; k < loops; k++) {
      const zk = -SOL_L / 2 + (SOL_L * (k + 0.5)) / loops
      const [r, z] = loopB(SOL_A, p.current, Math.abs(x), y - zk, 36)
      br += Math.sign(x || 1) * r; bz += z
    }
    const s = (p.turns / loops) * mur
    return [br * s, bz * s]
  }, [p.current, p.turns, mur])
  const lines = useMemo(() => Array.from({ length: 8 }, (_, i) => {
    const x0 = (-0.8 + (1.6 * i) / 7) * SOL_A
    const dir: 1 | -1 = p.current >= 0 ? 1 : -1
    return traceLine((x, y) => { const [a, b] = field(x, y); return [a * dir, b * dir] }, x0, 0, 1, 0.004, 420, (x, y) => Math.abs(x) > 0.25 || Math.abs(y) > 0.3).concat([])
  }), [field, p.current])
  const Bc = solenoidAxisB(p.turns, p.current, SOL_L, SOL_A, 0) * mur
  const axis: [number, number][] = Array.from({ length: 61 }, (_, i) => { const z = -0.3 + (0.6 * i) / 60; return [z * 100, solenoidAxisB(p.turns, p.current, SOL_L, SOL_A, z) * mur * 1000] })
  return (
    <SimLayout
      {...mp}
      camera={{ position: [0, 0, 6], target: [0, 0, 0], enableRotate: false }}
      scene={<group rotation={[0, 0, -Math.PI / 2]}>
        <mesh position={[0, 0, -0.05]}><planeGeometry args={[6, 6]} /><meshStandardMaterial color='#f8fafc' /></mesh>
        {lines.map((pts, i) => pts.length > 1 && <Line key={i} points={pts.map(([x, y]) => [x * SC, y * SC, 0.01] as [number, number, number])} color='#475569' lineWidth={1} />)}
        {Array.from({ length: 24 }, (_, k) => <mesh key={k} position={[0, (-SOL_L / 2 + (SOL_L * (k + 0.5)) / 24) * SC, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[SOL_A * SC, 0.025, 6, 24]} /><meshStandardMaterial color='#b45309' metalness={0.6} /></mesh>)}
        {core && <mesh><cylinderGeometry args={[SOL_A * SC * 0.8, SOL_A * SC * 0.8, SOL_L * SC * 1.1, 24]} /><meshStandardMaterial color='#71717a' metalness={0.7} /></mesh>}
        <Label position={[0.6, (SOL_L / 2) * SC + 0.3, 0]} always>{p.current >= 0 ? 'N' : 'S'}</Label>
        <Label position={[0.6, -(SOL_L / 2) * SC - 0.3, 0]} always>{p.current >= 0 ? 'S' : 'N'}</Label>
      </group>}
      graph={<Graph title='Field on the axis' xLabel='z (cm)' yLabel='B (mT)' series={[{ label: 'B', color: '#2563eb', points: axis }]} hlines={[{ y: idealSolenoidB(p.turns, p.current, SOL_L) * mur * 1000, label: 'μ₀nI (ideal)' }]} height={150} legend={false} />}
      controls={<div className='space-y-3'>
        <Slider spec={spec('current')} value={p.current} onChange={(v) => set('current', v)} />
        <Slider spec={spec('turns')} value={p.turns} onChange={(v) => set('turns', v)} />
        <Toggle label='Soft-iron core (μr ≈ 200, unsaturated)' checked={core} onChange={setCore} />
        <Note>Reverse the current to swap the N and S poles (right-hand grip rule).</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='B at the centre (Biot–Savart)' value={Bc * 1000} unit='mT' strong />
        <Readout label='Ideal long solenoid μ₀μr n I' value={idealSolenoidB(p.turns, p.current, SOL_L) * mur * 1000} unit='mT' />
        <Readout label='B at the ends (≈ half)' value={solenoidAxisB(p.turns, p.current, SOL_L, SOL_A, SOL_L / 2) * mur * 1000} unit='mT' />
        <Readout label='Turns per metre n' value={p.turns / SOL_L} />
        <Readout label='Solenoid' value={`${SOL_L * 100} cm long, ${SOL_A * 100} cm radius`} />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>Inside the coil the field is strong and nearly uniform; outside it looks like a bar magnet's.</li><li>B ∝ n I: more turns or more current make a stronger electromagnet, and an iron core multiplies it.</li></ul>}
    />
  )
}

function Wire(mp: MP) {
  const { p, set, spec } = useParams()
  const [r, setR] = useState(2)
  const I = p.current
  const curve: [number, number][] = Array.from({ length: 60 }, (_, i) => { const rr = 0.5 + i * 0.25; return [rr, wireB(Math.abs(I), rr / 100) * 1e6] })
  return (
    <SimLayout
      {...mp}
      camera={{ position: [3, 3, 4], target: [0, 0, 0] }}
      scene={<group>
        <mesh><cylinderGeometry args={[0.05, 0.05, 4, 16]} /><meshStandardMaterial color='#b45309' metalness={0.6} /></mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[2, 48]} /><meshStandardMaterial color='#f8fafc' transparent opacity={0.8} side={THREE.DoubleSide} /></mesh>
        {[0.4, 0.8, 1.2, 1.6].map((rr) => <mesh key={rr} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[rr, 0.006, 6, 64]} /><meshBasicMaterial color='#2563eb' /></mesh>)}
        {Array.from({ length: 8 }, (_, i) => { const a = (i / 8) * Math.PI * 2; const rr = r * 0.4; // B = μ₀I/(2πr) · (ŷ × r̂): the needle points along (sin a, 0, −cos a) for current up.
          return <group key={i} position={[Math.cos(a) * rr, 0.02, Math.sin(a) * rr]} rotation={[0, -a, 0]}><mesh rotation={[I >= 0 ? -Math.PI / 2 : Math.PI / 2, 0, 0]}><coneGeometry args={[0.04, 0.16, 3]} /><meshStandardMaterial color='#dc2626' /></mesh></group> })}
        <Label position={[0, 2.2, 0]} always>I = {I} A {I >= 0 ? '↑' : '↓'}</Label>
      </group>}
      graph={<Graph title='B against distance from the wire' xLabel='r (cm)' yLabel='B (µT)' series={[{ label: 'B', color: '#2563eb', points: curve }]} vlines={[{ x: r, label: 'compasses' }]} height={150} legend={false} />}
      controls={<div className='space-y-3'>
        <Slider spec={spec('current')} value={p.current} onChange={(v) => set('current', v)} />
        <Range label='Compass ring radius (cm)' value={r} min={1} max={5} step={0.5} onChange={setR} />
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='B at the compass ring μ₀I/(2πr)' value={wireB(Math.abs(I), r / 100) * 1e6} unit='µT' strong />
        <Readout label='Direction' value={I >= 0 ? 'anticlockwise seen from above' : 'clockwise seen from above'} />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>The field lines are circles around the wire (right-hand grip rule); B halves when the distance doubles.</li></ul>}
    />
  )
}
