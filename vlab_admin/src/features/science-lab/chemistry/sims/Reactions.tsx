/** Chemical reaction lab: atoms of the reactants are re-mapped onto the products (atom conservation), with a bench view. */
import { useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { Line } from '@react-three/drei'
import * as THREE from 'three'
import { SimLayout } from '../../engine/Shell'
import { formula, useOnReset, useParams, useSim, useTicker } from '../../engine/core'
import { Note, Readout, Select, Slider } from '../../engine/ui'
import { Graph } from '../../engine/Graph'
import { Beaker, Bench, Label } from '../../engine/three'
import { covalent, cpk, molarMass, parseFormula } from '../science/elements'
import { REACTIONS, TYPE_LABEL, atomBalance, isBalanced, reactionEnthalpy, solutionDeltaT, type Reaction, type ReactionType, type Term } from '../science/reactions'
import { allRealMolecules } from '../science/molecules'

type PAtom = { el: string; local: THREE.Vector3; mol: number }

/** Atoms of one formula unit with local coordinates (library geometry where available, else a compact cluster). */
function unitAtoms(f: string): { el: string; local: THREE.Vector3 }[] {
  const counts = parseFormula(f)
  const order: string[] = []
  // Central/heavier atoms first so the cluster has a sensible core.
  Object.entries(counts).sort((a, b) => (a[0] === 'H' ? 1 : b[0] === 'H' ? -1 : b[1] - a[1] || 0)).forEach(([el, n]) => { for (let i = 0; i < n; i++) order.push(el) })
  const libAtoms = allRealMolecules().find((m) => m.formula === f)?.structure().atoms
  if (libAtoms) return libAtoms.map((a) => ({ el: a.el, local: new THREE.Vector3(...a.pos) }))
  const out: { el: string; local: THREE.Vector3 }[] = []
  const ga = Math.PI * (3 - Math.sqrt(5))
  order.forEach((el, i) => {
    if (i === 0) { out.push({ el, local: new THREE.Vector3() }); return }
    const r = covalent(order[0]) + covalent(el) + (i > 6 ? 0.9 : 0)
    const y = 1 - (2 * (i - 1 + 0.5)) / Math.max(1, order.length - 1)
    const rad = Math.sqrt(Math.max(0, 1 - y * y))
    out.push({ el, local: new THREE.Vector3(Math.cos(ga * i) * rad * r, y * r, Math.sin(ga * i) * rad * r) })
  })
  return out
}

function layoutSide(terms: Term[], x0: number) {
  const atoms: PAtom[] = []
  const centres: THREE.Vector3[] = []
  let k = 0
  const total = terms.reduce((a, t) => a + t.n, 0)
  const cols = Math.ceil(Math.sqrt(total))
  terms.forEach((t) => {
    for (let i = 0; i < t.n; i++) {
      const c = new THREE.Vector3(x0 + (k % cols) * 2.4 - ((cols - 1) * 2.4) / 2, Math.floor(k / cols) * 2.4 - 1, 0)
      centres.push(c)
      unitAtoms(t.f).forEach((a) => atoms.push({ el: a.el, local: a.local, mol: k }))
      k++
    }
  })
  return { atoms, centres }
}

function Particles({ rx, progress }: { rx: Reaction; progress: React.MutableRefObject<number> }) {
  const { L, R, map } = useMemo(() => {
    const L = layoutSide(rx.reactants, -5), R = layoutSide(rx.products, 5)
    // Map the k-th atom of each element on the left to the k-th atom of that element on the right.
    const used = new Set<number>()
    const map = L.atoms.map((a) => { const j = R.atoms.findIndex((b, idx) => !used.has(idx) && b.el === a.el); used.add(j); return j })
    return { L, R, map }
  }, [rx])
  const meshes = useRef<THREE.Mesh[]>([])
  const [phase, setPhase] = useState(0)
  useFrame(() => {
    const p = Math.min(1, progress.current)
    const t = THREE.MathUtils.smoothstep(p, 0.3, 0.7)
    const squeeze = 1 - 0.6 * THREE.MathUtils.smoothstep(p, 0, 0.3) * (1 - THREE.MathUtils.smoothstep(p, 0.7, 1))
    L.atoms.forEach((a, i) => {
      const m = meshes.current[i]
      if (!m) return
      const b = R.atoms[map[i]]
      const from = L.centres[a.mol].clone().multiplyScalar(squeeze).add(new THREE.Vector3(3.5 * THREE.MathUtils.smoothstep(p, 0, 0.3), 0, 0)).add(a.local)
      const to = b ? R.centres[b.mol].clone().multiplyScalar(squeeze).add(new THREE.Vector3(-3.5 * (1 - THREE.MathUtils.smoothstep(p, 0.7, 1)), 0, 0)).add(b.local) : from
      m.position.copy(from.lerp(to, t)).setZ(Math.sin(t * Math.PI) * (i % 3 - 1) * 0.6)
    })
    const ph = p < 0.3 ? 0 : p < 0.7 ? 1 : 2
    if (ph !== phase) setPhase(ph)
  })
  const side = phase === 2 ? R : L
  const bonds: [number, number][] = []
  if (phase !== 1) side.atoms.forEach((a, i) => side.atoms.forEach((b, j) => { if (j > i && a.mol === b.mol && a.local.distanceTo(b.local) < (covalent(a.el) + covalent(b.el)) * 1.25) bonds.push([i, j]) }))
  // Bond endpoints in the frame of the left atom list.
  const idxOnLeft = phase === 2 ? R.atoms.map((_, j) => map.indexOf(j)) : L.atoms.map((_, i) => i)
  return <group>
    {L.atoms.map((a, i) => <mesh key={i} ref={(m) => { if (m) meshes.current[i] = m }} castShadow><sphereGeometry args={[0.32 * covalent(a.el) + 0.12, 20, 14]} /><meshStandardMaterial color={cpk(a.el)} roughness={0.35} /></mesh>)}
    <BondLines bonds={bonds.map(([i, j]) => [idxOnLeft[i], idxOnLeft[j]])} meshes={meshes} />
    <Label position={[-5, 3.2, 0]}>Reactants</Label>
    <Label position={[5, 3.2, 0]}>Products</Label>
    <Label position={[0, -3, 0]} always>{phase === 0 ? 'Reactant particles approach and collide' : phase === 1 ? 'Bonds break and atoms rearrange' : 'Product particles form — every atom is conserved'}</Label>
  </group>
}

function BondLines({ bonds, meshes }: { bonds: [number, number][]; meshes: React.MutableRefObject<THREE.Mesh[]> }) {
  const refs = useRef<(THREE.Object3D | null)[]>([])
  useFrame(() => {
    bonds.forEach(([i, j], k) => {
      const l = refs.current[k] as unknown as { geometry: { setPositions: (p: number[]) => void } } | null
      const a = meshes.current[i]?.position, b = meshes.current[j]?.position
      if (l && a && b) l.geometry.setPositions([a.x, a.y, a.z, b.x, b.y, b.z])
    })
  })
  return <>{bonds.map((_, k) => <Line key={k} ref={(r) => { refs.current[k] = r as unknown as THREE.Object3D }} points={[[0, 0, 0], [0, 0, 0]]} color='#64748b' lineWidth={4} />)}</>
}

function BenchView({ rx, progress, deltaT }: { rx: Reaction; progress: React.MutableRefObject<number>; deltaT: number | null }) {
  const bubbles = useRef<THREE.InstancedMesh>(null)
  const ppt = useRef<THREE.InstancedMesh>(null)
  const liquid = useRef<THREE.MeshStandardMaterial>(null)
  const light = useRef<THREE.PointLight>(null)
  const m4 = useMemo(() => new THREE.Matrix4(), [])
  const seeds = useMemo(() => Array.from({ length: 80 }, (_, i) => [((i * 37) % 100) / 100 - 0.5, ((i * 61) % 100) / 100, ((i * 17) % 100) / 100 - 0.5]), [])
  const start = new THREE.Color(rx.startColour ?? '#dbeafe'), end = new THREE.Color(rx.endColour ?? rx.startColour ?? '#dbeafe')
  useFrame((state) => {
    const p = Math.min(1, progress.current)
    const active = p > 0.15 && p < 1
    if (bubbles.current) {
      seeds.forEach((s, i) => {
        const y = rx.gas && active ? ((s[1] + state.clock.elapsedTime * 0.4) % 1) * 0.9 + 0.05 : -10
        m4.makeTranslation(s[0] * 0.7, y, s[2] * 0.7); bubbles.current!.setMatrixAt(i, m4)
      })
      bubbles.current.instanceMatrix.needsUpdate = true
    }
    if (ppt.current) {
      const n = rx.precipitate ? Math.floor(80 * THREE.MathUtils.smoothstep(p, 0.1, 0.8)) : 0
      seeds.forEach((s, i) => { const settle = Math.min(1, p * 1.5); m4.makeTranslation(s[0] * 0.75, i < n ? 0.04 + (1 - settle) * s[1] * 0.8 + (i / 80) * 0.08 : -10, s[2] * 0.75); ppt.current!.setMatrixAt(i, m4) })
      ppt.current.instanceMatrix.needsUpdate = true
    }
    if (liquid.current) liquid.current.color.copy(start.clone().lerp(end, THREE.MathUtils.smoothstep(p, 0.1, 0.9)))
    if (light.current) light.current.intensity = rx.light && active ? 40 * Math.sin(Math.min(1, (p - 0.15) * 3) * Math.PI) + 4 : 0
  })
  const T = 20 + (deltaT ?? 0) * Math.min(1, progress.current)
  return <group>
    <Bench width={4} depth={2} />
    {rx.vessel === 'jar' || rx.vessel === 'crucible' ? (
      <group>
        <mesh position={[0, rx.vessel === 'jar' ? 0.7 : 0.18, 0]}><cylinderGeometry args={rx.vessel === 'jar' ? [0.5, 0.5, 1.4, 32, 1, true] : [0.35, 0.22, 0.36, 32, 1, true]} /><meshPhysicalMaterial color={rx.vessel === 'jar' ? '#e0f2fe' : '#e7e5e4'} transparent opacity={rx.vessel === 'jar' ? 0.25 : 1} side={THREE.DoubleSide} /></mesh>
        {rx.reactants.concat(rx.products).filter((t) => t.state === 's' || t.state === 'l').map((t, i) => {
          const isProduct = rx.products.includes(t)
          const p = Math.min(1, progress.current)
          const scale = isProduct ? THREE.MathUtils.smoothstep(p, 0.3, 0.9) : 1 - THREE.MathUtils.smoothstep(p, 0.3, 0.9)
          return scale > 0.02 ? <mesh key={i} position={[(i - 0.5) * 0.18, 0.1 + 0.06 * scale, 0]} scale={scale}><sphereGeometry args={[0.12, 16, 12]} /><meshStandardMaterial color={t.colour ?? '#a1a1aa'} roughness={0.6} /></mesh> : null
        })}
      </group>
    ) : (
      <Beaker radius={rx.vessel === 'tube' ? 0.22 : 0.5} height={rx.vessel === 'tube' ? 1.3 : 1.0} liquid={0}>
        <mesh position={[0, 0.32, 0]}><cylinderGeometry args={[rx.vessel === 'tube' ? 0.2 : 0.47, rx.vessel === 'tube' ? 0.2 : 0.47, 0.6, 32]} /><meshStandardMaterial ref={liquid} transparent opacity={0.55} depthWrite={false} /></mesh>
      </Beaker>
    )}
    <instancedMesh ref={bubbles} args={[undefined, undefined, 80]}><sphereGeometry args={[0.025, 8, 6]} /><meshStandardMaterial color='#ffffff' transparent opacity={0.7} /></instancedMesh>
    <instancedMesh ref={ppt} args={[undefined, undefined, 80]}><sphereGeometry args={[0.03, 6, 5]} /><meshStandardMaterial color={rx.precipitate?.colour ?? '#fff'} /></instancedMesh>
    <pointLight ref={light} position={[0, 0.8, 0.3]} color={rx.id === 'na-cl2' ? '#fbbf24' : '#ffffff'} intensity={0} distance={6} />
    <group position={[0.75, 0, 0]}>
      <mesh position={[0, 0.7, 0]}><cylinderGeometry args={[0.025, 0.025, 1.3, 12]} /><meshPhysicalMaterial color='#e0f2fe' transparent opacity={0.4} /></mesh>
      <mesh position={[0, 0.2 + Math.max(0, Math.min(1.1, (T + 10) / 120)) / 2, 0]}><cylinderGeometry args={[0.012, 0.012, Math.max(0.01, Math.min(1.1, (T + 10) / 120)), 8]} /><meshStandardMaterial color='#dc2626' /></mesh>
      <Label position={[0.2, 1.4, 0]} measure>{deltaT != null ? `${T.toFixed(1)} °C` : 'thermometer'}</Label>
    </group>
  </group>
}

export default function Reactions() {
  const { p, set, spec } = useParams()
  const [type, setType] = useState<ReactionType | 'all'>('all')
  const [id, setId] = useState('zn-cuso4')
  const [view, setView] = useState<'particles' | 'bench'>('particles')
  const progress = useRef(0)
  const { clock } = useSim()
  useTicker(6)
  useOnReset(() => { progress.current = 0 })
  const list = REACTIONS.filter((r) => type === 'all' || r.types.includes(type))
  const rx = REACTIONS.find((r) => r.id === id) ?? list[0]
  const dH = reactionEnthalpy(rx)
  const dT = solutionDeltaT(rx, p.scale)
  const choose = (rid: string) => { setId(rid); progress.current = 0; clock.reset() }
  const Driver = useMemo(() => function D() { useFrame(() => { progress.current = Math.min(1, progress.current + clock.dt / 5) }); return null }, [clock])
  const balance = atomBalance(rx)
  const fmtTerm = (t: Term) => `${t.n > 1 ? t.n : ''}${formula(t.f)}(${t.state})`
  const energy: [number, number][] = dH == null ? [] : [[0, 0], [1, 0], [2, Math.max(0, dH) + Math.abs(dH) * 0.4 + 40], [3, dH], [4, dH]]

  return (
    <SimLayout
      camera={view === 'particles' ? { position: [0, 1, 15] } : { position: [1.5, 1.6, 3.2], target: [0, 0.5, 0] }}
      modes={[{ value: 'particles', label: 'Particle level' }, { value: 'bench', label: 'Bench view' }]}
      mode={view}
      onMode={(v) => setView(v as 'particles' | 'bench')}
      scene={<group><Driver />{view === 'particles' ? <Particles key={rx.id} rx={rx} progress={progress} /> : <BenchView key={rx.id} rx={rx} progress={progress} deltaT={dT} />}</group>}
      overlay={<div className='rounded-lg border border-slate-200 bg-white/95 px-3 py-2 font-mono text-sm shadow-sm'>{rx.reactants.map(fmtTerm).join(' + ')} → {rx.products.map(fmtTerm).join(' + ')}</div>}
      graph={dH != null ? <Graph title='Enthalpy profile (activation barrier schematic)' xLabel='Reaction progress' yLabel='H relative to reactants (kJ)' series={[{ label: 'Enthalpy', color: dH < 0 ? '#dc2626' : '#2563eb', points: energy }]} markers={[{ x: 4 * Math.min(1, progress.current), y: progress.current < 0.5 ? 0 : dH, label: 'now' }]} hlines={[{ y: 0, label: 'reactants' }, { y: dH, label: `ΔH = ${dH.toFixed(1)} kJ` }]} height={150} legend={false} /> : undefined}
      controls={<div className='space-y-3'>
        <Select label='Reaction type' value={type} onChange={(v) => { setType(v); const first = REACTIONS.find((r) => v === 'all' || r.types.includes(v as ReactionType)); if (first) choose(first.id) }} options={[{ value: 'all', label: 'All types' }, ...Object.entries(TYPE_LABEL).map(([k, v]) => ({ value: k as ReactionType, label: v }))]} />
        <Select label='Reaction' value={rx.id} onChange={choose} options={list.map((r) => ({ value: r.id, label: r.name }))} />
        <Slider spec={spec('scale')} value={p.scale} onChange={(v) => set('scale', v)} label='Amount of reaction (as written)' />
        <Note>Press Play to run the reaction.</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Types' value={rx.types.map((t) => TYPE_LABEL[t]).join(', ')} />
        <Readout label='Conditions' value={rx.conditions} />
        <Readout label='Balanced?' value={isBalanced(rx) ? 'Yes — atoms conserved' : 'No'} strong />
        <table className='w-full text-[11px]'><thead><tr className='text-slate-500'><th className='text-left'>Element</th><th>Reactants</th><th>Products</th></tr></thead><tbody>{balance.map((b) => <tr key={b.element}><td>{b.element}</td><td className='text-center font-mono'>{b.left}</td><td className='text-center font-mono'>{b.right}</td></tr>)}</tbody></table>
        <Readout label='ΔH° (per equation)' value={dH == null ? 'not tabulated' : dH} unit={dH == null ? '' : 'kJ'} strong />
        {dH != null && <Readout label={`Energy ${dH < 0 ? 'released' : 'absorbed'} at this scale`} value={Math.abs(dH * p.scale)} unit='kJ' />}
        {dT != null && <Readout label='Solution temperature change' value={dT} unit='K' strong />}
        {rx.reactants.map((t) => <Readout key={t.f} label={`Mass of ${formula(t.f)}`} value={molarMass(t.f) * t.n * p.scale} unit='g' />)}
        {rx.redox && <><Readout label='Oxidised' value={rx.redox.oxidised} /><Readout label='Reduced' value={rx.redox.reduced} /></>}
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'>{rx.observations.map((o) => <li key={o}>{o}</li>)}{dH != null && <li>{dH < 0 ? 'Exothermic: heat is given out to the surroundings.' : 'Endothermic: heat must be supplied.'}</li>}</ul>}
    />
  )
}
