/**
 * 3D statistical plotting for the Mathematics Lab (three.js coordinates: x to the right, value up, depth z).
 * Surfaces, ribbons and bars morph smoothly toward newly computed values (exponential damping per frame), so
 * a parameter change is seen as a continuous deformation of the actual function, never a jump.
 */
import { useEffect, useMemo, useRef, type ReactNode } from 'react'
import { useFrame } from '@react-three/fiber'
import { Html, Line } from '@react-three/drei'
import * as THREE from 'three'
import { fmt, useSim } from '../engine/core'

export type Range = [number, number]
export const lin = (d: Range, r: Range) => (v: number) => r[0] + ((v - d[0]) / (d[1] - d[0])) * (r[1] - r[0])

/** Blue → cyan → white-ish scientific colour ramp for heights in [0, 1]. */
export function ramp(t: number, out = new THREE.Color()) {
  const x = Math.max(0, Math.min(1, t))
  const stops: [number, number, number, number][] = [[0, 0.86, 0.93, 0.99], [0.35, 0.49, 0.83, 0.99], [0.7, 0.13, 0.6, 0.93], [1, 0.03, 0.32, 0.72]]
  for (let i = 1; i < stops.length; i++) if (x <= stops[i][0]) {
    const [a, r0, g0, b0] = stops[i - 1], [b, r1, g1, b1] = stops[i], f = (x - a) / (b - a)
    return out.setRGB(r0 + (r1 - r0) * f, g0 + (g1 - g0) * f, b0 + (b1 - b0) * f)
  }
  return out.setRGB(0.03, 0.32, 0.72)
}

/**
 * Surface y = f(u, v) over a rectangle, drawn with `w × d` world size and heights × `scale`. Re-evaluated when
 * `deps` change; vertices morph to the new heights. `highlight(u, v)` may return a colour to override the ramp.
 */
export function Surface({ f, u, v, n = 64, w = 8, d = 8, scale = 1, maxH, deps, opacity = 0.92, highlight, wire = true }: {
  f: (u: number, v: number) => number; u: Range; v: Range; n?: number; w?: number; d?: number; scale?: number; maxH?: number; deps: unknown[]; opacity?: number
  highlight?: (u: number, v: number) => string | null; wire?: boolean
}) {
  const geom = useMemo(() => { const g = new THREE.PlaneGeometry(w, d, n, n); g.rotateX(-Math.PI / 2); g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array((n + 1) * (n + 1) * 3), 3)); return g }, [w, d, n])
  useEffect(() => () => geom.dispose(), [geom])
  const target = useMemo(() => {
    const t = new Float32Array((n + 1) * (n + 1)), cols: (string | null)[] = []
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
      // PlaneGeometry after rotateX: row j runs along +z (front), column i along +x
      const uu = u[0] + (i / n) * (u[1] - u[0]), vv = v[1] - (j / n) * (v[1] - v[0])
      const y = f(uu, vv)
      t[j * (n + 1) + i] = Number.isFinite(y) ? y * scale : 0
      cols.push(highlight ? highlight(uu, vv) : null)
    }
    return { t, cols }
  }, deps) // eslint-disable-line react-hooks/exhaustive-deps
  const cur = useRef<Float32Array | null>(null)
  const c = useMemo(() => new THREE.Color(), [])
  const settled = useRef(false)
  useEffect(() => { settled.current = false }, [target])
  useFrame((_, dt) => {
    if (settled.current) return
    if (!cur.current || cur.current.length !== target.t.length) cur.current = new Float32Array(target.t.length)
    const pos = geom.attributes.position.array as Float32Array, col = geom.attributes.color.array as Float32Array
    const k = 1 - Math.exp(-7 * Math.min(dt, 0.05))
    let top = maxH ?? 0, moving = false
    if (maxH === undefined) for (const y of target.t) top = Math.max(top, y)
    top = top || 1
    for (let i = 0; i < target.t.length; i++) {
      const diff = target.t[i] - cur.current[i]
      if (Math.abs(diff) > 1e-4 * top) moving = true
      cur.current[i] += diff * k
      pos[i * 3 + 1] = cur.current[i]
      const hc = target.cols[i]
      if (hc) c.set(hc); else ramp(cur.current[i] / top, c)
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b
    }
    geom.attributes.position.needsUpdate = true
    geom.attributes.color.needsUpdate = true
    geom.computeVertexNormals()
    geom.computeBoundingSphere()
    if (!moving) settled.current = true
  })
  return (
    <group>
      <mesh geometry={geom} castShadow receiveShadow><meshStandardMaterial vertexColors side={THREE.DoubleSide} transparent={opacity < 1} opacity={opacity} roughness={0.55} metalness={0.05} /></mesh>
      {wire && <mesh geometry={geom}><meshBasicMaterial wireframe color='#0369a1' transparent opacity={0.08} /></mesh>}
    </group>
  )
}

