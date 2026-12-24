/** Reusable 3D building blocks: vector arrows, labels, lab bench, glass, dragging in a plane. */
import { useEffect, useMemo, useRef, type ReactNode } from 'react'
import { useThree, type ThreeEvent } from '@react-three/fiber'
import { Html } from '@react-three/drei'
import * as THREE from 'three'
import { useSim } from './core'

export type V3 = [number, number, number]
const UP = new THREE.Vector3(0, 1, 0)

/** Arrow from `from` along `vec` (length = |vec|·scale, clamped). Hidden when shorter than `minLength`. */
export function Arrow({ from, vec, color, scale = 1, radius = 0.03, maxLength = 6, minLength = 0.02, label }: { from: V3; vec: V3; color: string; scale?: number; radius?: number; maxLength?: number; minLength?: number; label?: ReactNode }) {
  const v = new THREE.Vector3(...vec)
  const len = Math.min(maxLength, v.length() * scale)
  if (!(len > minLength)) return null
  const q = new THREE.Quaternion().setFromUnitVectors(UP, v.clone().normalize())
  const head = Math.min(len * 0.35, radius * 6)
  return (
    <group position={from} quaternion={q}>
      <mesh position={[0, (len - head) / 2, 0]}><cylinderGeometry args={[radius, radius, Math.max(1e-4, len - head), 10]} /><meshStandardMaterial color={color} /></mesh>
      <mesh position={[0, len - head / 2, 0]}><coneGeometry args={[radius * 2.6, head, 14]} /><meshStandardMaterial color={color} /></mesh>
      {label && <Label position={[0, len + 0.12, 0]} color={color}>{label}</Label>}
    </group>
  )
}

/** HTML annotation anchored in 3D. Respects the Labels overlay unless `always`. */
export function Label({ position, children, color = '#0f172a', always, small, measure }: { position: V3; children: ReactNode; color?: string; always?: boolean; small?: boolean; measure?: boolean }) {
  const { overlays } = useSim()
  if (!always && !(measure ? overlays.measure : overlays.labels)) return null
  return (
    <Html position={position} center zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
      <div className={`rounded border border-white/60 bg-white/90 px-1.5 py-0.5 font-medium whitespace-nowrap shadow-sm ${small ? 'text-[9px]' : 'text-[11px]'}`} style={{ color }}>{children}</div>
    </Html>
  )
}

/** Laboratory bench top with legs; receives shadows. */
export function Bench({ width = 8, depth = 3.2, y = 0, color = '#e7e5e4' }: { width?: number; depth?: number; y?: number; color?: string }) {
  return (
    <group position={[0, y, 0]}>
      <mesh position={[0, -0.06, 0]} receiveShadow castShadow><boxGeometry args={[width, 0.12, depth]} /><meshStandardMaterial color={color} roughness={0.85} /></mesh>
      {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz], i) => (
        <mesh key={i} position={[sx * (width / 2 - 0.15), -0.9, sz * (depth / 2 - 0.15)]}><boxGeometry args={[0.1, 1.6, 0.1]} /><meshStandardMaterial color='#94a3b8' metalness={0.6} roughness={0.4} /></mesh>
      ))}
    </group>
  )
}

/** Shared physically-based glass look (borosilicate glassware). */
export const glassProps = { color: '#e0f2fe', transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0, transmission: 0, depthWrite: false, side: THREE.DoubleSide } as const

