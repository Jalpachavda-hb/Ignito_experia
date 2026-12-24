/** Experiment 1 (Linear Algebra): R³ as a vector space — a point, its position vector, projections and length. */
import { useRef, useState } from 'react'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import type * as THREE from 'three'
import { Play } from 'lucide-react'
import { SimLayout } from '../../engine/Shell'
import { Btn, Note, Readout, Slider } from '../../engine/ui'
import { useParams } from '../../engine/core'
import { Chips, COLORS, DynamicSegments, fromThree, GlideArrow, M, MathStage, MLabel, useGlide, useStages } from '../scene'
import { angle, norm, num, type Vec3 } from '../science/linalg'

const SAMPLE: { id: string; p: Vec3 }[] = [{ id: 'A', p: [3, 2, 2.5] }, { id: 'B', p: [-2, 3, 1] }, { id: 'C', p: [1, -3, -2] }, { id: 'D', p: [-3, -2, 3] }]
// Construction: point appears at O, moves to P (0.7 s), projection lines (1.9 s), vector grows (2.8 s), labels (3.8 s), magnitude (4.4 s).
const MARKS = [0.7, 1.9, 2.8, 3.8, 4.4]

export default function EuclideanSpace() {
  const { p, set, spec, setAll } = useParams()
  const { stage, restart } = useStages(MARKS)
  const [run, setRun] = useState(0)
  const replay = () => { restart(); setRun((r) => r + 1) }
  const target: Vec3 = [p.x, p.y, p.z]
  const len = norm(target)
  const moveTo = (v: Vec3) => setAll((o) => ({ ...o, x: v[0], y: v[1], z: v[2] }))
  const pick = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 4) return // that was a camera drag, not a click
    e.stopPropagation()
    const q = fromThree(e.point)
    moveTo([Math.round(q[0] * 10) / 10, Math.round(q[1] * 10) / 10, p.z])
  }
  const picked = SAMPLE.find((s) => s.p.every((v, i) => Math.abs(v - target[i]) < 1e-9))?.id
  const dirAngles = ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as Vec3[]).map((e) => (angle(target, e) * 180) / Math.PI)
  return (
    <SimLayout
      animated={false}
      camera={{ position: [8.5, 6.5, 9.5], target: [0, 0.8, 0], maxDistance: 40 }}
      scene={<Construction key={run} stage={stage} target={target} onPick={pick} onSelect={moveTo} picked={picked} len={len} />}
      controls={<div className='space-y-3'>
        <Slider spec={spec('x')} value={p.x} onChange={(v) => set('x', v)} />
        <Slider spec={spec('y')} value={p.y} onChange={(v) => set('y', v)} />
        <Slider spec={spec('z')} value={p.z} onChange={(v) => set('z', v)} />
        <div className='space-y-1'><div className='text-xs font-medium text-slate-700'>Select a point</div>
          <Chips value={picked} options={SAMPLE.map((s) => ({ value: s.id, label: `${s.id} (${s.p.join(', ')})` }))} onChange={(id) => moveTo(SAMPLE.find((x) => x.id === id)!.p)} />
        </div>
        <Btn onClick={replay} tone='primary'><Play className='h-3.5 w-3.5' />Replay construction</Btn>
        <Note>Click anywhere on the floor grid (the xy-plane) to move the point there, or click one of the violet points.</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Position vector v' value={`(${num(p.x)}, ${num(p.y)}, ${num(p.z)})`} strong />
        <Readout label='|v| = √(x² + y² + z²)' value={len} digits={4} />
        <Readout label='Projection on xy-plane' value={`(${num(p.x)}, ${num(p.y)}, 0)`} />
        <Readout label='Projection on xz-plane' value={`(${num(p.x)}, 0, ${num(p.z)})`} />
        <Readout label='Projection on yz-plane' value={`(0, ${num(p.y)}, ${num(p.z)})`} />
        <Readout label='Direction angles α, β, γ' value={len > 0 ? dirAngles.map((a) => `${num(a, 1)}°`).join(', ') : '—'} />
        <Readout label='cos²α + cos²β + cos²γ' value={len > 0 ? dirAngles.reduce((s, a) => s + Math.cos((a * Math.PI) / 180) ** 2, 0) : '—'} digits={4} />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'>
        <li>v = {num(p.x)}·e₁ + {num(p.y)}·e₂ + {num(p.z)}·e₃: every point of R³ is exactly one combination of the standard basis.</li>
        <li>The squared length is the sum of the squared components: {num(p.x ** 2)} + {num(p.y ** 2)} + {num(p.z ** 2)} = {num(len ** 2)}.</li>
      </ul>}
    />
  )
}

