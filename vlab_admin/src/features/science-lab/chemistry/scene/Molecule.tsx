/** Molecule renderer shared by the shapes, real-molecule and bonding labs. Coordinates in Å. */
import { useMemo } from 'react'
import { Line } from '@react-three/drei'
import type { ThreeEvent } from '@react-three/fiber'
import * as THREE from 'three'
import { cpk, vdw } from '../science/elements'
import type { Structure } from '../science/molecules'
import { Label, type V3 } from '../../engine/three'

export type MolStyle = 'ball' | 'space' | 'wire' | 'cloud'
const UP = new THREE.Vector3(0, 1, 0)

function Cylinder({ from, to, radius, color, opacity = 1 }: { from: THREE.Vector3; to: THREE.Vector3; radius: number; color: string; opacity?: number }) {
  const d = to.clone().sub(from)
  const len = d.length()
  const mid = from.clone().add(to).multiplyScalar(0.5)
  const q = new THREE.Quaternion().setFromUnitVectors(UP, d.clone().normalize())
  return (
    <mesh position={mid} quaternion={q} castShadow>
      <cylinderGeometry args={[radius, radius, len, 14]} />
      <meshStandardMaterial color={color} roughness={0.35} metalness={0.05} transparent={opacity < 1} opacity={opacity} />
    </mesh>
  )
}

/** A bond drawn as two half-cylinders in the colours of its atoms; multiple bonds offset in parallel. */
function Bond({ a, b, order, ca, cb, radius, refDir, dashedHalf }: { a: V3; b: V3; order: number; ca: string; cb: string; radius: number; refDir: THREE.Vector3; dashedHalf?: boolean }) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b)
  const d = B.clone().sub(A).normalize()
  let perp = new THREE.Vector3().crossVectors(d, refDir)
  if (perp.lengthSq() < 1e-6) perp = new THREE.Vector3().crossVectors(d, Math.abs(d.y) < 0.9 ? UP : new THREE.Vector3(1, 0, 0))
  perp.normalize()
  const n = Math.round(order) >= 3 ? 3 : Math.round(order) >= 2 || order === 1.5 ? 2 : 1
  const gap = radius * 2.4
  const offsets = n === 1 ? [0] : n === 2 ? [-gap / 2, gap / 2] : [-gap, 0, gap]
  const r = n === 1 ? radius : radius * 0.62
  return (
    <group>
      {offsets.map((o, i) => {
        const s = A.clone().add(perp.clone().multiplyScalar(o)), e = B.clone().add(perp.clone().multiplyScalar(o))
        const m = s.clone().add(e).multiplyScalar(0.5)
        const faint = dashedHalf && order === 1.5 && i === 1
        return <group key={i}><Cylinder from={s} to={m} radius={r} color={ca} opacity={faint ? 0.35 : 1} /><Cylinder from={m} to={e} radius={r} color={cb} opacity={faint ? 0.35 : 1} /></group>
      })}
    </group>
  )
}

/** Lone pair: a translucent lobe with two electron dots. */
export function LonePair({ origin, dir, colour = '#a78bfa', scale = 1 }: { origin: V3; dir: V3; colour?: string; scale?: number }) {
  const d = new THREE.Vector3(...dir).normalize()
  const q = new THREE.Quaternion().setFromUnitVectors(UP, d)
  const c = new THREE.Vector3(...origin).add(d.clone().multiplyScalar(0.55 * scale))
  return (
    <group position={c} quaternion={q}>
      <mesh scale={[0.22 * scale, 0.42 * scale, 0.22 * scale]}><sphereGeometry args={[1, 20, 16]} /><meshStandardMaterial color={colour} transparent opacity={0.3} depthWrite={false} /></mesh>
      {[-1, 1].map((s) => <mesh key={s} position={[s * 0.07 * scale, 0.08 * scale, 0]}><sphereGeometry args={[0.04 * scale, 10, 8]} /><meshStandardMaterial color='#4c1d95' /></mesh>)}
    </group>
  )
}