/** Open cylindrical glass vessel (beaker / tube) with optional liquid column. */
export function Beaker({ position = [0, 0, 0], radius = 0.5, height = 1.1, liquid = 0, liquidColor = '#bae6fd', liquidOpacity = 0.55, children }: { position?: V3; radius?: number; height?: number; liquid?: number; liquidColor?: string; liquidOpacity?: number; children?: ReactNode }) {
  const lh = Math.max(0, Math.min(1, liquid)) * height * 0.95
  return (
    <group position={position}>
      <mesh position={[0, height / 2, 0]}><cylinderGeometry args={[radius, radius, height, 40, 1, true]} /><meshPhysicalMaterial {...glassProps} /></mesh>
      <mesh position={[0, 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[radius, 40]} /><meshPhysicalMaterial {...glassProps} /></mesh>
      {lh > 0.002 && <mesh position={[0, lh / 2 + 0.015, 0]}><cylinderGeometry args={[radius * 0.97, radius * 0.97, lh, 40]} /><meshStandardMaterial color={liquidColor} transparent opacity={liquidOpacity} roughness={0.15} depthWrite={false} /></mesh>}
      {children}
    </group>
  )
}

/**
 * Drag an object in a plane. Returns pointer handlers for the draggable mesh. The orbit controls are
 * disabled while dragging so the camera does not move with the pointer.
 */
export function useDrag(plane: THREE.Plane, onDrag: (p: THREE.Vector3) => void, onEnd?: () => void, onStart?: () => void) {
  const controls = useThree((s) => s.controls) as unknown as { enabled: boolean } | null
  const dragging = useRef(false)
  const hit = useMemo(() => new THREE.Vector3(), [])
  const gl = useThree((s) => s.gl)
  return {
    onPointerDown: (e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation()
      dragging.current = true
      if (controls) controls.enabled = false
      ;(e.target as unknown as Element).setPointerCapture?.(e.pointerId)
      gl.domElement.style.cursor = 'grabbing'
      onStart?.()
    },
    onPointerMove: (e: ThreeEvent<PointerEvent>) => {
      if (!dragging.current) return
      e.stopPropagation()
      if (e.ray.intersectPlane(plane, hit)) onDrag(hit.clone())
    },
    onPointerUp: (e: ThreeEvent<PointerEvent>) => {
      if (!dragging.current) return
      dragging.current = false
      if (controls) controls.enabled = true
      ;(e.target as unknown as Element).releasePointerCapture?.(e.pointerId)
      gl.domElement.style.cursor = ''
      onEnd?.()
    },
    onPointerOver: () => { gl.domElement.style.cursor = 'grab' },
    onPointerOut: () => { if (!dragging.current) gl.domElement.style.cursor = '' },
  }
}

/** Disposes a geometry/material/texture created with useMemo when it is replaced or unmounted. */
export function useDispose<T extends { dispose: () => void }>(obj: T): T {
  useEffect(() => () => obj.dispose(), [obj])
  return obj
}

/** Tube through a list of points (wires, rays, trajectories) with proper disposal. */
export function Polyline({ points, color, radius = 0.015, opacity = 1 }: { points: V3[]; color: string; radius?: number; opacity?: number }) {
  const geom = useMemo(() => {
    if (points.length < 2) return null
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0)
    return new THREE.TubeGeometry(curve, Math.min(400, points.length * 2), radius, 6, false)
  }, [points, radius])
  useEffect(() => () => geom?.dispose(), [geom])
  if (!geom) return null
  return <mesh geometry={geom}><meshStandardMaterial color={color} transparent={opacity < 1} opacity={opacity} /></mesh>
}

/** Wavelength (nm) → sRGB hex, after Dan Bruton's approximation, with intensity falloff at the ends. */
export function wavelengthToColor(nm: number): string {
  let r = 0, g = 0, b = 0
  if (nm >= 380 && nm < 440) { r = -(nm - 440) / 60; b = 1 } else if (nm < 490) { g = (nm - 440) / 50; b = 1 } else if (nm < 510) { g = 1; b = -(nm - 510) / 20 } else if (nm < 580) { r = (nm - 510) / 70; g = 1 } else if (nm < 645) { r = 1; g = -(nm - 645) / 65 } else if (nm <= 780) { r = 1 }
  const f = nm < 420 ? 0.3 + (0.7 * (nm - 380)) / 40 : nm > 700 ? 0.3 + (0.7 * (780 - nm)) / 80 : 1
  const c = (v: number) => Math.round(255 * Math.pow(Math.max(0, v * f), 0.8)).toString(16).padStart(2, '0')
  return `#${c(r)}${c(g)}${c(b)}`
}
