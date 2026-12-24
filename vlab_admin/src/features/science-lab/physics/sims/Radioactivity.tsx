/**
 * Radioactivity. Decay: each undecayed nucleus decays in a step with probability 1 − e^(−λΔt), a genuine Monte Carlo
 * draw, and the result is compared with N₀e^(−λt). Fission: a generation model where each neutron causes a fission
 * that releases a Poisson-distributed number of further neutrons with mean k. Fusion: a D–T collision fuses
 * with the Gamow tunnelling probability exp(−√(E_G/E)).
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { SimLayout } from '../../engine/Shell'
import { Graph } from '../../engine/Graph'
import { Btn, Note, Range, Readout, Select, Slider } from '../../engine/ui'
import { Series, useOnReset, useParams, useSim, useTicker } from '../../engine/core'
import { Label } from '../../engine/three'
import { FISSION_Q, FUSION_Q, ISOTOPES, MASS_U, U_MEV } from '../science/modern'

type Mode = 'decay' | 'fission' | 'fusion'
export default function Radioactivity() {
  const [mode, setMode] = useState<Mode>('decay')
  const { clock } = useSim()
  const mp = { modes: [{ value: 'decay', label: 'Decay and half-life' }, { value: 'fission', label: 'Fission chain' }, { value: 'fusion', label: 'Fusion' }], mode, onMode: (m: string) => { clock.reset(); setMode(m as Mode) } }
  if (mode === 'decay') return <Decay {...mp} />
  if (mode === 'fission') return <Fission {...mp} />
  return <Fusion {...mp} />
}
type MP = { modes: { value: string; label: string }[]; mode: Mode; onMode: (m: string) => void }

/** Points on a cubic lattice centred on the origin. */
function lattice(n: number, spacing: number): [number, number, number][] {
  const side = Math.ceil(Math.cbrt(n))
  return Array.from({ length: n }, (_, i) => { const x = i % side, y = Math.floor(i / side) % side, z = Math.floor(i / (side * side)); return [(x - (side - 1) / 2) * spacing, (y - (side - 1) / 2) * spacing, (z - (side - 1) / 2) * spacing] })
}
const PARENT = new THREE.Color('#16a34a'), DAUGHTER = new THREE.Color('#cbd5e1'), FLASH = new THREE.Color('#facc15')

