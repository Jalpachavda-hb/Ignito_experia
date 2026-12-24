import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { radiusAtHeight } from '@chemistry/data/equipment.js'
import { CM, puffTexture } from './geometry'

const sphere = new THREE.SphereGeometry(1, 8, 6)
const flake = new THREE.TetrahedronGeometry(1.2)
const crystal = new THREE.BoxGeometry(1.4, 0.5, 1)
const o = new THREE.Object3D()
const rand = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x) }

/**
 * Particles inside a liquid column. mode "rise" = gas/boiling bubbles, "convect" = thermal currents, "float" = suspended solid.
 * The number and speed come from the calculated gas rate, temperature, stirring, or suspended amount.
 */
export function ColumnParticles({ type, count, from, to, color, mode = 'float', size = 0.012, texture, stir = 0, opacity = 1, speedScale = 1 }) {
  const ref = useRef()
  const clock = useRef(0)
  const max = mode === 'rise' ? 120 : mode === 'convect' ? 48 : 170
  const geometry = texture === 'crystalline' ? crystal : mode === 'float' ? flake : sphere
  useFrame((_, dt) => {
    const m = ref.current
    if (!m) return
    const n = Math.min(max, Math.round(count))
    m.count = n
    if (!n) return
    clock.current += Math.min(dt, 0.05) * speedScale
    const t = clock.current, depth = Math.max(0.02, to - from)
    for (let i = 0; i < n; i++) {
      const speed = 0.35 + 0.5 * rand(i, 3)
      if (mode === 'convect') {
        // Rising hot fluid in the center, descending slightly cooler fluid along the glass wall
        const cycle = (rand(i, 1) + t * 0.45 * speed) % 1
        const rising = cycle < 0.5
        const u = rising ? cycle * 2 : (1 - cycle) * 2
        const h = from + u * depth
        const R = Math.max(0.03, radiusAtHeight(type, h) - 0.14)
        const r = rising ? Math.sqrt(rand(i, 4)) * R * 0.45 : R * (0.7 + 0.25 * rand(i, 4))
        const a = rand(i, 2) * 6.283 + t * (0.4 + stir * 2.5)
        o.position.set(r * Math.cos(a) * CM, h * CM, r * Math.sin(a) * CM)
        o.rotation.set(0, a, 0)
        o.scale.setScalar(size * (0.5 + 0.5 * Math.sin(cycle * Math.PI)))
      } else {
        const k = mode === 'rise' ? (rand(i, 1) + t * speed * (4 / Math.max(depth, 1.5))) % 1 : 0.5 + 0.5 * Math.sin(rand(i, 1) * 6.283 + t * (0.15 + 0.9 * stir) * speed)
        const h = from + k * depth
        const R = Math.max(0.02, radiusAtHeight(type, h) - 0.12)
        const a = rand(i, 2) * 6.283 + t * (stir * 5 + (mode === 'float' ? 0.12 : 0)) + Math.sin(t * 3 + i) * 0.08
        const r = Math.sqrt(rand(i, 4)) * R
        const s = size * (0.6 + 0.8 * rand(i, 5)) * (mode === 'rise' ? 0.55 + 0.75 * k : 1)
        o.position.set(r * Math.cos(a) * CM, h * CM, r * Math.sin(a) * CM)
        o.rotation.set(mode === 'rise' ? 0 : t * speed + i, i, t * 0.4)
        o.scale.setScalar(s)
      }
      o.updateMatrix(); m.setMatrixAt(i, o.matrix)
    }
    m.instanceMatrix.needsUpdate = true
  })
  return (
    <instancedMesh key={`${mode}${texture}`} ref={ref} args={[geometry, undefined, max]} frustumCulled={false} raycast={() => null} renderOrder={3}>
      {mode === 'rise'
        ? <meshStandardMaterial color='#ffffff' transparent opacity={0.8} roughness={0.08} depthWrite={false} />
        : mode === 'convect'
          ? <meshBasicMaterial color='#e0f2fe' transparent opacity={0.35} depthWrite={false} />
          : <meshStandardMaterial color={color} emissive={color} emissiveIntensity={texture === 'metal' ? 0 : 0.35} roughness={texture === 'metal' || texture === 'crystalline' ? 0.25 : 0.8} metalness={texture === 'metal' ? 0.7 : 0} transparent={opacity < 1} opacity={opacity} />}
    </instancedMesh>
  )
}

