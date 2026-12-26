/**
 * Shared 3D toolkit of the Mathematics Lab.
 *
 * Coordinates: experiments work in mathematical (x, y, z) with z pointing up. three.js is y-up, so every
 * position goes through M(): math (x, y, z) → three (x, z, −y). This keeps a right-handed system on screen
 * with x to the right, y going into the screen and z up. Linear maps use M4(A) = P A Pᵀ for the same reason.
 *
 * Animation: values glide to their targets with frame-rate-independent exponential damping (no tween library).
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useFrame } from '@react-three/fiber'
import { Grid, Html, Line } from '@react-three/drei'
import * as THREE from 'three'
import { useAnyFrame, useSim } from '../engine/core'
import { cxs as cx } from '../engine/ui'
import { num, type Mat3, type Vec3 } from './science/linalg'

export type T3 = [number, number, number]
export const M = (v: Vec3 | number[]): T3 => [v[0], v[2], -v[1]]
export const fromThree = (p: THREE.Vector3): Vec3 => [p.x, -p.z, p.y]
/** three.js matrix of the math linear map A (P A Pᵀ with P = math→three). */
export function M4(A: Mat3, out = new THREE.Matrix4()) {
  // P maps (x,y,z) → (x,z,−y). B = P A Pᵀ: B[i][j] = Σ P[i][k] A[k][l] P[j][l]
  const P = [[1, 0, 0], [0, 0, 1], [0, -1, 0]]
  const B = [0, 1, 2].map((i) => [0, 1, 2].map((j) => { let s = 0; for (let k = 0; k < 3; k++) for (let l = 0; l < 3; l++) s += P[i][k] * A[k][l] * P[j][l]; return s }))
  return out.set(B[0][0], B[0][1], B[0][2], 0, B[1][0], B[1][1], B[1][2], 0, B[2][0], B[2][1], B[2][2], 0, 0, 0, 0, 1)
}

export const COLORS = { x: '#e11d48', y: '#16a34a', z: '#2563eb', primary: '#0284c7', accent: '#06b6d4', violet: '#7c3aed', amber: '#f59e0b', ink: '#0f172a', muted: '#94a3b8', danger: '#dc2626', ok: '#059669' }

/* ───────── animation helpers ───────── */
const damp = THREE.MathUtils.damp
/** A vector that glides toward `target` (read `.current` inside frames). Works inside or outside the canvas. */
export function useGlide(target: Vec3, lambda = 6) {
  const ref = useRef<Vec3>([...target] as Vec3)
  useAnyFrame((_, dt) => {
    const c = ref.current
    for (let i = 0; i < 3; i++) c[i] = damp(c[i], target[i], lambda, Math.min(dt, 0.05))
  })
  return ref
}
/** A number that glides toward `target`; re-renders at most `hz` times a second while moving. */
export function useGlideValue(target: number, lambda = 6) {
  const ref = useRef(target)
  useAnyFrame((_, dt) => { ref.current = damp(ref.current, target, lambda, Math.min(dt, 0.05)) })
  return ref
}
/** Seconds since mount or since `restart()`, advanced every frame (independent of the simulation clock). */
export function useTimeline(speed = 1) {
  const t = useRef(0)
  const [, setSeq] = useState(0)
  useAnyFrame((_, dt) => { t.current += Math.min(dt, 0.05) * speed })
  return { t, restart: () => { t.current = 0; setSeq((x) => x + 1) } }
}
/** Ease-out cubic of the fraction of [a, b] elapsed at time t. */
export const phase = (t: number, a: number, b: number) => { const x = Math.max(0, Math.min(1, (t - a) / (b - a))); return 1 - (1 - x) ** 3 }

/** Scales its children from 0 to 1 about `at` (math coordinates) over `seconds` after mounting. Remount (key) to replay. */
export function Reveal({ at = [0, 0, 0], seconds = 0.9, children }: { at?: Vec3; seconds?: number; children: ReactNode }) {
  const g = useRef<THREE.Group>(null)
  const k = useRef(0)
  useFrame((_, dt) => {
    if (k.current >= 1 || !g.current) return
    k.current = Math.min(1, k.current + Math.min(dt, 0.05) / seconds)
    g.current.scale.setScalar(Math.max(1e-4, 1 - (1 - k.current) ** 3))
  })
  return <group position={M(at)}><group ref={g} scale={1e-4}>{children}</group></group>
}
/** Slowly turns its children about the vertical (math z) axis while `on`. */
export function Spin({ on, speed = 0.25, children }: { on: boolean; speed?: number; children: ReactNode }) {
  const g = useRef<THREE.Group>(null)
  useFrame((_, dt) => { if (on && g.current) g.current.rotation.y += Math.min(dt, 0.05) * speed })
  return <group ref={g}>{children}</group>
}

