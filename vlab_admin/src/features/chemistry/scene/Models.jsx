import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Tag } from './Tag'
import * as THREE from 'three'
import { atomicStructure } from '@chemistry/engine/PeriodicTableEngine.js'
import { ATOM_STYLE } from '@chemistry/engine/MolecularVisualizationEngine.js'
import { Stage } from './Stage'

const ball = new THREE.SphereGeometry(1, 28, 20)
const small = new THREE.SphereGeometry(1, 10, 8)

/** Nucleus with one ball per proton and neutron, packed on a spiral. */
function Nucleus({ protons, neutrons }) {
  const points = useMemo(() => {
    const n = protons + neutrons, r = 0.075, out = [[], []]
    let p = 0
    for (let i = 0; i < n; i++) {
      const proton = Math.floor(((i + 1) * protons) / n) > p && ++p
      const y = 1 - (2 * (i + 0.5)) / n, a = i * 2.39996, ring = Math.sqrt(1 - y * y), R = r * Math.cbrt(n) * 1.15 * Math.cbrt(((i * 7919) % n + 0.6) / n)
      out[proton ? 0 : 1].push(new THREE.Matrix4().compose(new THREE.Vector3(R * ring * Math.cos(a), R * y, R * ring * Math.sin(a)), new THREE.Quaternion(), new THREE.Vector3(r, r, r)))
    }
    return out
  }, [protons, neutrons])
  return points.map((list, k) => list.length > 0 && (
    <instancedMesh key={`${k}-${list.length}`} args={[small, undefined, list.length]} onUpdate={(m) => { list.forEach((x, i) => m.setMatrixAt(i, x)); m.instanceMatrix.needsUpdate = true }} frustumCulled={false}>
      <meshStandardMaterial color={k ? '#8b98a5' : '#c9402f'} roughness={0.5} />
    </instancedMesh>
  ))
}

function Shell({ radius, count, index }) {
  const ref = useRef()
  useFrame((_, dt) => { if (ref.current && !matchMedia('(prefers-reduced-motion: reduce)').matches) ref.current.rotation.z += dt * (0.7 / (index + 1)) })
  return (
    <group rotation={[-1.05, 0.07 * index, 0]}>
      <mesh><torusGeometry args={[radius, 0.007, 6, 90]} /><meshBasicMaterial color='#9db4cc' /></mesh>
      <group ref={ref}>{Array.from({ length: count }, (_, i) => { const a = (i / count) * Math.PI * 2; return <mesh key={i} geometry={small} scale={0.05} position={[radius * Math.cos(a), radius * Math.sin(a), 0]}><meshStandardMaterial color='#1b5fbe' emissive='#1b5fbe' emissiveIntensity={0.35} /></mesh> })}</group>
    </group>
  )
}

export function AtomModel({ symbol }) {
  const s = useMemo(() => atomicStructure(symbol), [symbol])
  const inner = 0.08 * Math.cbrt(s.massNumber) + 0.35
  const gap = Math.min(0.5, 2.6 / s.shells.length)
  return (
    <Stage key={symbol} camera={[0, 1, 7.4]} target={[0, 0, 0]} min={2} max={11} pan={false} label={`Shell model of ${symbol}: ${s.protons} protons, ${s.neutrons} neutrons, electrons per shell ${s.shells.join(', ')}`}>
      <Nucleus protons={s.protons} neutrons={s.neutrons} />
      {s.shells.map((n, i) => <Shell key={i} index={i} count={n} radius={inner + i * gap} />)}
    </Stage>
  )
}

const up = new THREE.Vector3(0, 1, 0)
function Bond({ from, to, order, selected, onSelect }) {
  const { mid, quaternion, length, side } = useMemo(() => {
    const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to), d = b.clone().sub(a)
    const s = new THREE.Vector3().crossVectors(d, Math.abs(d.z) < Math.abs(d.y) + Math.abs(d.x) ? new THREE.Vector3(0, 0, 1) : up).normalize()
    return { mid: a.clone().add(b).multiplyScalar(0.5), length: d.length(), quaternion: new THREE.Quaternion().setFromUnitVectors(up, d.clone().normalize()), side: s }
  }, [from, to])
  const n = Math.max(1, order), r = order === 0 ? 0.025 : order > 1 ? 0.05 : 0.085
  return Array.from({ length: n }, (_, i) => {
    const p = mid.clone().addScaledVector(side, (i - (n - 1) / 2) * 0.18)
    return <mesh key={i} position={p} quaternion={quaternion} onClick={(e) => { e.stopPropagation(); onSelect() }}><cylinderGeometry args={[r, r, length, 14]} /><meshStandardMaterial color={selected ? '#1b5fbe' : order === 0 ? '#c2ccd6' : '#9aa6b2'} roughness={0.4} /></mesh>
  })
}

/** Ball-and-stick model. selected: { kind: 'atom' | 'bond', index } */
export function MoleculeModel({ model, selected, onSelect }) {
  const extent = Math.max(...model.atoms.map((a) => Math.hypot(a[1], a[2], a[3])))
  const centre = useMemo(() => [1, 2, 3].map((k) => -model.atoms.reduce((s, a) => s + a[k], 0) / model.atoms.length), [model])
  return (
    <Stage key={model.id} camera={[0, 0.6, extent * 2.6 + 3]} target={[0, 0, 0]} min={2} max={30} label={`Ball-and-stick model of ${model.name}`} onPointerMissed={() => onSelect(null)}>
      <group position={centre}>
        {model.atoms.map(([el, x, y, z], i) => {
          const s = ATOM_STYLE[el], on = selected?.kind === 'atom' && selected.index === i
          return (
            <group key={i} position={[x, y, z]}>
              <mesh geometry={ball} scale={0.16 + s.radius * 0.32} onClick={(e) => { e.stopPropagation(); onSelect({ kind: 'atom', index: i }) }}><meshPhysicalMaterial color={s.color} roughness={0.3} clearcoat={0.5} emissive='#1b5fbe' emissiveIntensity={on ? 0.45 : 0} /></mesh>
              {(model.atoms.length < 12 || on) && <Tag lines={[el]} className={`text-xs font-bold ${el === 'H' ? 'text-slate-800' : 'text-white'}`} />}
            </group>
          )
        })}
        {model.bonds.map(([a, b, order], i) => <Bond key={i} from={model.atoms[a].slice(1)} to={model.atoms[b].slice(1)} order={order} selected={selected?.kind === 'bond' && selected.index === i} onSelect={() => onSelect({ kind: 'bond', index: i })} />)}
      </group>
    </Stage>
  )
}