/** The staged construction; remounted (key) to replay it from the start. */
function Construction({ stage, target, onPick, onSelect, picked, len }: { stage: number; target: Vec3; onPick: (e: ThreeEvent<MouseEvent>) => void; onSelect: (v: Vec3) => void; picked?: string; len: number }) {
  const at: Vec3 = stage >= 1 ? target : [0, 0, 0]
  const pos = useGlide(at, 4.5)
  const [x, y, z] = target
  return (
    <group>
      <MathStage />
      {/* the xy-plane is clickable: click to place the point there (z is kept) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} onClick={onPick} visible={false}><planeGeometry args={[10, 10]} /><meshBasicMaterial /></mesh>
      <FollowPoint pos={pos} label={stage >= 4 ? `P(${num(x, 1)}, ${num(y, 1)}, ${num(z, 1)})` : undefined} />
      {stage >= 2 && <>
        {/* drop lines to the three coordinate planes and the edges of the coordinate box */}
        <DynamicSegments dashed color='#64748b' compute={() => {
          const [a, b, c] = pos.current
          return [[a, b, c], [a, b, 0], [a, b, c], [a, 0, c], [a, b, c], [0, b, c], [a, b, 0], [a, 0, 0], [a, b, 0], [0, b, 0], [a, 0, c], [a, 0, 0], [a, 0, c], [0, 0, c], [0, b, c], [0, b, 0], [0, b, c], [0, 0, c]]
        }} />
        <ProjectionDots pos={pos} />
      </>}
      {stage >= 3 && <GlideArrow vec={target} color={COLORS.primary} radius={0.045} growIn={1} lambda={4.5} label={stage >= 5 ? `|v| = ${num(len, 3)}` : 'v'} />}
      {stage >= 4 && <>
        <MLabel at={[x, y, -0.35]} small color={COLORS.z}>({num(x, 1)}, {num(y, 1)}, 0)</MLabel>
        <MLabel at={[x, 0, z + 0.3]} small color={COLORS.y}>({num(x, 1)}, 0, {num(z, 1)})</MLabel>
        <MLabel at={[0, y, z + 0.3]} small color={COLORS.x}>(0, {num(y, 1)}, {num(z, 1)})</MLabel>
      </>}
      {/* the other selectable points */}
      {stage >= 5 && SAMPLE.filter((s) => s.id !== picked).map((s) => (
        <group key={s.id}>
          <mesh position={M(s.p)} onClick={(e) => { e.stopPropagation(); onSelect(s.p) }}
            onPointerOver={(e) => { e.stopPropagation(); document.body.style.cursor = 'pointer' }} onPointerOut={() => { document.body.style.cursor = '' }}>
            <sphereGeometry args={[0.1, 20, 14]} /><meshStandardMaterial color='#a5b4fc' />
          </mesh>
          <MLabel at={[s.p[0], s.p[1], s.p[2] + 0.35]} small color='#6366f1'>{s.id}</MLabel>
        </group>
      ))}
    </group>
  )
}

/** The point P, driven by the same glide as the projection lines so they never drift apart; pops in on mount. */
function FollowPoint({ pos, label }: { pos: React.MutableRefObject<Vec3>; label?: string }) {
  const g = useRef<THREE.Group>(null)
  const k = useRef(0)
  useFrame((_, dt) => {
    k.current = Math.min(1, k.current + Math.min(dt, 0.05) / 0.6)
    const e = k.current < 1 ? 1 + 0.25 * Math.sin(Math.PI * k.current) - (1 - k.current) ** 2 : 1
    if (g.current) { g.current.position.set(...M(pos.current)); g.current.scale.setScalar(Math.max(1e-4, e)) }
  })
  return (
    <group ref={g}>
      <mesh castShadow><sphereGeometry args={[0.13, 28, 18]} /><meshStandardMaterial color={COLORS.primary} emissive={COLORS.primary} emissiveIntensity={0.15} roughness={0.3} /></mesh>
      {label && <MLabel at={[0, 0, 0.45]} color={COLORS.primary} always>{label}</MLabel>}
    </group>
  )
}

function ProjectionDots({ pos }: { pos: React.MutableRefObject<Vec3> }) {
  const a = useRef<THREE.Mesh>(null), b = useRef<THREE.Mesh>(null), c = useRef<THREE.Mesh>(null)
  useFrame(() => {
    const [x, y, z] = pos.current
    a.current?.position.set(...M([x, y, 0])); b.current?.position.set(...M([x, 0, z])); c.current?.position.set(...M([0, y, z]))
  })
  return <>
    <mesh ref={a}><sphereGeometry args={[0.065, 16, 10]} /><meshStandardMaterial color={COLORS.z} /></mesh>
    <mesh ref={b}><sphereGeometry args={[0.065, 16, 10]} /><meshStandardMaterial color={COLORS.y} /></mesh>
    <mesh ref={c}><sphereGeometry args={[0.065, 16, 10]} /><meshStandardMaterial color={COLORS.x} /></mesh>
  </>
}