/* ───────── coordinate system ───────── */
export function Axes({ size = 5, ticks = true, tickStep = 1, labels = true, opacity = 1 }: { size?: number; ticks?: boolean; tickStep?: number; labels?: boolean; opacity?: number }) {
  const { overlays } = useSim()
  const axes: { key: 'x' | 'y' | 'z'; dir: Vec3 }[] = [{ key: 'x', dir: [1, 0, 0] }, { key: 'y', dir: [0, 1, 0] }, { key: 'z', dir: [0, 0, 1] }]
  const tickVals = useMemo(() => { const out: number[] = []; for (let v = -size + tickStep; v < size - 1e-9; v += tickStep) if (Math.abs(v) > 1e-9) out.push(Number(v.toFixed(6))); return out }, [size, tickStep])
  return (
    <group>
      {axes.map(({ key, dir }) => {
        const end = M(dir.map((d) => d * size) as Vec3), start = M(dir.map((d) => -d * size) as Vec3)
        return (
          <group key={key}>
            <Line points={[start, end]} color={COLORS[key]} lineWidth={2} transparent opacity={opacity} />
            <mesh position={end} quaternion={new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...M(dir)))}>
              <coneGeometry args={[0.07, 0.25, 16]} /><meshStandardMaterial color={COLORS[key]} transparent opacity={opacity} />
            </mesh>
            {labels && <Html position={M(dir.map((d) => d * (size + 0.45)) as Vec3)} center zIndexRange={[10, 0]} style={{ pointerEvents: 'none' }}>
              <span className='text-sm font-semibold italic' style={{ color: COLORS[key] }}>{key}</span>
            </Html>}
            {ticks && overlays.labels && tickVals.map((v) => (
              <Html key={v} position={M(dir.map((d) => d * v) as Vec3)} center zIndexRange={[5, 0]} style={{ pointerEvents: 'none' }}>
                <span className='text-[9px] text-slate-400 tabular-nums'>{num(v, 1)}</span>
              </Html>
            ))}
          </group>
        )
      })}
      <mesh><sphereGeometry args={[0.07, 20, 14]} /><meshStandardMaterial color={COLORS.ink} /></mesh>
      {labels && overlays.labels && <Html position={[0.18, -0.22, 0.18]} center style={{ pointerEvents: 'none' }}><span className='text-[10px] font-medium text-slate-500'>O</span></Html>}
    </group>
  )
}
/** The xy-plane (math) as an infinite-looking grid that fades with distance. */
export function FloorGrid({ size = 10, cell = 1, fade = 26, y = 0 }: { size?: number; cell?: number; fade?: number; y?: number }) {
  return <Grid position={[0, y - 0.001, 0]} args={[size, size]} cellSize={cell} cellThickness={0.6} cellColor='#cbd5e1' sectionSize={cell * 5} sectionThickness={1.1} sectionColor='#94a3b8' fadeDistance={fade} fadeStrength={1.4} infiniteGrid followCamera={false} />
}
/** Soft contact shadow under the scene for depth perception. */
export function Ground({ y = -0.002, size = 40 }: { y?: number; size?: number }) {
  return <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, y, 0]} receiveShadow><planeGeometry args={[size, size]} /><shadowMaterial opacity={0.12} /></mesh>
}

/* ───────── vectors and points ───────── */
const UP = new THREE.Vector3(0, 1, 0)
/**
 * An arrow from `from` to `from + vec` (math coordinates) that glides to new values. Geometry is updated
 * imperatively every frame, so dragging a slider re-renders nothing but the target.
 */
