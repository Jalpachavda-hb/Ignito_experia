/** Chemical bonding lab: electron transfer, sharing (polar / non-polar / multiple), metallic and hydrogen bonding. */
import { useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { Line } from '@react-three/drei'
import * as THREE from 'three'
import { SimLayout } from '../../engine/Shell'
import { useOnReset, useSim } from '../../engine/core'
import { Note, Readout, Select, Segmented } from '../../engine/ui'
import { Label } from '../../engine/three'
import { BY_SYMBOL, cpk } from '../science/elements'
import { valence } from '../science/vsepr'

type Mode = 'pair' | 'metallic' | 'hydrogen'
const METALS = new Set(['alkali-metal', 'alkaline-earth', 'transition-metal', 'post-transition', 'lanthanide', 'actinide'])
const PAIRS = ['Na-Cl', 'Mg-O', 'K-F', 'H-H', 'Cl-Cl', 'H-Cl', 'H-F', 'O-O', 'N-N', 'C-C', 'C-O', 'Na-Na']
/** Bond lengths (pm) and mean bond enthalpies (kJ/mol), standard data tables. */
const BOND_DATA: Record<string, { len: number; energy: number }> = {
  'H-H1': { len: 74, energy: 436 }, 'Cl-H1': { len: 127, energy: 431 }, 'Cl-Cl1': { len: 199, energy: 242 }, 'F-H1': { len: 92, energy: 567 },
  'C-C1': { len: 154, energy: 348 }, 'C-C2': { len: 134, energy: 614 }, 'C-C3': { len: 120, energy: 839 }, 'N-N1': { len: 145, energy: 163 }, 'N-N2': { len: 125, energy: 418 }, 'N-N3': { len: 110, energy: 945 },
  'O-O1': { len: 148, energy: 146 }, 'O-O2': { len: 121, energy: 498 }, 'C-O1': { len: 143, energy: 358 }, 'C-O2': { len: 120, energy: 799 }, 'C-O3': { len: 113, energy: 1072 },
}

export function classify(a: string, b: string) {
  const A = BY_SYMBOL[a], B = BY_SYMBOL[b]
  const chiA = A.electronegativity ?? 1, chiB = B.electronegativity ?? 1
  const d = Math.abs(chiA - chiB)
  const ionicPct = 100 * (1 - Math.exp(-(d * d) / 4))
  const metalA = METALS.has(A.category), metalB = METALS.has(B.category)
  const type = metalA && metalB ? 'Metallic' : d >= 1.7 ? 'Ionic' : d >= 0.4 ? 'Polar covalent' : 'Non-polar covalent'
  const vA = valence(a), vB = valence(b)
  const need = (v: number, el: string) => (el === 'H' ? 2 - v : 8 - v)
  const shared = type.includes('covalent') ? Math.max(1, Math.min(3, need(vA, a), need(vB, b))) : 0
  // Ionic: the less electronegative atom gives its valence electrons, as many as the other needs.
  const [donor, acceptor] = chiA <= chiB ? [a, b] : [b, a]
  const give = valence(donor), take = need(valence(acceptor), acceptor)
  const g = (x: number, y: number): number => (y ? g(y, x % y) : x)
  const l = give && take ? (give * take) / g(give, take) : 1
  return { d, ionicPct, type, shared, donor, acceptor, transfer: Math.min(give, take), formula: type === 'Ionic' ? `${donor}${l / give > 1 ? l / give : ''}${acceptor}${l / take > 1 ? l / take : ''}` : null, chiA, chiB }
}

function ValenceAtom({ el, x, count, radius }: { el: string; x: number; count: number; radius: number }) {
  return <group position={[x, 0, 0]}>
    <mesh castShadow><sphereGeometry args={[radius * 0.45, 28, 20]} /><meshStandardMaterial color={cpk(el)} roughness={0.4} /></mesh>
    <mesh rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[radius, 0.008, 6, 64]} /><meshBasicMaterial color='#94a3b8' /></mesh>
    <Label position={[0, radius * 0.45 + 0.25, 0]}>{el}</Label>
    {count > 8 && null}
  </group>
}