export type BarSpec = { x: number; z?: number; h: number; color?: string; w?: number; d?: number }
/**
 * Instanced bars (one draw call) whose heights glide to new values. Positions are world coordinates of the
 * bar base centre; heights in world units.
 */
export function Bars({ bars, w = 0.5, d = 0.5, color = '#0284c7', opacity = 1, max = 400 }: { bars: BarSpec[]; w?: number; d?: number; color?: string; opacity?: number; max?: number }) {
  const ref = useRef<THREE.InstancedMesh>(null)
  const cur = useRef<Float32Array>(new Float32Array(max))
  const m = useMemo(() => new THREE.Matrix4(), [])
  const c = useMemo(() => new THREE.Color(), [])
  const s = useMemo(() => new THREE.Vector3(), [])
  const p = useMemo(() => new THREE.Vector3(), [])
  const q = useMemo(() => new THREE.Quaternion(), [])
  useEffect(() => {
    const mesh = ref.current
    if (!mesh) return
    bars.slice(0, max).forEach((b, i) => mesh.setColorAt(i, c.set(b.color ?? color)))
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  }, [bars, color, c, max])
  useFrame((_, dt) => {
    const mesh = ref.current
    if (!mesh) return
    const k = 1 - Math.exp(-8 * Math.min(dt, 0.05))
    const n = Math.min(bars.length, max)
    for (let i = 0; i < n; i++) {
      const b = bars[i]
      cur.current[i] += (b.h - cur.current[i]) * k
      const h = Math.max(1e-4, cur.current[i])
      s.set(b.w ?? w, h, b.d ?? d)
      p.set(b.x, h / 2, b.z ?? 0)
      mesh.setMatrixAt(i, m.compose(p, q, s))
    }
    mesh.count = n
    mesh.instanceMatrix.needsUpdate = true
  })
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, max]} castShadow receiveShadow frustumCulled={false}>
      <boxGeometry args={[1, 1, 1]} />
      <meshStandardMaterial color='#ffffff' transparent={opacity < 1} opacity={opacity} roughness={0.45} metalness={0.05} />
    </instancedMesh>
  )
}

/**
 * A density curve extruded into a ribbon of depth `depth` (front face filled, top surface shaded). Values morph
 * when `ys` change. `fill(x)` chooses the colour of the area under the curve at x (for shaded regions).
 */
export function Ribbon({ xs, ys, sx, sy, z = 0, depth = 1, fill, color = '#0ea5e9', opacity = 0.9 }: { xs: number[]; ys: number[]; sx: (x: number) => number; sy: (y: number) => number; z?: number; depth?: number; fill?: (x: number) => string | null; color?: string; opacity?: number }) {
  const n = xs.length
  const geom = useMemo(() => {
    const g = new THREE.BufferGeometry()
    // per sample: front-bottom, front-top, back-top, back-bottom
    g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(n * 4 * 3), 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 4 * 3), 3))
    const idx: number[] = []
    for (let i = 0; i < n - 1; i++) {
      const a = i * 4, b = (i + 1) * 4
      idx.push(a, b, a + 1, b, b + 1, a + 1) // front face
      idx.push(a + 1, b + 1, a + 2, b + 1, b + 2, a + 2) // top
      idx.push(a + 3, a + 2, b + 3, b + 3, a + 2, b + 2) // back face
    }
    g.setIndex(idx)
    return g
  }, [n])
  useEffect(() => () => geom.dispose(), [geom])
  const cur = useRef<Float32Array>(new Float32Array(n))
  const cols = useMemo(() => xs.map((x) => fill?.(x) ?? null), [xs, fill])
  const c = useMemo(() => new THREE.Color(), [])
  const base = useMemo(() => new THREE.Color(color), [color])
  useFrame((_, dt) => {
    if (cur.current.length !== n) cur.current = new Float32Array(n)
    const pos = geom.attributes.position.array as Float32Array, col = geom.attributes.color.array as Float32Array
    const k = 1 - Math.exp(-8 * Math.min(dt, 0.05))
    const z0 = z + depth / 2, z1 = z - depth / 2
    for (let i = 0; i < n; i++) {
      const y = Number.isFinite(ys[i]) ? sy(ys[i]) - sy(0) : 0
      cur.current[i] += (y - cur.current[i]) * k
      const X = sx(xs[i]), Y0 = sy(0), Y = Y0 + cur.current[i]
      const v = [X, Y0, z0, X, Y, z0, X, Y, z1, X, Y0, z1]
      for (let j = 0; j < 12; j++) pos[i * 12 + j] = v[j]
      const fc = cols[i]
      if (fc) c.set(fc); else c.copy(base)
      for (let j = 0; j < 4; j++) {
        // a light top, the base colour on the faces
        const t = j === 1 || j === 2 ? 1 : 0.82
        col[i * 12 + j * 3] = c.r * t + (1 - t) * 0.1; col[i * 12 + j * 3 + 1] = c.g * t + (1 - t) * 0.1; col[i * 12 + j * 3 + 2] = c.b * t + (1 - t) * 0.15
      }
    }
    geom.attributes.position.needsUpdate = true
    geom.attributes.color.needsUpdate = true
    geom.computeVertexNormals()
    geom.computeBoundingSphere()
  })
  return <mesh geometry={geom} castShadow><meshStandardMaterial vertexColors side={THREE.DoubleSide} transparent={opacity < 1} opacity={opacity} roughness={0.5} /></mesh>
}