export function GlideArrow({ from = [0, 0, 0], vec, color, radius = 0.04, label, lambda = 7, grow = 1, opacity = 1, glide = true, growIn = 0, track }: { from?: Vec3; vec?: Vec3; color: string; radius?: number; label?: ReactNode; lambda?: number; grow?: number; opacity?: number; glide?: boolean; /** seconds to grow from the tail on mount */ growIn?: number; /** called every frame for the vector (no glide): for values driven by an animation */ track?: () => Vec3 }) {
  const g = useRef<THREE.Group>(null), shaft = useRef<THREE.Mesh>(null), head = useRef<THREE.Mesh>(null), tip = useRef<THREE.Group>(null)
  const cur = useRef({ from: [...from] as Vec3, vec: [...(vec ?? track?.() ?? [0, 0, 0])] as Vec3 })
  const trackRef = useRef(track)
  trackRef.current = track
  const intro = useRef(growIn > 0 ? 0 : 1)
  const tmp = useMemo(() => new THREE.Vector3(), [])
  useFrame((_, dt) => {
    const c = cur.current, h = Math.min(dt, 0.05)
    if (intro.current < 1) intro.current = Math.min(1, intro.current + h / growIn)
    const tv = trackRef.current?.()
    for (let i = 0; i < 3; i++) {
      c.from[i] = glide ? damp(c.from[i], from[i], lambda, h) : from[i]
      c.vec[i] = tv ? tv[i] : glide ? damp(c.vec[i], vec![i], lambda, h) : vec![i]
    }
    tmp.set(...M(c.vec))
    const len = tmp.length() * Math.max(0, Math.min(1, grow)) * (1 - (1 - intro.current) ** 3)
    const visible = len > 1e-3
    if (!g.current || !shaft.current || !head.current) return
    g.current.visible = visible
    if (!visible) return
    g.current.position.set(...M(c.from))
    g.current.quaternion.setFromUnitVectors(UP, tmp.normalize())
    const hl = Math.min(len * 0.4, radius * 6)
    shaft.current.scale.set(1, Math.max(1e-4, len - hl), 1)
    shaft.current.position.y = (len - hl) / 2
    head.current.scale.set(1, hl, 1)
    head.current.position.y = len - hl / 2
    if (tip.current) tip.current.position.y = len + 0.18
  })
  return (
    <group ref={g}>
      <mesh ref={shaft} castShadow><cylinderGeometry args={[radius, radius, 1, 14]} /><meshStandardMaterial color={color} transparent={opacity < 1} opacity={opacity} roughness={0.35} metalness={0.1} /></mesh>
      <mesh ref={head} castShadow><coneGeometry args={[radius * 2.6, 1, 20]} /><meshStandardMaterial color={color} transparent={opacity < 1} opacity={opacity} roughness={0.35} metalness={0.1} /></mesh>
      {label && <group ref={tip}><Html center zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}><div className='rounded border border-white/70 bg-white/90 px-1.5 py-0.5 text-[11px] font-semibold whitespace-nowrap shadow-sm' style={{ color }}>{label}</div></Html></group>}
    </group>
  )
}
/** A sphere that glides to `at` (math coordinates). */
export function GlidePoint({ at, color = COLORS.primary, r = 0.11, lambda = 6, label, onClick, scale = 1, popIn = 0 }: { at: Vec3; color?: string; r?: number; lambda?: number; label?: ReactNode; onClick?: () => void; scale?: number; /** seconds to pop in on mount */ popIn?: number }) {
  const g = useRef<THREE.Group>(null)
  const cur = useGlide(at, lambda)
  const intro = useRef(popIn > 0 ? 0 : 1)
  useFrame((_, dt) => {
    if (intro.current < 1) intro.current = Math.min(1, intro.current + Math.min(dt, 0.05) / popIn)
    // a slight overshoot makes the appearance read as an event
    const e = intro.current < 1 ? 1 + 0.25 * Math.sin(Math.PI * intro.current) - (1 - intro.current) ** 2 : 1
    if (g.current) { g.current.position.set(...M(cur.current)); g.current.scale.setScalar(Math.max(1e-4, scale * e)) }
  })
  return (
    <group ref={g}>
      <mesh castShadow onClick={onClick ? (e) => { e.stopPropagation(); onClick() } : undefined}><sphereGeometry args={[r, 28, 18]} /><meshStandardMaterial color={color} roughness={0.3} metalness={0.15} emissive={color} emissiveIntensity={0.15} /></mesh>
      {label && <Html position={[0, r + 0.25, 0]} center zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}><div className='rounded border border-white/70 bg-white/90 px-1.5 py-0.5 text-[11px] font-semibold whitespace-nowrap shadow-sm' style={{ color }}>{label}</div></Html>}
    </group>
  )
}
/** Static math-coordinate label. */
export function MLabel({ at, children, color = COLORS.ink, small, measure, always }: { at: Vec3; children: ReactNode; color?: string; small?: boolean; measure?: boolean; always?: boolean }) {
  const { overlays } = useSim()
  if (!always && !(measure ? overlays.measure : overlays.labels)) return null
  return <Html position={M(at)} center zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}><div className={cx('rounded border border-white/60 bg-white/90 px-1.5 py-0.5 font-medium whitespace-nowrap shadow-sm', small ? 'text-[9px]' : 'text-[11px]')} style={{ color }}>{children}</div></Html>
}
export function MLine({ points, color = COLORS.muted, width = 1.5, dashed, opacity = 1 }: { points: Vec3[]; color?: string; width?: number; dashed?: boolean; opacity?: number }) {
  return <Line points={points.map(M)} color={color} lineWidth={width} dashed={dashed} dashSize={0.12} gapSize={0.08} transparent={opacity < 1} opacity={opacity} />
}