function PairScene({ a, b, info, progress }: { a: string; b: string; info: ReturnType<typeof classify>; progress: React.MutableRefObject<number> }) {
  const eRefs = useRef<THREE.Mesh[]>([])
  const cloud = useRef<THREE.Mesh>(null)
  const ga = useRef<THREE.Group>(null), gb = useRef<THREE.Group>(null)
  const [label, setLabel] = useState('')
  const vA = valence(a), vB = valence(b)
  const ionic = info.type === 'Ionic'
  const ra = 0.9, rb = 0.9
  const electrons = useMemo(() => [...Array.from({ length: vA }, (_, i) => ({ owner: 0, i, n: vA })), ...Array.from({ length: vB }, (_, i) => ({ owner: 1, i, n: vB }))], [vA, vB])
  useFrame(() => {
    const p = Math.min(1, progress.current)
    const sep = ionic ? 2.6 - 0.3 * p : 2.6 - 1.1 * Math.min(1, p * 1.4)
    const xa = -sep / 2, xb = sep / 2
    if (ga.current) ga.current.position.x = xa
    if (gb.current) gb.current.position.x = xb
    // Which electrons move: ionic → the donor's first `transfer` electrons go to the acceptor;
    // covalent → `shared` electrons from each atom move into the bonding region.
    const donorIdx = a === info.donor ? 0 : 1
    let shift = 0.5
    if (info.type === 'Polar covalent') shift = 0.5 + Math.min(0.3, info.d * 0.18) * (info.chiB > info.chiA ? 1 : -1)
    electrons.forEach((e, k) => {
      const m = eRefs.current[k]
      if (!m) return
      const cx = e.owner === 0 ? xa : xb
      const ang = (2 * Math.PI * e.i) / e.n
      let pos = new THREE.Vector3(cx + Math.cos(ang) * (e.owner ? rb : ra), Math.sin(ang) * (e.owner ? rb : ra), 0)
      if (ionic && e.owner === donorIdx && e.i < info.transfer) {
        const tx = donorIdx === 0 ? xb : xa
        const slot = (2 * Math.PI * ((e.owner ? vA : vB) + e.i)) / 8
        const target = new THREE.Vector3(tx + Math.cos(slot) * 0.95, Math.sin(slot) * 0.95, 0)
        pos = pos.lerp(target, THREE.MathUtils.smoothstep(p, 0.15, 0.75))
      } else if (!ionic && info.shared > 0 && e.i < info.shared) {
        const mid = xa + (xb - xa) * shift
        const target = new THREE.Vector3(mid + (e.owner ? 0.07 : -0.07), (e.i - (info.shared - 1) / 2) * 0.22, 0)
        pos = pos.lerp(target, THREE.MathUtils.smoothstep(p, 0.2, 0.8))
      }
      m.position.copy(pos)
    })
    if (cloud.current) {
      cloud.current.visible = !ionic && p > 0.5
      cloud.current.position.set(xa + (xb - xa) * shift, 0, 0)
      cloud.current.scale.set(0.55 + 0.2 * info.shared, 0.45, 0.45)
    }
    const l = p < 0.1 ? 'Separate atoms' : p < 0.8 ? (ionic ? 'Electron transfer' : 'Electrons being shared') : ionic ? 'Ions held by electrostatic attraction' : 'Covalent bond formed'
    if (l !== label) setLabel(l)
  })
  const p = progress.current
  return <group>
    <group ref={ga} position={[-1.3, 0, 0]}><ValenceAtom el={a} x={0} count={vA} radius={ra} /></group>
    <group ref={gb} position={[1.3, 0, 0]}><ValenceAtom el={b} x={0} count={vB} radius={rb} /></group>
    {electrons.map((_, k) => <mesh key={k} ref={(m) => { if (m) eRefs.current[k] = m }}><sphereGeometry args={[0.07, 12, 8]} /><meshStandardMaterial color='#2563eb' emissive='#1d4ed8' emissiveIntensity={0.4} /></mesh>)}
    <mesh ref={cloud}><sphereGeometry args={[1, 24, 16]} /><meshStandardMaterial color='#a5b4fc' transparent opacity={0.25} depthWrite={false} /></mesh>
    <Label position={[0, -1.7, 0]} always>{label}</Label>
    {ionic && p > 0.8 && <>
      <Label position={[-1.3, 1.5, 0]} color='#2563eb'>{info.donor === a ? `${a}${info.transfer > 1 ? info.transfer : ''}+` : `${a}${info.transfer > 1 ? info.transfer : ''}−`}</Label>
      <Label position={[1.3, 1.5, 0]} color='#dc2626'>{info.donor === b ? `${b}${info.transfer > 1 ? info.transfer : ''}+` : `${b}${info.transfer > 1 ? info.transfer : ''}−`}</Label>
    </>}
    {!ionic && info.type === 'Polar covalent' && p > 0.8 && <>
      <Label position={[-1.2, 1.4, 0]}>δ{info.chiA < info.chiB ? '+' : '−'}</Label>
      <Label position={[1.2, 1.4, 0]}>δ{info.chiB < info.chiA ? '+' : '−'}</Label>
    </>}
  </group>
}