/** Soft vapour / steam plumes rising above a heated or boiling vessel. amount 0..1 */
export function Vapour({ y, amount, radius = 0.12, color = '#ffffff', rise = 1.15 }) {
  const group = useRef()
  const items = useMemo(() => Array.from({ length: 16 }, (_, i) => i), [])
  useFrame(({ clock }) => {
    group.current?.children.forEach((s, i) => {
      const k = (rand(i, 6) + clock.elapsedTime * (0.28 + amount * 0.3)) % 1
      s.position.set(
        (rand(i, 7) - 0.5) * radius * (1 + k * 0.8) + Math.sin(clock.elapsedTime * 1.4 + i) * 0.08 * k,
        y + k * rise,
        (rand(i, 8) - 0.5) * radius * (1 + k * 0.8)
      )
      s.scale.setScalar(0.14 + 0.52 * k)
      s.material.opacity = amount * 0.48 * Math.sin(k * Math.PI)
    })
  })
  if (amount < 0.025) return null
  return <group ref={group}>{items.map((i) => <sprite key={i} raycast={() => null}><spriteMaterial map={puffTexture()} color={color} transparent opacity={0} depthWrite={false} /></sprite>)}</group>
}

/** Rising translucent heat shimmer waves between a heater/burner and the glassware above it. */
export function HeatWaves({ position = [0, 0, 0], intensity = 1, radius = 0.35, height = 0.85, color = '#ffb07c' }) {
  const group = useRef()
  const rings = useMemo(() => Array.from({ length: 5 }, (_, i) => i), [])
  useFrame(({ clock }) => {
    if (!group.current) return
    const t = clock.elapsedTime
    group.current.children.forEach((m, i) => {
      const k = (i / rings.length + t * (0.85 + intensity * 0.6)) % 1
      m.position.y = k * height
      m.position.x = Math.sin(t * 7 + i * 2.1) * 0.025 * k
      m.position.z = Math.cos(t * 6 + i * 1.7) * 0.025 * k
      const sc = 0.75 + k * 0.7
      m.scale.set(sc, sc, 1)
      m.material.opacity = Math.min(0.45, intensity * 0.28 * Math.sin(k * Math.PI))
    })
  })
  if (intensity < 0.05) return null
  return (
    <group ref={group} position={position}>
      {rings.map((i) => (
        <mesh key={i} rotation-x={-Math.PI / 2} raycast={none} renderOrder={4}>
          <ringGeometry args={[radius * 0.58, radius * 0.82, 28]} />
          <meshBasicMaterial color={color} transparent opacity={0} depthWrite={false} side={THREE.DoubleSide} />
        </mesh>
      ))}
    </group>
  )
}

const none = () => null

const FLAME_VERTEX = `
  varying vec2 vUv;
  uniform float t;
  uniform float turb;
  void main() {
    vUv = uv;
    vec3 p = position;
    float k = uv.y;
    p.x += (sin(t * 14.0 + k * 10.0) * 0.032 + sin(t * 23.0 + k * 16.0) * 0.014) * k * turb;
    p.z += (cos(t * 12.0 + k * 9.0) * 0.028 + cos(t * 19.0 + k * 14.0) * 0.012) * k * turb;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`

const FLAME_FRAGMENT = `
  varying vec2 vUv;
  uniform vec3 inner;
  uniform vec3 outer;
  uniform vec3 tip;
  uniform float t;
  uniform float power;
  void main() {
    float k = vUv.y;
    float flick = 0.86 + 0.14 * sin(t * 18.0 + k * 11.0);
    vec3 c = mix(inner, outer, smoothstep(0.06, 0.52, k));
    c = mix(c, tip, smoothstep(0.58, 0.96, k));
    float a = (1.0 - smoothstep(0.62, 1.0, k)) * (0.38 + 0.58 * (1.0 - k * 0.7)) * flick * power;
    gl_FragColor = vec4(c, a);
  }
`