/**
 * Line segments recomputed every frame from animated state (e.g. projection lines that follow a gliding
 * point). `compute` returns pairs of math points; the buffer is reused, so nothing re-renders.
 */
export function DynamicSegments({ compute, color = COLORS.muted, dashed, opacity = 1, max = 64 }: { compute: () => Vec3[]; color?: string; dashed?: boolean; opacity?: number; max?: number }) {
  const ref = useRef<THREE.LineSegments>(null)
  const geom = useMemo(() => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(max * 6), 3)); g.setDrawRange(0, 0); return g }, [max])
  const mat = useMemo(() => (dashed ? new THREE.LineDashedMaterial({ color, dashSize: 0.12, gapSize: 0.08, transparent: opacity < 1, opacity }) : new THREE.LineBasicMaterial({ color, transparent: opacity < 1, opacity })), [dashed, color, opacity])
  useEffect(() => () => { geom.dispose(); mat.dispose() }, [geom, mat])
  const fn = useRef(compute)
  fn.current = compute
  useFrame(() => {
    const pts = fn.current()
    const arr = geom.attributes.position.array as Float32Array
    const n = Math.min(pts.length, max * 2)
    for (let i = 0; i < n; i++) { const t = M(pts[i]); arr[i * 3] = t[0]; arr[i * 3 + 1] = t[1]; arr[i * 3 + 2] = t[2] }
    geom.attributes.position.needsUpdate = true
    geom.setDrawRange(0, n)
    geom.computeBoundingSphere()
    if (dashed) ref.current?.computeLineDistances()
  })
  return <lineSegments ref={ref} geometry={geom} material={mat} frustumCulled={false} />
}
/** Re-renders when the elapsed time crosses one of `marks` (for staged intro animations). */
export function useStages(marks: number[]) {
  const t = useRef(0)
  const [stage, setStage] = useState(0)
  const s = useRef(0)
  useAnyFrame((_, dt) => {
    t.current += Math.min(dt, 0.05)
    let k = 0
    while (k < marks.length && t.current >= marks[k]) k++
    if (k !== s.current) { s.current = k; setStage(k) }
  })
  return { t, stage, restart: () => { t.current = 0; s.current = 0; setStage(0) } }
}

/* ───────── lines and planes ───────── */
/** A line through `point` with direction `dir`, clipped to the box |x|,|y|,|z| ≤ half. */
export function clipLine(point: Vec3, dir: Vec3, half: number): [Vec3, Vec3] | null {
  let t0 = -Infinity, t1 = Infinity
  for (let i = 0; i < 3; i++) {
    if (Math.abs(dir[i]) < 1e-12) { if (Math.abs(point[i]) > half) return null; continue }
    let a = (-half - point[i]) / dir[i], b = (half - point[i]) / dir[i]
    if (a > b) [a, b] = [b, a]
    t0 = Math.max(t0, a); t1 = Math.min(t1, b)
  }
  if (!(t1 > t0)) return null
  return [[point[0] + dir[0] * t0, point[1] + dir[1] * t0, point[2] + dir[2] * t0], [point[0] + dir[0] * t1, point[1] + dir[1] * t1, point[2] + dir[2] * t1]]
}
export function InfiniteLine({ point = [0, 0, 0], dir, half = 5, color = COLORS.primary, width = 3, dashed, opacity = 1 }: { point?: Vec3; dir: Vec3; half?: number; color?: string; width?: number; dashed?: boolean; opacity?: number }) {
  const seg = clipLine(point, dir, half)
  if (!seg) return null
  return <MLine points={seg} color={color} width={width} dashed={dashed} opacity={opacity} />
}
/**
 * The plane n·x = d drawn as a translucent square of side `size` centred at the point of the plane closest
 * to the origin, with an outline. Glides when n or d change.
 */