function Metallic({ metal, field }: { metal: string; field: boolean }) {
  const { clock } = useSim()
  const N = 60
  const inst = useRef<THREE.InstancedMesh>(null)
  const state = useMemo(() => Array.from({ length: N }, () => ({ p: new THREE.Vector3((Math.random() - 0.5) * 4, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2), v: new THREE.Vector3().randomDirection().multiplyScalar(1.2) })), [])
  const m = useMemo(() => new THREE.Matrix4(), [])
  useFrame(() => {
    const dt = clock.dt
    state.forEach((e, i) => {
      if (dt > 0) {
        if (Math.random() < dt * 2) e.v.randomDirection().multiplyScalar(1.2) // scattering off ions
        if (field) e.v.x -= 2.5 * dt // electrons drift towards + terminal (left)
        e.p.addScaledVector(e.v, dt)
        ;(['x', 'y', 'z'] as const).forEach((k, j) => { const lim = [2.2, 1.1, 1.1][j]; if (e.p[k] > lim) e.p[k] -= 2 * lim; if (e.p[k] < -lim) e.p[k] += 2 * lim })
      }
      m.setPosition(e.p); inst.current?.setMatrixAt(i, m)
    })
    if (inst.current) inst.current.instanceMatrix.needsUpdate = true
  })
  const ions = []
  for (let x = -2; x <= 2; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) ions.push([x, y, z])
  return <group>
    {ions.map((p, i) => <mesh key={i} position={p as [number, number, number]} castShadow><sphereGeometry args={[0.26, 20, 14]} /><meshStandardMaterial color={cpk(metal)} metalness={0.6} roughness={0.3} /></mesh>)}
    <instancedMesh ref={inst} args={[undefined, undefined, N]}><sphereGeometry args={[0.06, 8, 6]} /><meshStandardMaterial color='#2563eb' emissive='#1d4ed8' emissiveIntensity={0.6} /></instancedMesh>
    <Label position={[0, 1.7, 0]}>{metal}ⁿ⁺ cations in a sea of delocalised electrons{field ? ' — voltage applied: net drift' : ''}</Label>
  </group>
}