const cone = new THREE.LatheGeometry(
  new THREE.SplineCurve([
    [0.088, 0],
    [0.128, 0.14],
    [0.122, 0.36],
    [0.072, 0.68],
    [0.028, 0.9],
    [0.001, 1.0],
  ].map(([x, y]) => new THREE.Vector2(x, y))).getPoints(32),
  32
)

/**
 * Realistic dual-cone animated Bunsen flame.
 * mode: 'non-luminous' (air-open roaring blue oxidizing flame) or 'luminous' (air-closed yellow safety flame).
 */
export function Flame({ position, height = 0.85, width = 1, color, inner, power = 1, mode = 'non-luminous' }) {
  const isLuminous = mode === 'luminous'
  const outerHex = color || (isLuminous ? '#ff8f1f' : '#2563eb')
  const innerHex = inner || (isLuminous ? '#fff3a8' : '#7dd3fc')
  const tipHex = isLuminous ? '#f97316' : '#60a5fa'

  const outerUniforms = useMemo(() => ({
    t: { value: 0 },
    turb: { value: 1 },
    power: { value: 1 },
    inner: { value: new THREE.Color(innerHex) },
    outer: { value: new THREE.Color(outerHex) },
    tip: { value: new THREE.Color(tipHex) },
  }), [])

  const innerUniforms = useMemo(() => ({
    t: { value: 0 },
    turb: { value: 0.45 },
    power: { value: 1.1 },
    inner: { value: new THREE.Color('#ffffff') },
    outer: { value: new THREE.Color(isLuminous ? '#fde047' : '#38bdf8') },
    tip: { value: new THREE.Color(isLuminous ? '#fb923c' : '#0ea5e9') },
  }), [])

  useFrame((_, dt) => {
    const step = Math.min(dt, 0.05)
    outerUniforms.t.value += step
    outerUniforms.power.value = power
    outerUniforms.turb.value = isLuminous ? 1.45 : 0.9
    outerUniforms.inner.value.set(innerHex)
    outerUniforms.outer.value.set(outerHex)
    outerUniforms.tip.value.set(tipHex)

    innerUniforms.t.value += step * 1.15
    innerUniforms.power.value = Math.min(1.2, power * 1.08)
    innerUniforms.outer.value.set(isLuminous ? '#fde047' : '#38bdf8')
    innerUniforms.tip.value.set(isLuminous ? '#fb923c' : '#0ea5e9')
  })

  return (
    <group position={position}>
      {/* Outer oxidizing/luminous envelope */}
      <mesh geometry={cone} scale={[width * (isLuminous ? 1.15 : 1.02), height * (isLuminous ? 1.1 : 1.0), width * (isLuminous ? 1.15 : 1.02)]} raycast={none} renderOrder={5}>
        <shaderMaterial uniforms={outerUniforms} vertexShader={FLAME_VERTEX} fragmentShader={FLAME_FRAGMENT} transparent depthWrite={false} side={THREE.DoubleSide} blending={THREE.AdditiveBlending} />
      </mesh>
      {/* Crisp inner roaring cone */}
      <mesh geometry={cone} scale={[width * 0.56, height * (isLuminous ? 0.45 : 0.62), width * 0.56]} raycast={none} renderOrder={6}>
        <shaderMaterial uniforms={innerUniforms} vertexShader={FLAME_VERTEX} fragmentShader={FLAME_FRAGMENT} transparent depthWrite={false} side={THREE.DoubleSide} blending={THREE.AdditiveBlending} />
      </mesh>
      <pointLight color={outerHex} intensity={1.4 * power * Math.max(0.5, height)} distance={4.2} decay={2} />
    </group>
  )
}