/** Arc between two directions from a centre, with its angle label. */
export function AngleArc({ centre, a, b, radius = 0.45, colour = '#0f766e' }: { centre: V3; a: V3; b: V3; radius?: number; colour?: string }) {
  const pts = useMemo(() => {
    const C = new THREE.Vector3(...centre)
    const u = new THREE.Vector3(...a).sub(C).normalize(), v = new THREE.Vector3(...b).sub(C).normalize()
    const ang = u.angleTo(v)
    const axis = new THREE.Vector3().crossVectors(u, v)
    if (axis.lengthSq() < 1e-8) axis.set(0, 0, 1)
    axis.normalize()
    const out: THREE.Vector3[] = []
    for (let i = 0; i <= 24; i++) out.push(C.clone().add(u.clone().applyAxisAngle(axis, (ang * i) / 24).multiplyScalar(radius)))
    return { out, ang, mid: C.clone().add(u.clone().applyAxisAngle(axis, ang / 2).multiplyScalar(radius + 0.22)) }
  }, [centre, a, b, radius])
  return (
    <group>
      <Line points={pts.out} color={colour} lineWidth={2} />
      <Label position={pts.mid.toArray() as V3} color={colour} small measure>{((pts.ang * 180) / Math.PI).toFixed(1)}°</Label>
    </group>
  )
}

export function MoleculeView({ s, style, labels = true, charges, onAtomDown, highlight, lonePairs = true, scale = 1 }: {
  s: Structure; style: MolStyle; labels?: boolean; charges?: number[]; onAtomDown?: (i: number, e: ThreeEvent<PointerEvent>) => void; highlight?: number[]; lonePairs?: boolean; scale?: number
}) {
  const refDir = useMemo(() => {
    // Offset multiple bonds within the molecular plane where one exists.
    if (s.atoms.length < 3) return new THREE.Vector3(0, 0, 1)
    const p = s.atoms.map((a) => new THREE.Vector3(...a.pos))
    const n = new THREE.Vector3().crossVectors(p[1].clone().sub(p[0]), p[2].clone().sub(p[0]))
    return n.lengthSq() > 1e-6 ? n.normalize() : new THREE.Vector3(0, 0, 1)
  }, [s])
  const atomR = (el: string) => (style === 'space' ? vdw(el) : style === 'wire' ? 0.06 : style === 'cloud' ? 0.16 : 0.26 * vdw(el) + 0.02) * scale
  const chargeColour = (q: number) => (q < 0 ? new THREE.Color('#dc2626').lerp(new THREE.Color('#ffffff'), Math.max(0, 1 - Math.min(1, -q * 2.2))) : new THREE.Color('#2563eb').lerp(new THREE.Color('#ffffff'), Math.max(0, 1 - Math.min(1, q * 2.2))))
  return (
    <group>
      {s.atoms.map((a, i) => (
        <group key={i} position={a.pos}>
          <mesh castShadow onPointerDown={onAtomDown ? (e) => onAtomDown(i, e) : undefined}>
            <sphereGeometry args={[atomR(a.el), 32, 24]} />
            <meshStandardMaterial color={cpk(a.el)} roughness={0.3} metalness={0.05} emissive={highlight?.includes(i) ? '#0d9488' : '#000000'} emissiveIntensity={highlight?.includes(i) ? 0.45 : 0} />
          </mesh>
          {style === 'cloud' && (
            <mesh><sphereGeometry args={[vdw(a.el) * scale, 32, 24]} /><meshStandardMaterial color={charges ? chargeColour(charges[i]) : cpk(a.el)} transparent opacity={0.28} depthWrite={false} roughness={0.9} /></mesh>
          )}
          {labels && <Label position={[0, atomR(a.el) + 0.22, 0]} small>{a.el}{charges && Math.abs(charges[i]) > 0.04 ? <sup className={charges[i] < 0 ? 'text-rose-600' : 'text-blue-600'}> δ{charges[i] < 0 ? '−' : '+'}</sup> : null}</Label>}
        </group>
      ))}
      {style !== 'space' && s.bonds.map((b, i) => (
        <Bond key={i} a={s.atoms[b.a].pos} b={s.atoms[b.b].pos} order={b.order} ca={cpk(s.atoms[b.a].el)} cb={cpk(s.atoms[b.b].el)} radius={(style === 'wire' ? 0.025 : 0.075) * scale} refDir={refDir} dashedHalf />
      ))}
      {lonePairs && style !== 'space' && s.lonePairs?.map((lp, i) => <LonePair key={i} origin={s.atoms[lp.atom].pos} dir={lp.dir} scale={scale} />)}
    </group>
  )
}
