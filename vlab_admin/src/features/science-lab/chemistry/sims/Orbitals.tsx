/** Electron orbital visualiser: |ψ|² point clouds for s, p, d, f orbitals with phase, nodes and cross-sections. */
import { useEffect, useMemo, useState } from 'react'
import * as THREE from 'three'
import { Line } from '@react-three/drei'
import { SimLayout } from '../../engine/Shell'
import { useOnReset, useParams } from '../../engine/core'
import { Readout, Segmented, Select, Slider, Toggle, Note } from '../../engine/ui'
import { Label } from '../../engine/three'
import { angularNodes, extent, mostProbableRadius, orbitalsFor, sampleOrbital } from '../science/orbitals'
import { hydrogenLevel } from '../science/atom'

function Axes({ size }: { size: number }) {
  return <group>
    {([[[size, 0, 0], '#ef4444', 'x'], [[0, size, 0], '#22c55e', 'z'], [[0, 0, size], '#3b82f6', 'y']] as const).map(([p, c, n]) => (
      <group key={n}><Line points={[[-p[0], -p[1], -p[2]], p as unknown as [number, number, number]]} color={c} lineWidth={1} transparent opacity={0.6} /><Label position={p as unknown as [number, number, number]} small color={c}>{n}</Label></group>
    ))}
  </group>
}

export default function Orbitals() {
  const { p, set, spec, restore } = useParams()
  const [n, setN] = useState(2)
  const [key, setKey] = useState('pz')
  const [colour, setColour] = useState<'phase' | 'density'>('phase')
  const [slice, setSlice] = useState(false)
  const [nodes, setNodes] = useState(true)
  useOnReset(() => { restore(); setN(2); setKey('pz'); setSlice(false) })
  const options = orbitalsFor(n)
  const current = options.find((o) => o.key === key) ?? options[0]
  const Z = p.Z
  const R = extent(n, Z)
  const s = 3.2 / R // scene units per a0

  const geom = useMemo(() => {
    // Swap y/z so the physics z axis points up on screen.
    const { positions, signs } = sampleOrbital(n, current.key, p.points, Z, 3, slice ? R * 0.06 : undefined)
    const pos = new Float32Array(positions.length), col = new Float32Array(positions.length)
    const plus = new THREE.Color('#0ea5e9'), minus = new THREE.Color('#f97316'), dens = new THREE.Color('#6366f1')
    for (let i = 0; i < signs.length; i++) {
      pos[i * 3] = positions[i * 3] * s; pos[i * 3 + 1] = positions[i * 3 + 2] * s; pos[i * 3 + 2] = positions[i * 3 + 1] * s
      const c = colour === 'density' ? dens : signs[i] > 0 ? plus : minus
      col.set([c.r, c.g, c.b], i * 3)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('color', new THREE.BufferAttribute(col, 3))
    return g
  }, [n, current.key, p.points, Z, colour, slice, R, s])
  useEffect(() => () => geom.dispose(), [geom])

  const l = current.l
  const radialNodes = n - l - 1
  const rMax = mostProbableRadius(n, l, Z)
  // Radial node radii (hydrogen-like), drawn as spheres in the cross-section.
  const nodeRadii = useMemo(() => {
    const out: number[] = []
    if (radialNodes === 0) return out
    let prev = 0
    const f = (r: number) => { const rho = (2 * Z * r) / n; let l0 = 1, l1 = 1 + (2 * l + 1) - rho; const k = n - l - 1; if (k === 0) return 1; for (let i = 1; i < k; i++) { const l2 = ((2 * i + 1 + 2 * l + 1 - rho) * l1 - (i + 2 * l + 1) * l0) / (i + 1); l0 = l1; l1 = l2 } return l1 }
    prev = f(1e-4)
    for (let i = 1; i < 4000; i++) { const r = (i / 4000) * R; const v = f(r); if (Math.sign(v) !== Math.sign(prev)) out.push(r); prev = v }
    return out
  }, [n, l, Z, R, radialNodes])

  return (
    <SimLayout
      animated={false}
      camera={{ position: [5.5, 3.5, 6.5] }}
      scene={<group>
        <points geometry={geom}><pointsMaterial size={0.035} vertexColors transparent opacity={0.65} depthWrite={false} /></points>
        <mesh><sphereGeometry args={[0.05, 12, 8]} /><meshStandardMaterial color='#e11d48' /></mesh>
        <Axes size={3.6} />
        {nodes && slice && nodeRadii.map((r, i) => <mesh key={i} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[r * s - 0.01, r * s + 0.01, 96]} /><meshBasicMaterial color='#0f172a' side={THREE.DoubleSide} /></mesh>)}
        {nodes && !slice && nodeRadii.map((r, i) => <mesh key={i}><sphereGeometry args={[r * s, 48, 32]} /><meshBasicMaterial color='#334155' wireframe transparent opacity={0.08} /></mesh>)}
      </group>}
      controls={<div className='space-y-3'>
        <Segmented label='Principal quantum number n' value={String(n)} onChange={(v) => { const nn = Number(v); setN(nn); if (!orbitalsFor(nn).some((o) => o.key === key)) setKey('s') }} options={[1, 2, 3, 4].map((x) => ({ value: String(x), label: String(x) }))} />
        <Select label='Orbital' value={current.key} onChange={setKey} options={options.map((o) => ({ value: o.key, label: o.label }))} />
        <Segmented label='Colour' value={colour} onChange={setColour} options={[{ value: 'phase', label: 'Phase (sign of ψ)' }, { value: 'density', label: 'Density only' }]} />
        <Toggle label='Cross-section (xy plane slab)' checked={slice} onChange={setSlice} />
        <Toggle label='Show radial nodes' checked={nodes} onChange={setNodes} />
        <Slider spec={spec('points')} value={p.points} onChange={(v) => set('points', v)} />
        <Slider spec={spec('Z')} value={p.Z} onChange={(v) => set('Z', v)} />
        <Note>Blue = ψ positive, orange = ψ negative. Each dot is a random position drawn from |ψ|².</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Orbital' value={current.label} strong />
        <Readout label='Quantum numbers' value={`n = ${n}, l = ${l} (${'spdf'[l]})`} />
        <Readout label='Radial nodes (n − l − 1)' value={radialNodes} digits={1} />
        <Readout label='Angular nodes (l)' value={angularNodes(current.key)} digits={1} />
        <Readout label='Most probable radius' value={rMax} unit='a₀' />
        <Readout label='Energy (hydrogen-like)' value={hydrogenLevel(n, Z)} unit='eV' digits={4} />
        <Readout label='Orbitals in this subshell' value={2 * l + 1} digits={1} />
        <Readout label='Electrons the subshell holds' value={2 * (2 * l + 1)} digits={2} />
      </div>}
    />
  )
}