function Decay(mp: MP) {
  const { p, set, spec } = useParams()
  const { clock } = useSim()
  useTicker(10)
  const [iso, setIso] = useState<string>('I131')
  const I = ISOTOPES.find((x) => x.id === iso)!
  const N0 = Math.round(p.n0)
  const SIM_HALF = 5 // seconds of simulation per half-life
  const lam = Math.LN2 / SIM_HALF
  const st = useRef({ alive: new Uint8Array(N0).fill(1), flash: new Float32Array(N0), N: N0, t: 0, half: null as number | null, recent: [] as number[], clicks: 0 })
  const ser = useRef(new Series(2000))
  const mesh = useRef<THREE.InstancedMesh>(null)
  const pos = useMemo(() => lattice(N0, 0.32), [N0])
  const reset = () => { st.current = { alive: new Uint8Array(N0).fill(1), flash: new Float32Array(N0), N: N0, t: 0, half: null, recent: [], clicks: 0 }; ser.current.clear(); ser.current.push(0, N0) }
  useEffect(reset, [N0]) // eslint-disable-line react-hooks/exhaustive-deps
  useOnReset(reset)
  const m4 = useMemo(() => new THREE.Matrix4(), [])
  const col = useMemo(() => new THREE.Color(), [])
  useFrame((_, rdt) => {
    const s = st.current
    const dt = clock.playing ? Math.min(rdt, 0.05) * clock.speed : 0
    if (dt > 0) {
      const pr = 1 - Math.exp(-lam * dt)
      for (let i = 0; i < N0; i++) if (s.alive[i] && Math.random() < pr) { s.alive[i] = 0; s.flash[i] = 1; s.N--; s.recent.push(s.t); s.clicks++ }
      s.t += dt
      if (s.half === null && s.N <= N0 / 2) s.half = s.t
      while (s.recent.length && s.recent[0] < s.t - 1) s.recent.shift()
      ser.current.push(s.t / SIM_HALF, s.N)
    }
    const m = mesh.current
    if (!m) return
    for (let i = 0; i < N0; i++) {
      s.flash[i] = Math.max(0, s.flash[i] - rdt * 2)
      m4.makeTranslation(...pos[i]); m.setMatrixAt(i, m4)
      col.copy(s.alive[i] ? PARENT : DAUGHTER); if (s.flash[i] > 0) col.lerp(FLASH, s.flash[i]); m.setColorAt(i, col)
    }
    m.instanceMatrix.needsUpdate = true
    if (m.instanceColor) m.instanceColor.needsUpdate = true
  })
  const s = st.current
  const theory: [number, number][] = Array.from({ length: 81 }, (_, i) => [i * 0.1, N0 * Math.pow(0.5, i * 0.1)])
  const tHalves = s.t / SIM_HALF
  const fmtT = (h: number) => { const v = h * I.halfLife; return v > 1e6 ? `${v.toExponential(2)} ${I.unit}` : `${v.toPrecision(3)} ${I.unit}` }
  return (
    <SimLayout
      {...mp}
      camera={{ position: [4, 3, 6], target: [0, 0, 0] }}
      scene={<group>
        <instancedMesh key={N0} ref={mesh} args={[undefined, undefined, N0]}><sphereGeometry args={[0.1, 10, 8]} /><meshStandardMaterial /></instancedMesh>
        <Label position={[0, Math.cbrt(N0) * 0.2 + 0.6, 0]} always>{s.N} {I.name} nuclei remaining</Label>
      </group>}
      graph={<Graph title='Remaining nuclei' xLabel={`time (half-lives; 1 = ${I.halfLife} ${I.unit})`} yLabel='N' series={[{ label: 'Monte Carlo sample', color: '#16a34a', points: ser.current.points.slice() }, { label: 'N₀e^(−λt)', color: '#94a3b8', points: theory, dashed: true }]} hlines={[{ y: N0 / 2, label: 'N₀/2' }, { y: N0 / 4, label: 'N₀/4' }]} xDomain={[0, Math.max(4, Math.ceil(tHalves))]} height={170} />}
      controls={<div className='space-y-3'>
        <Select label='Nuclide' value={iso} onChange={(v) => { setIso(v); clock.reset() }} options={ISOTOPES.map((x) => ({ value: x.id, label: `${x.name} (t½ = ${x.halfLife} ${x.unit})` }))} />
        <Slider spec={spec('n0')} value={p.n0} onChange={(v) => { set('n0', v); clock.reset() }} />
        <Note>Time is scaled so one half-life takes {SIM_HALF} s of simulation; the readouts convert to the real half-life of the chosen nuclide.</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Remaining N' value={s.N} strong />
        <Readout label='Theory N₀(½)^(t/t½)' value={N0 * Math.pow(0.5, tHalves)} />
        <Readout label='Elapsed (real time for this nuclide)' value={fmtT(tHalves)} />
        <Readout label='Measured half-life (N fell to N₀/2)' value={s.half !== null ? fmtT(s.half / SIM_HALF) : '— (still running)'} strong />
        <Readout label='Counter (decays in the last second)' value={s.recent.length} unit='counts' />
        <Readout label='Total decays counted' value={s.clicks} />
        <Readout label='Decay mode' value={`${I.mode} → ${I.daughter}`} />
        <Readout label='Decay constant λ = ln2/t½' value={(Math.LN2 / I.halfLife).toExponential(3)} unit={`/${I.unit}`} />
        <Readout label='Use' value={I.use} />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>Each decay is random, so repeated runs differ; the smaller the sample, the noisier the curve.</li><li>The fraction left after each half-life is close to ½, ¼, ⅛ …: an exponential decay.</li><li>Activity (counts per second) is proportional to the number of nuclei left.</li></ul>}
    />
  )
}