/** Water molecules on an ice-like lattice: dashed lines mark O–H···O hydrogen bonds within 2.2 Å (scaled). */
function HydrogenBonds({ temperature }: { temperature: number }) {
  const { clock } = useSim()
  const mols = useMemo(() => {
    const out: { o: THREE.Vector3; h: THREE.Vector3[] }[] = []
    const sites = [[0, 0, 0], [2.76, 0, 0], [-1.38, 0, 2.39], [-1.38, 0, -2.39], [0.92, 2.6, 0.0], [-0.92, -2.6, 0]]
    sites.forEach((s, i) => {
      const o = new THREE.Vector3(...s)
      const toward = sites.filter((_, j) => j !== i).map((t) => new THREE.Vector3(...t)).sort((a, b) => a.distanceTo(o) - b.distanceTo(o)).slice(0, 2)
      out.push({ o, h: toward.map((t) => o.clone().add(t.clone().sub(o).normalize().multiplyScalar(0.96))) })
    })
    return out
  }, [])
  const group = useRef<THREE.Group>(null)
  useFrame(() => {
    if (clock.dt > 0) { group.current?.children.forEach((c, i) => { c.position.set(Math.sin(clock.time * 7 + i) * temperature * 0.0012, Math.cos(clock.time * 5 + i * 2) * temperature * 0.0012, 0) })}
  })
  const jitter = temperature * 0.0012
  const hb: [THREE.Vector3, THREE.Vector3][] = []
  mols.forEach((m, i) => m.h.forEach((h) => mols.forEach((n, j) => { if (i !== j && h.distanceTo(n.o) < 2.2 + jitter * 2 && temperature < 373) hb.push([h, n.o]) })))
  return <group ref={group}>
    {mols.map((m, i) => <group key={i}>
      <mesh position={m.o}><sphereGeometry args={[0.36, 20, 14]} /><meshStandardMaterial color='#ff0d0d' /></mesh>
      {m.h.map((h, k) => <group key={k}><mesh position={h}><sphereGeometry args={[0.2, 16, 12]} /><meshStandardMaterial color='#ffffff' /></mesh><Line points={[m.o, h]} color='#64748b' lineWidth={4} /></group>)}
      <Label position={[m.o.x, m.o.y + 0.55, m.o.z]} small color='#dc2626'>δ−</Label>
    </group>)}
    {hb.map(([h, o], i) => <Line key={i} points={[h, o]} color='#0d9488' lineWidth={2} dashed dashSize={0.12} gapSize={0.08} />)}
    <Label position={[0, 3.6, 0]}>{hb.length} hydrogen bonds (dashed) — O–H 96 pm covalent, H···O ≈ 180 pm hydrogen bond</Label>
  </group>
}

function Driver({ progress }: { progress: React.MutableRefObject<number> }) {
  const { clock } = useSim()
  useFrame(() => { progress.current = Math.min(1.2, progress.current + clock.dt / 3) })
  return null
}