export function PlaneSurface({ n, d = 0, size = 8, color = COLORS.accent, opacity = 0.28, outline = true, grid = false }: { n: Vec3; d?: number; size?: number; color?: string; opacity?: number; outline?: boolean; grid?: boolean }) {
  const g = useRef<THREE.Group>(null)
  const nn = Math.hypot(...n) || 1
  const target = [n[0] / nn, n[1] / nn, n[2] / nn, d / nn]
  const cur = useRef<number[]>([...target])
  const v = useMemo(() => new THREE.Vector3(), [])
  useFrame((_, dt) => {
    const c = cur.current, h = Math.min(dt, 0.05)
    for (let i = 0; i < 4; i++) c[i] = damp(c[i], target[i], 7, h)
    if (!g.current) return
    v.set(...M([c[0], c[1], c[2]]))
    if (v.lengthSq() < 1e-9) return
    v.normalize()
    g.current.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), v)
    g.current.position.copy(v.clone().multiplyScalar(c[3]))
  })
  const edges = useMemo(() => { const h = size / 2; return [[-h, -h, 0], [h, -h, 0], [h, h, 0], [-h, h, 0], [-h, -h, 0]] as T3[] }, [size])
  const gridLines = useMemo(() => { const h = size / 2, out: T3[][] = []; for (let k = -h + 1; k < h; k += 1) { out.push([[k, -h, 0], [k, h, 0]]); out.push([[-h, k, 0], [h, k, 0]]) } return out }, [size])
  return (
    <group ref={g}>
      <mesh renderOrder={2}><planeGeometry args={[size, size]} /><meshStandardMaterial color={color} transparent opacity={opacity} side={THREE.DoubleSide} depthWrite={false} roughness={0.6} /></mesh>
      {outline && <Line points={edges} color={color} lineWidth={1.5} />}
      {grid && gridLines.map((l, i) => <Line key={i} points={l} color={color} lineWidth={0.6} transparent opacity={0.45} />)}
    </group>
  )
}
/** The parallelogram / parallelepiped spanned by vectors (translucent faces). */
export function Parallelepiped({ a, b, c, color = COLORS.violet, opacity = 0.18 }: { a: Vec3; b: Vec3; c: Vec3; color?: string; opacity?: number }) {
  const geom = useMemo(() => {
    const corners: Vec3[] = []
    for (let i = 0; i < 8; i++) corners.push([0, 1, 2].map((k) => (i & 1 ? a[k] : 0) + (i & 2 ? b[k] : 0) + (i & 4 ? c[k] : 0)) as Vec3)
    const faces = [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]]
    const pos: number[] = []
    for (const [p, q, r, s] of faces) for (const idx of [p, q, r, p, r, s]) pos.push(...M(corners[idx]))
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.computeVertexNormals()
    return { g, corners }
  }, [a, b, c])
  useEffect(() => () => geom.g.dispose(), [geom])
  const E = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]]
  return (
    <group>
      <mesh geometry={geom.g} renderOrder={2}><meshStandardMaterial color={color} transparent opacity={opacity} side={THREE.DoubleSide} depthWrite={false} /></mesh>
      {E.map(([i, j], k) => <MLine key={k} points={[geom.corners[i], geom.corners[j]]} color={color} width={1.2} opacity={0.8} />)}
    </group>
  )
}