/** Poisson random variate (Knuth). */
function poisson(mean: number) { const L = Math.exp(-mean); let k = 0, q = 1; do { k++; q *= Math.random() } while (q > L); return k - 1 }

function Fission(mp: MP) {
  const { p, set, spec } = useParams()
  const { clock } = useSim()
  useTicker(10)
  const FUEL = 512
  const pos = useMemo(() => lattice(FUEL, 0.36), [])
  const st = useRef({ split: new Uint8Array(FUEL), flash: new Float32Array(FUEL), neutrons: 1, gen: 0, fissions: 0, timer: 0, history: [[0, 1]] as [number, number][], done: '' })
  const reset = () => { st.current = { split: new Uint8Array(FUEL), flash: new Float32Array(FUEL), neutrons: 1, gen: 0, fissions: 0, timer: 0, history: [[0, 1]], done: '' } }
  useOnReset(reset)
  const mesh = useRef<THREE.InstancedMesh>(null)
  const m4 = useMemo(() => new THREE.Matrix4(), [])
  const col = useMemo(() => new THREE.Color(), [])
  const U = new THREE.Color('#65a30d'), SPLIT = new THREE.Color('#334155')
  useFrame((_, rdt) => {
    const s = st.current
    if (clock.playing && !s.done) {
      s.timer += Math.min(rdt, 0.05) * clock.speed
      if (s.timer > 0.6) {
        s.timer = 0
        // Each neutron causes one fission; each fission releases a Poisson(k) number of neutrons that go on to the next generation.
        let next = 0
        const fiss = s.neutrons
        for (let j = 0; j < fiss; j++) {
          next += poisson(p.k)
          const free: number[] = []
          for (let i = 0; i < FUEL && free.length < 1; i++) { const r = Math.floor(Math.random() * FUEL); if (!s.split[r]) free.push(r) }
          if (free.length) { s.split[free[0]] = 1; s.flash[free[0]] = 1 }
        }
        s.fissions += fiss; s.gen++; s.neutrons = Math.min(next, 1e7)
        s.history.push([s.gen, s.neutrons])
        if (s.neutrons === 0) s.done = 'The chain died out.'
        else if (s.gen >= 40) s.done = 'Stopped after 40 generations.'
        else if (s.neutrons >= 1e6) s.done = 'Runaway chain (supercritical): stopped at 10⁶ neutrons.'
      }
    }
    const m = mesh.current
    if (!m) return
    for (let i = 0; i < FUEL; i++) {
      s.flash[i] = Math.max(0, s.flash[i] - rdt * 1.5)
      m4.makeTranslation(...pos[i]); m.setMatrixAt(i, m4)
      col.copy(s.split[i] ? SPLIT : U); if (s.flash[i] > 0) col.lerp(FLASH, s.flash[i]); m.setColorAt(i, col)
    }
    m.instanceMatrix.needsUpdate = true
    if (m.instanceColor) m.instanceColor.needsUpdate = true
  })
  const s = st.current
  const E_J = s.fissions * FISSION_Q * 1.602176634e-13
  return (
    <SimLayout
      {...mp}
      camera={{ position: [4, 3, 6], target: [0, 0, 0] }}
      scene={<group>
        <instancedMesh ref={mesh} args={[undefined, undefined, FUEL]}><sphereGeometry args={[0.12, 10, 8]} /><meshStandardMaterial /></instancedMesh>
        <Label position={[0, 2, 0]} always>Generation {s.gen}: {s.neutrons.toLocaleString()} neutrons</Label>
      </group>}
      graph={<Graph title='Neutrons per generation (log₁₀)' xLabel='generation' yLabel='log₁₀ N' series={[{ label: 'neutrons', color: '#dc2626', points: s.history.map(([g, n]) => [g, n > 0 ? Math.log10(n) : -0.5] as [number, number]), dots: true }]} height={160} legend={false} />}
      controls={<div className='space-y-3'>
        <Slider spec={spec('k')} value={p.k} onChange={(v) => set('k', v)} />
        <div className='grid grid-cols-3 gap-1'>{[['Subcritical', 0.8], ['Critical', 1], ['Supercritical', 2]].map(([n, v]) => <Btn key={n as string} onClick={() => set('k', v as number)}>{n}</Btn>)}</div>
        <Note>Press Play to start from a single neutron. Reset to try again: each run is random.</Note>
        {s.done && <Note tone={s.done.startsWith('Runaway') ? 'warn' : 'info'}>{s.done}</Note>}
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Generation' value={s.gen} />
        <Readout label='Neutrons in this generation' value={s.neutrons} strong />
        <Readout label='Total fissions' value={s.fissions} />
        <Readout label='Q per fission (²³⁵U + n → ¹⁴¹Ba + ⁹²Kr + 3n)' value={FISSION_Q} unit='MeV' />
        <Readout label='Energy released' value={E_J} unit='J' digits={3} />
        <Readout label='Regime' value={p.k < 1 ? 'Subcritical (dies out)' : p.k === 1 ? 'Critical (steady on average)' : 'Supercritical (grows)'} />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>With k &lt; 1 the chain always dies; with k &gt; 1 it usually grows exponentially as kⁿ.</li><li>A reactor uses control rods to hold k at exactly 1.</li><li>Each fission releases about 200 MeV from the mass defect.</li></ul>}
    />
  )
}