/** A flat labelled plotting floor with x ticks along the front and an optional vertical value axis. */
export function PlotFrame({ x, sx, ticks, y, sy, yTicks, depth = 2, xLabel, yLabel, z = 0, wall = true }: {
  x: Range; sx: (v: number) => number; ticks: number[]; y?: Range; sy?: (v: number) => number; yTicks?: number[]; depth?: number; xLabel?: ReactNode; yLabel?: ReactNode; z?: number; wall?: boolean
}) {
  const { overlays } = useSim()
  const X0 = sx(x[0]), X1 = sx(x[1]), zf = z + depth / 2 + 0.05, zb = z - depth / 2
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[(X0 + X1) / 2, -0.004, z]} receiveShadow><planeGeometry args={[X1 - X0 + 0.6, depth + 0.6]} /><meshStandardMaterial color='#ffffff' roughness={0.9} /></mesh>
      <Line points={[[X0, 0, zf], [X1, 0, zf]]} color='#334155' lineWidth={1.5} />
      {ticks.map((t) => <group key={t}>
        <Line points={[[sx(t), 0, zf], [sx(t), 0, zf + 0.1]]} color='#334155' lineWidth={1} />
        <Line points={[[sx(t), 0.001, zb], [sx(t), 0.001, zf]]} color='#e2e8f0' lineWidth={0.6} />
        {overlays.labels && <Html position={[sx(t), -0.05, zf + 0.32]} center zIndexRange={[5, 0]} style={{ pointerEvents: 'none' }}><span className='text-[10px] text-slate-500 tabular-nums'>{fmt(t, 3)}</span></Html>}
      </group>)}
      {xLabel && <Html position={[X1 + 0.5, 0, zf]} center zIndexRange={[5, 0]} style={{ pointerEvents: 'none' }}><span className='text-[11px] font-semibold whitespace-nowrap text-slate-600 italic'>{xLabel}</span></Html>}
      {y && sy && <>
        {wall && <mesh position={[(X0 + X1) / 2, (sy(y[0]) + sy(y[1])) / 2, zb - 0.01]}><planeGeometry args={[X1 - X0, sy(y[1]) - sy(y[0])]} /><meshStandardMaterial color='#f8fafc' transparent opacity={0.6} side={THREE.DoubleSide} /></mesh>}
        <Line points={[[X0, sy(y[0]), zb], [X0, sy(y[1]), zb]]} color='#334155' lineWidth={1.5} />
        {(yTicks ?? []).map((t) => <group key={t}>
          <Line points={[[X0, sy(t), zb], [X1, sy(t), zb]]} color='#e2e8f0' lineWidth={0.6} />
          {overlays.labels && <Html position={[X0 - 0.35, sy(t), zb]} center zIndexRange={[5, 0]} style={{ pointerEvents: 'none' }}><span className='text-[10px] text-slate-500 tabular-nums'>{fmt(t, 3)}</span></Html>}
        </group>)}
        {yLabel && <Html position={[X0, sy(y[1]) + 0.35, zb]} center zIndexRange={[5, 0]} style={{ pointerEvents: 'none' }}><span className='text-[11px] font-semibold whitespace-nowrap text-slate-600 italic'>{yLabel}</span></Html>}
      </>}
    </group>
  )
}

