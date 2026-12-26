/** Small building blocks shared by all equipment. */
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { darkSteel, steel, textTexture } from './geometry'

export const none = () => null
export const Box = ({ size, at = [0, 0, 0], mat, children, ...rest }) => <mesh position={at} castShadow receiveShadow {...(mat ? { material: mat } : {})} {...rest}><boxGeometry args={size} />{children}</mesh>
export const Rod = ({ r = 0.04, r2 = r, h, at = [0, 0, 0], mat = steel(), rot = [0, 0, 0], seg = 20, open = false }) => <mesh position={at} rotation={rot} material={mat} castShadow raycast={none}><cylinderGeometry args={[r2, r, h, seg, 1, open]} /></mesh>

/** Text on a surface; the texture is replaced only when the text changes. */
export function Label({ text, size, at, rot = [0, 0, 0], color = '#14202e', background = null, px = 56, mono = false }) {
  const [w, h] = size
  const map = useMemo(() => textTexture(text, { w: 256, h: Math.round((256 * h) / w), color, background, size: px, mono }), [text, w, h, color, background, px, mono])
  useEffect(() => () => map.dispose(), [map])
  return <mesh position={at} rotation={rot} raycast={none}><planeGeometry args={size} /><meshBasicMaterial map={map} transparent={!background} toneMapped={false} /></mesh>
}
export const Display = ({ text, size = [0.6, 0.24], at }) => <Label text={text} size={size} at={at} color='#7ff0c4' background='#10222c' px={72} mono />

export const hot = new THREE.Color('#ff4a1c')
/** Warm glow from the calculated surface temperature. */
export function HotSurface({ tempC, geometry, at, base = '#e9edf0', from = 120, to = 700 }) {
  const k = Math.max(0, Math.min(1, (tempC - from) / (to - from)))
  return <mesh position={at} raycast={none} receiveShadow>{geometry}<meshStandardMaterial color={base} emissive={hot} emissiveIntensity={k * 1.4} roughness={0.4} /></mesh>
}
export const Knob = ({ at, turn }) => (
  <group position={at} rotation-x={Math.PI / 2}>
    <Rod r={0.08} h={0.07} mat={darkSteel()} />
    <Box size={[0.02, 0.02, 0.03]} at={[-Math.cos(turn - 0.7) * 0.05, 0.035, -Math.sin(turn - 0.7) * 0.05]}><meshBasicMaterial color='#ffffff' /></Box>
  </group>
)
export const Lamp = ({ on, at }) => <mesh position={at} raycast={none}><sphereGeometry args={[0.03, 10, 8]} /><meshStandardMaterial color={on ? '#ff5a36' : '#8b98a5'} emissive='#ff3a1a' emissiveIntensity={on ? 1.5 : 0} /></mesh>
