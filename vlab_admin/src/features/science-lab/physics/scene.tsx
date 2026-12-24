/** Shared 3D pieces for the physics experiments. */
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { Label, type V3 } from '../engine/three'

/** Floor strip with 1 m tick marks; `offset` scrolls it so a moving body can stay in view. */
export function Track({ length = 20, offset = 0, y = 0, width = 1.2, color = '#e2e8f0', labels = true }: { length?: number; offset?: number; y?: number; width?: number; color?: string; labels?: boolean }) {
  const start = Math.floor(offset - length / 2), end = Math.ceil(offset + length / 2)
  const ticks: number[] = []
  for (let i = start; i <= end; i++) ticks.push(i)
  return (
    <group position={[0, y, 0]}>
      <mesh position={[0, -0.03, 0]} receiveShadow><boxGeometry args={[length + 2, 0.06, width]} /><meshStandardMaterial color={color} roughness={0.9} /></mesh>
      {ticks.map((t) => (
        <group key={t} position={[t - offset, 0.001, width / 2 - 0.05]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[0.02, t % 5 === 0 ? 0.25 : 0.12]} /><meshBasicMaterial color='#64748b' /></mesh>
          {labels && t % 5 === 0 && <Label position={[0, 0.02, 0.15]} small>{t} m</Label>}
        </group>
      ))}
    </group>
  )
}

/** Box-shaped cart with wheels. */
export function Cart({ position, size = [0.6, 0.3, 0.4], color = '#0d9488', label }: { position: V3; size?: V3; color?: string; label?: string }) {
  return (
    <group position={position}>
      <mesh position={[0, size[1] / 2 + 0.06, 0]} castShadow><boxGeometry args={size} /><meshStandardMaterial color={color} roughness={0.5} /></mesh>
      {[-1, 1].flatMap((sx) => [-1, 1].map((sz) => (
        <mesh key={`${sx}${sz}`} position={[sx * size[0] * 0.33, 0.06, sz * size[2] * 0.5]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.06, 0.06, 0.04, 16]} /><meshStandardMaterial color='#1e293b' /></mesh>
      )))}
      {label && <Label position={[0, size[1] + 0.3, 0]} small>{label}</Label>}
    </group>
  )
}

/** Helical spring between two points along x (coil count fixed, so it visibly compresses). */
export function Spring({ from, to, coils = 14, radius = 0.08, color = '#64748b' }: { from: V3; to: V3; coils?: number; radius?: number; color?: string }) {
  const geom = useMemo(() => {
    const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to)
    const axis = b.clone().sub(a), len = axis.length()
    const dir = axis.clone().normalize()
    const perp = Math.abs(dir.y) < 0.9 ? new THREE.Vector3(0, 1, 0).cross(dir).normalize() : new THREE.Vector3(1, 0, 0).cross(dir).normalize()
    const perp2 = dir.clone().cross(perp)
    const pts: THREE.Vector3[] = []
    const n = coils * 16
    for (let i = 0; i <= n; i++) {
      const t = i / n, ang = t * coils * Math.PI * 2
      const rr = i < 8 || i > n - 8 ? 0 : radius
      pts.push(a.clone().add(dir.clone().multiplyScalar(t * len)).add(perp.clone().multiplyScalar(Math.cos(ang) * rr)).add(perp2.clone().multiplyScalar(Math.sin(ang) * rr)))
    }
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n, 0.012, 6, false)
  }, [from[0], from[1], from[2], to[0], to[1], to[2], coils, radius]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => geom.dispose(), [geom])
  return <mesh geometry={geom}><meshStandardMaterial color={color} metalness={0.6} roughness={0.3} /></mesh>
}

/** A flat, labelled 2-D drawing plane (for optics and field diagrams). */
export function Board({ width, height, color = '#ffffff' }: { width: number; height: number; color?: string }) {
  return <mesh position={[0, 0, -0.02]} receiveShadow><planeGeometry args={[width, height]} /><meshStandardMaterial color={color} roughness={1} /></mesh>
}

export const hash = (i: number, k: number) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x) }
export const WARP3 = [{ value: '1', label: '1×' }, { value: '10', label: '10×' }, { value: '100', label: '100×' }]