function Fusion(mp: MP) {
  useTicker(15)
  const [E, setE] = useState(20) // keV centre-of-mass energy
  const [tries, setTries] = useState({ n: 0, fused: 0 })
  const [shot, setShot] = useState<{ t: number; fuse: boolean } | null>(null)
  const ref = useRef<{ t: number; fuse: boolean } | null>(null); ref.current = shot
  // Gamow energy for D–T: E_G = 2μc²(παZ₁Z₂)², μ = reduced mass.
  const mu = ((MASS_U.H2 * MASS_U.H3) / (MASS_U.H2 + MASS_U.H3)) * U_MEV * 1000 // keV
  const EG = 2 * mu * (Math.PI / 137.035999) ** 2
  const P = Math.exp(-Math.sqrt(EG / E))
  const barrierKeV = 1.44 / 4.0 * 1000 // Coulomb barrier at ~4 fm contact: 1.44 MeV·fm / r
  const fire = (count: number) => { let f = 0; for (let i = 0; i < count; i++) if (Math.random() < P) f++; setTries((t) => ({ n: t.n + count, fused: t.fused + f })); setShot({ t: 0, fuse: f > 0 }) }
  const d = useRef<THREE.Group>(null), tr = useRef<THREE.Group>(null), prod = useRef<THREE.Group>(null)
  useFrame((_, dt) => {
    const s = ref.current
    if (!s || !d.current || !tr.current || !prod.current) return
    s.t += dt
    const approach = Math.min(1, s.t / 0.8)
    const gap = 3 * (1 - approach) + 0.4
    const fused = s.fuse && s.t > 0.8
    d.current.visible = tr.current.visible = !fused
    prod.current.visible = fused
    if (!s.fuse && s.t > 0.8) { const b = (s.t - 0.8) * 4; d.current.position.x = -0.2 - b; tr.current.position.x = 0.2 + b } else { d.current.position.x = -gap / 2; tr.current.position.x = gap / 2 }
    if (fused) { const b = (s.t - 0.8) * 3; prod.current.children[0].position.x = -b * 0.25; prod.current.children[1].position.x = b }
    if (s.t > 2.2) setShot(null)
  })
  const curve: [number, number][] = Array.from({ length: 60 }, (_, i) => { const r = 0.5 + i * 0.25; return [r, r < 4 ? -2000 : (1.44 / r) * 1000] })
  const perNucleonFus = FUSION_Q / 5, perNucleonFis = FISSION_Q / 236
  return (
    <SimLayout
      {...mp}
      camera={{ position: [0, 1.5, 6], target: [0, 0, 0] }}
      dark
      scene={<group>
        <group ref={d} position={[-1.7, 0, 0]}><Nucleus p={1} n={1} /><Label position={[0, 0.6, 0]} color='#e2e8f0' small>²H</Label></group>
        <group ref={tr} position={[1.7, 0, 0]}><Nucleus p={1} n={2} /><Label position={[0, 0.6, 0]} color='#e2e8f0' small>³H</Label></group>
        <group ref={prod} visible={false}>
          <group><Nucleus p={2} n={2} /><Label position={[0, 0.7, 0]} color='#e2e8f0' small>⁴He 3.5 MeV</Label></group>
          <group><mesh><sphereGeometry args={[0.15, 16, 12]} /><meshStandardMaterial color='#94a3b8' emissive='#e2e8f0' emissiveIntensity={0.5} /></mesh><Label position={[0, 0.4, 0]} color='#e2e8f0' small>n 14.1 MeV</Label></group>
        </group>
      </group>}
      graph={<Graph title='Coulomb barrier between D and T' xLabel='separation (fm)' yLabel='U (keV)' series={[{ label: 'U(r)', color: '#2563eb', points: curve }]} hlines={[{ y: E, label: 'collision energy' }]} yDomain={[-200, 1200]} height={150} legend={false} />}
      controls={<div className='space-y-3'>
        <Range label='Collision energy (centre of mass)' unit='keV' value={E} min={1} max={200} step={1} onChange={setE} />
        <div className='grid grid-cols-3 gap-1'><Btn tone='primary' onClick={() => fire(1)}>Collide once</Btn><Btn onClick={() => fire(1000)}>1 000 collisions</Btn><Btn onClick={() => setTries({ n: 0, fused: 0 })}>Clear count</Btn></div>
        <Note>Classically the nuclei need about {barrierKeV.toFixed(0)} keV to touch. Quantum tunnelling lets them fuse at much lower energies, with probability exp(−√(E_G/E)).</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Gamow energy E_G (D–T)' value={EG / 1000} unit='MeV' />
        <Readout label='Tunnelling probability per collision' value={P.toExponential(3)} strong />
        <Readout label='Collisions / fusions (your runs)' value={`${tries.n} / ${tries.fused}`} />
        <Readout label='Measured fusion fraction' value={tries.n ? (tries.fused / tries.n).toExponential(2) : '—'} />
        <Readout label='Q (²H + ³H → ⁴He + n) from mass defect' value={FUSION_Q} unit='MeV' strong />
        <Readout label='Energy per nucleon: fusion' value={perNucleonFus} unit='MeV' />
        <Readout label='Energy per nucleon: fission' value={perNucleonFis} unit='MeV' />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>Fusion releases about four times more energy per nucleon than fission.</li><li>Raising the energy from 10 to 40 keV increases the tunnelling probability enormously; that is why fusion needs temperatures of about 10⁸ K.</li></ul>}
    />
  )
}

function Nucleus({ p, n }: { p: number; n: number }) {
  const items = useMemo(() => Array.from({ length: p + n }, (_, i) => ({ proton: i < p, pos: [Math.cos(i * 2.4) * 0.15 * Math.min(1, i), Math.sin(i * 2.4) * 0.15 * Math.min(1, i), (i % 2 ? 0.08 : -0.08)] as [number, number, number] })), [p, n])
  return <group>{items.map((it, i) => <mesh key={i} position={it.pos}><sphereGeometry args={[0.15, 16, 12]} /><meshStandardMaterial color={it.proton ? '#ef4444' : '#94a3b8'} /></mesh>)}</group>
}