export default function Bonding() {
  const [mode, setMode] = useState<Mode>('pair')
  const [pair, setPair] = useState('Na-Cl')
  const [metal, setMetal] = useState('Cu')
  const [field, setField] = useState(false)
  const [temp, setTemp] = useState(273)
  const [a, b] = pair.split('-')
  const info = classify(a, b)
  const progress = useRef(0)
  const { clock } = useSim()
  useOnReset(() => { progress.current = 0 })
  const bond = BOND_DATA[`${[a, b].sort().join('-')}${info.shared}`]
  const elements = ['H', 'Li', 'C', 'N', 'O', 'F', 'Na', 'Mg', 'Al', 'Cl', 'K', 'Ca', 'Br', 'I', 'Cu', 'Fe']

  return (
    <SimLayout
      camera={{ position: [0, 1.5, 7] }}
      modes={[{ value: 'pair', label: 'Two atoms' }, { value: 'metallic', label: 'Metallic' }, { value: 'hydrogen', label: 'Hydrogen bonding' }]}
      mode={mode}
      onMode={(m) => { setMode(m as Mode); progress.current = 0; clock.reset() }}
      scene={<group><Driver progress={progress} />{mode === 'pair' ? <PairScene key={pair} a={a} b={b} info={info} progress={progress} /> : mode === 'metallic' ? <Metallic metal={metal} field={field} /> : <HydrogenBonds temperature={temp} />}</group>}
      controls={<div className='space-y-3'>
        {mode === 'pair' && <>
          <Select label='Example pair' value={PAIRS.includes(pair) ? pair : ''} onChange={(v) => { setPair(v); progress.current = 0; clock.reset() }} options={[{ value: '', label: 'Custom…' }, ...PAIRS.map((p) => ({ value: p, label: p.replace('-', ' + ') }))]} />
          <div className='grid grid-cols-2 gap-2'>
            <Select label='Atom A' value={a} onChange={(v) => { setPair(`${v}-${b}`); progress.current = 0; clock.reset() }} options={elements.map((e) => ({ value: e, label: e }))} />
            <Select label='Atom B' value={b} onChange={(v) => { setPair(`${a}-${v}`); progress.current = 0; clock.reset() }} options={elements.map((e) => ({ value: e, label: e }))} />
          </div>
          <Note>Press Play to bring the atoms together.</Note>
        </>}
        {mode === 'metallic' && <>
          <Select label='Metal' value={metal} onChange={setMetal} options={['Na', 'Mg', 'Al', 'Fe', 'Cu', 'Ag'].map((m) => ({ value: m, label: BY_SYMBOL[m].name }))} />
          <Segmented label='Applied voltage' value={field ? 'on' : 'off'} onChange={(v) => setField(v === 'on')} options={[{ value: 'off', label: 'Off' }, { value: 'on', label: 'On' }]} />
        </>}
        {mode === 'hydrogen' && <label className='block space-y-1 text-xs'><span className='font-medium'>Temperature: {temp} K</span><input type='range' min={200} max={400} value={temp} onChange={(e) => setTemp(Number(e.target.value))} className='w-full accent-teal-600' /></label>}
      </div>}
      readouts={mode === 'pair' ? <div className='space-y-1.5'>
        <Readout label={`χ(${a})`} value={info.chiA} />
        <Readout label={`χ(${b})`} value={info.chiB} />
        <Readout label='ΔEN' value={info.d} strong />
        <Readout label='Predicted bond type' value={info.type} strong />
        <Readout label='Ionic character (Pauling)' value={info.ionicPct} unit='%' />
        {info.type === 'Ionic' && <Readout label='Electrons transferred per donor' value={info.transfer} digits={1} />}
        {info.type === 'Ionic' && info.formula && <Readout label='Empirical formula' value={info.formula} />}
        {info.shared > 0 && <Readout label='Shared electron pairs (bond order)' value={info.shared} digits={1} />}
        {bond && <Readout label='Bond length' value={bond.len} unit='pm' />}
        {bond && <Readout label='Bond enthalpy' value={bond.energy} unit='kJ/mol' />}
      </div> : mode === 'metallic' ? <div className='space-y-1.5'><Readout label='Bond type' value='Metallic' strong /><Readout label='Valence electrons delocalised per atom' value={valence(metal)} digits={1} /></div> : <div className='space-y-1.5'><Readout label='Covalent O–H bond' value={463} unit='kJ/mol' /><Readout label='Hydrogen bond (water)' value='≈ 20' unit='kJ/mol' /><Readout label='State at this temperature' value={temp < 273 ? 'Ice' : temp < 373 ? 'Liquid water' : 'Steam'} /></div>}
      observations={mode === 'pair' ? <Note>{info.type === 'Ionic' ? `${info.donor} has the lower electronegativity and loses electrons; ${info.acceptor} gains them. The oppositely charged ions attract.` : info.type === 'Metallic' ? 'Both atoms are metals: in bulk they bond through delocalised electrons (switch to the Metallic view).' : info.type === 'Polar covalent' ? 'The shared pair sits closer to the more electronegative atom, producing partial charges.' : 'The electrons are shared equally.'}</Note> : mode === 'hydrogen' ? <Note>{temp >= 373 ? 'Above the boiling point hydrogen bonds no longer hold the molecules together.' : 'Each water molecule can donate two and accept two hydrogen bonds.'}</Note> : <Note>Delocalised electrons carry current and heat, which is why metals are good conductors; the layers of ions can slide, so metals are malleable.</Note>}
    />
  )
}