/* ───────── lattice for linear maps ───────── */
/** Line segments of the integer lattice in [−h, h]³ (math coordinates mapped to three). */
export function latticeGeometry(h = 2, step = 1) {
  const pos: number[] = []
  const vals: number[] = []
  for (let v = -h; v <= h + 1e-9; v += step) vals.push(v)
  for (const a of vals) for (const b of vals) {
    pos.push(...M([-h, a, b]), ...M([h, a, b]))
    pos.push(...M([a, -h, b]), ...M([a, h, b]))
    pos.push(...M([a, b, -h]), ...M([a, b, h]))
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  return g
}

/* ───────── UI widgets ───────── */
export function NumberCell({ value, onChange, step = 0.1, className, label }: { value: number; onChange: (v: number) => void; step?: number; className?: string; label?: string }) {
  const [text, setText] = useState(String(value))
  useEffect(() => { if (Number(text) !== value) setText(String(Number(value.toFixed(4)))) }, [value]) // eslint-disable-line react-hooks/exhaustive-deps
  return <input type='number' step={step} value={text} aria-label={label}
    onChange={(e) => { setText(e.target.value); const v = Number(e.target.value); if (e.target.value.trim() !== '' && Number.isFinite(v)) onChange(v) }}
    className={cx('w-full min-w-0 rounded border border-slate-200 bg-white px-1 py-1 text-center font-mono text-xs text-slate-900 focus:border-sky-500 focus:outline-none', className)} />
}
/** 3×3 matrix editor with bracket styling. */
export function MatrixInput({ value, onChange, label = 'A' }: { value: Mat3; onChange: (A: Mat3) => void; label?: string }) {
  return (
    <div className='flex items-center gap-2'>
      <span className='font-serif text-sm italic text-slate-700'>{label} =</span>
      <div className='grid flex-1 grid-cols-3 gap-1 border-x-2 border-slate-400 px-1.5 py-1' style={{ borderRadius: 6 }}>
        {value.map((row, i) => row.map((x, j) => (
          <NumberCell key={`${i}${j}`} value={x} label={`${label} row ${i + 1} column ${j + 1}`} onChange={(v) => onChange(value.map((r, a) => r.map((y, b) => (a === i && b === j ? v : y))) as Mat3)} />
        )))}
      </div>
    </div>
  )
}
export function VectorInput({ value, onChange, label, color }: { value: Vec3; onChange: (v: Vec3) => void; label: string; color?: string }) {
  return (
    <div className='flex items-center gap-2'>
      <span className='w-8 shrink-0 text-xs font-semibold' style={{ color }}>{label}</span>
      <div className='grid flex-1 grid-cols-3 gap-1'>
        {value.map((x, i) => <NumberCell key={i} value={x} label={`${label} component ${i + 1}`} onChange={(v) => onChange(value.map((y, k) => (k === i ? v : y)) as Vec3)} />)}
      </div>
    </div>
  )
}
/** Static matrix display. */
export function MatrixView({ A, label, digits = 2 }: { A: number[][]; label?: string; digits?: number }) {
  return (
    <div className='flex items-center gap-1.5 text-xs'>
      {label && <span className='font-serif italic text-slate-700'>{label} =</span>}
      <div className='grid gap-x-2 border-x-2 border-slate-400 px-1.5 font-mono tabular-nums text-slate-900' style={{ gridTemplateColumns: `repeat(${A[0]?.length ?? 1}, auto)`, borderRadius: 5 }}>
        {A.flat().map((x, i) => <span key={i} className='text-right'>{num(x, digits)}</span>)}
      </div>
    </div>
  )
}
export function Chips<T extends string>({ value, options, onChange }: { value?: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className='flex flex-wrap gap-1'>
      {options.map((o) => <button key={o.value} type='button' onClick={() => onChange(o.value)} className={cx('rounded-full border px-2 py-0.5 text-[11px] font-medium', value === o.value ? 'border-sky-500 bg-sky-50 text-sky-800' : 'border-slate-200 bg-white text-slate-600 hover:border-sky-300')}>{o.label}</button>)}
    </div>
  )
}
/** Standard scene lighting extras for the maths scenes (the shell already provides key/fill lights). */
export function MathStage({ children, grid = true, axes = true, size = 5, ticks = true }: { children?: ReactNode; grid?: boolean; axes?: boolean; size?: number; ticks?: boolean }) {
  return (
    <group>
      {grid && <FloorGrid />}
      {axes && <Axes size={size} ticks={ticks} />}
      {children}
    </group>
  )
}