/** Nice tick values covering [a, b]. */
export function ticksFor(a: number, b: number, count = 6): number[] {
  if (!(b > a)) return [a]
  const step0 = (b - a) / count, mag = 10 ** Math.floor(Math.log10(step0))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => (b - a) / s <= count) ?? 10 * mag
  const out: number[] = []
  for (let v = Math.ceil(a / step) * step; v <= b + step * 1e-9; v += step) out.push(Number(v.toFixed(10)))
  return out
}

/** A vertical marker pole with a label (mean, critical value, statistic …). Glides along x. */
export function Marker({ x, h, color = '#0f172a', label, z = 0, depth = 1.2, radius = 0.025 }: { x: number; h: number; color?: string; label?: ReactNode; z?: number; depth?: number; radius?: number }) {
  const g = useRef<THREE.Group>(null)
  const cx = useRef(x), ch = useRef(h)
  useFrame((_, dt) => {
    const k = 1 - Math.exp(-7 * Math.min(dt, 0.05))
    cx.current += (x - cx.current) * k
    ch.current += (h - ch.current) * k
    if (g.current) { g.current.position.x = cx.current; g.current.scale.y = Math.max(1e-3, ch.current) }
  })
  return (
    <group ref={g} position={[x, 0, z]}>
      <mesh position={[0, 0.5, 0]}><cylinderGeometry args={[radius, radius, 1, 10]} /><meshStandardMaterial color={color} /></mesh>
      <mesh position={[0, 0.002, 0]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[0.04, depth]} /><meshBasicMaterial color={color} /></mesh>
      {label && <Html position={[0, 1.08, 0]} center zIndexRange={[20, 0]} style={{ pointerEvents: 'none', transform: 'none' }}><div className='rounded border border-white/70 bg-white/90 px-1.5 py-0.5 text-[11px] font-semibold whitespace-nowrap shadow-sm' style={{ color }}>{label}</div></Html>}
    </group>
  )
}

/** Instanced spheres for point clouds (scatter plots, samples). Positions in world coordinates. */
export function Points3D({ points, color = '#0284c7', colors, r = 0.06, max = 4000 }: { points: [number, number, number][]; color?: string; colors?: string[]; r?: number; max?: number }) {
  const ref = useRef<THREE.InstancedMesh>(null)
  const m = useMemo(() => new THREE.Matrix4(), [])
  const c = useMemo(() => new THREE.Color(), [])
  useEffect(() => {
    const mesh = ref.current
    if (!mesh) return
    const n = Math.min(points.length, max)
    for (let i = 0; i < n; i++) {
      mesh.setMatrixAt(i, m.makeTranslation(points[i][0], points[i][1], points[i][2]))
      mesh.setColorAt(i, c.set(colors?.[i] ?? color))
    }
    mesh.count = n
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    mesh.computeBoundingSphere()
  }, [points, colors, color, max, m, c])
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, max]} castShadow frustumCulled={false}>
      <sphereGeometry args={[r, 12, 8]} />
      <meshStandardMaterial color='#ffffff' roughness={0.35} />
    </instancedMesh>
  )
}

/** A ball falling from `from` to `to` (world coordinates) over `dur` simulated seconds. */
export type Drop = { from: [number, number, number]; to: [number, number, number]; age: number; dur: number; color?: string }
/**
 * Animated falling samples (one instanced mesh). The owner advances `age` in its simulation step and removes
 * finished drops (after counting them); this component only draws the current list.
 */
export function Drops({ drops, color = '#f59e0b', r = 0.08, max = 300 }: { drops: React.MutableRefObject<Drop[]>; color?: string; r?: number; max?: number }) {
  const ref = useRef<THREE.InstancedMesh>(null)
  const m = useMemo(() => new THREE.Matrix4(), [])
  const c = useMemo(() => new THREE.Color(), [])
  useFrame(() => {
    const mesh = ref.current
    if (!mesh) return
    const list = drops.current
    const n = Math.min(list.length, max)
    for (let i = 0; i < n; i++) {
      const d = list[i], k = Math.min(1, d.age / d.dur), e = k * k // accelerating fall
      mesh.setMatrixAt(i, m.makeTranslation(d.from[0] + (d.to[0] - d.from[0]) * k, d.from[1] + (d.to[1] - d.from[1]) * e, d.from[2] + (d.to[2] - d.from[2]) * k))
      mesh.setColorAt(i, c.set(d.color ?? color))
    }
    mesh.count = n
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  })
  return <instancedMesh ref={ref} args={[undefined, undefined, max]} frustumCulled={false} castShadow><sphereGeometry args={[r, 14, 10]} /><meshStandardMaterial color='#ffffff' emissive={color} emissiveIntensity={0.15} roughness={0.3} /></instancedMesh>
}
