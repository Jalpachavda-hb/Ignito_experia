/**
 * Gas laws. The state obeys PV = nRT (the dependent variable is solved), and a representative
 * sample of molecules with Maxwell–Boltzmann velocities moves in the cylinder. The kinetic-theory
 * pressure P = N·m⟨v²⟩/(3V), estimated from the sampled velocities, is shown beside the exact value.
 */
import { useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { SimLayout } from '../../engine/Shell'
import { useOnReset, useParams, useSimFrame, useTicker } from '../../engine/core'
import { Btn, Note, Readout, Select, Slider } from '../../engine/ui'
import { Graph } from '../../engine/Graph'
import { Bench, Label, glassProps } from '../../engine/three'
import { GASES, LAWS, R, gaussian, solveGas, vmean, vrms, type GasLaw } from '../science/gas'
import { rng } from '../science/orbitals'

const NA = 6.02214076e23
const MAX = 220
const VIS = 0.0016 // display units per (m/s)
const RADIUS = 0.6 // cylinder radius (scene units)
const heightOf = (V: number) => 0.25 + V * 0.09 // scene height for volume V (L)
type Key = 'P' | 'V' | 'T' | 'n'

export default function GasLaws() {
  const { p, set, spec } = useParams()
  useTicker(8)
  const [law, setLaw] = useState<GasLaw>('boyle')
  const [gasId, setGasId] = useState<(typeof GASES)[number]['id']>('N2')
  const gas = GASES.find((g) => g.id === gasId)!
  const L = LAWS[law]
  const state = solveGas({ P: p.P, V: p.V, T: p.T, n: p.n }, L.dependent)
  const [records, setRecords] = useState<[number, number][]>([])
  const [state1, setState1] = useState<typeof state | null>(null)
  const kinetic = useRef({ P: state.P, hits: 0, hitRate: 0, tAcc: 0 })
  useOnReset(() => { setRecords([]); setState1(null) })

  const changeLaw = (l: GasLaw) => {
    // Start each law from a consistent state: hold the current values and recompute the dependent one.
    const s = solveGas({ P: p.P, V: p.V, T: p.T, n: p.n }, LAWS[l].dependent)
    set('P', +s.P.toFixed(1)); set('V', +s.V.toFixed(1)); set('T', Math.round(s.T)); set('n', +s.n.toFixed(2))
    setLaw(l); setRecords([]); setState1(null)
  }
  const role = (k: Key) => (k === L.dependent ? 'dependent' : L.constant.includes(k) ? 'constant' : L.free.includes(k) ? 'free' : 'constant')
  const value = (k: Key) => state[k]
  const x = (k: Key) => value(k)
  // Theoretical curve y(x) with the other quantities at their current values.
  const curve: [number, number][] = useMemo(() => {
    const sp = spec(L.x)
    return Array.from({ length: 80 }, (_, i) => {
      const xv = sp.min + ((sp.max - sp.min) * i) / 79
      const s = solveGas({ ...state, [L.x]: xv }, L.y)
      return [xv, s[L.y]] as [number, number]
    }).filter(([, y]) => Number.isFinite(y) && y > 0)
  }, [L.x, L.y, state.P, state.V, state.T, state.n]) // eslint-disable-line react-hooks/exhaustive-deps

  const label: Record<Key, string> = { P: 'P (kPa)', V: 'V (L)', T: 'T (K)', n: 'n (mol)' }
  const combinedK = (s: typeof state) => (s.P * s.V) / s.T

  return (
    <SimLayout
      camera={{ position: [2.2, 1.6, 3.2], target: [0, 1, 0] }}
      scene={<GasScene V={state.V} T={state.T} n={state.n} M={gas.M} colour={gas.colour} kinetic={kinetic} P={state.P} />}
      graph={<Graph title={`${L.name}: ${L.y} against ${L.x}`} xLabel={label[L.x]} yLabel={label[L.y]} series={[{ label: 'PV = nRT', color: '#0d9488', points: curve }, { label: 'Recorded', color: '#dc2626', points: records, dots: true, width: 0 }]} markers={[{ x: x(L.x), y: x(L.y), label: 'now' }]} height={170} />}
      controls={<div className='space-y-3'>
        <Select label='Law' value={law} onChange={changeLaw} options={(Object.keys(LAWS) as GasLaw[]).map((k) => ({ value: k, label: LAWS[k].name }))} />
        <Select label='Gas' value={gasId} onChange={setGasId} options={GASES.map((g) => ({ value: g.id, label: `${g.name} (M = ${g.M})` }))} />
        {(['V', 'T', 'n', 'P'] as Key[]).map((k) => {
          const r = role(k)
          return <div key={k}>
            <Slider spec={spec(k)} value={r === 'dependent' ? Math.min(spec(k).max, Math.max(spec(k).min, value(k))) : p[k]} onChange={(v) => set(k, v)} disabled={r === 'dependent'} label={`${spec(k).label} ${r === 'dependent' ? '(calculated)' : r === 'constant' ? '(held constant)' : '(you change)'}`} />
            {r === 'dependent' && (value(k) > spec(k).max || value(k) < spec(k).min) && <Note tone='warn'>{k} = {value(k).toFixed(2)} is outside the apparatus range.</Note>}
          </div>
        })}
        <div className='grid grid-cols-2 gap-1.5'>
          <Btn tone='primary' onClick={() => setRecords((r) => [...r, [x(L.x), x(L.y)]])}>Record point</Btn>
          <Btn onClick={() => setRecords([])}>Clear points</Btn>
        </div>
        {law === 'combined' && <Btn onClick={() => setState1(state)}>Mark state 1</Btn>}
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Pressure P' value={state.P} unit='kPa' strong={L.dependent === 'P'} />
        <Readout label='Volume V' value={state.V} unit='L' strong={L.dependent === 'V'} />
        <Readout label='Temperature T' value={state.T} unit={`K (${(state.T - 273.15).toFixed(1)} °C)`} />
        <Readout label='Amount n' value={state.n} unit='mol' />
        <Readout label='PV / nT' value={(state.P * state.V) / (state.n * state.T)} unit='J/(mol·K)' hint={`R = ${R.toFixed(4)}`} />
        <Readout label='Kinetic-theory P (from sampled velocities)' value={kinetic.current.P} unit='kPa' />
        <Readout label='RMS speed' value={vrms(state.T, gas.M)} unit='m/s' />
        <Readout label='Mean speed' value={vmean(state.T, gas.M)} unit='m/s' />
        <Readout label='Molecules' value={state.n * NA} />
        <Readout label='Piston hits by sampled molecules' value={kinetic.current.hitRate} unit='/s' />
        {law === 'combined' && state1 && <>
          <Readout label='P₁V₁/T₁' value={combinedK(state1)} unit='kPa·L/K' />
          <Readout label='P₂V₂/T₂' value={combinedK(state)} unit='kPa·L/K' strong />
        </>}
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'>
        {law === 'boyle' && <li>Halving the volume doubles the pressure: molecules hit the piston twice as often.</li>}
        {law === 'charles' && <li>Heating makes the molecules move faster, so the piston rises to keep the pressure constant (V ∝ T in kelvin).</li>}
        {law === 'gay-lussac' && <li>In a fixed volume, hotter molecules hit the walls harder and more often, so P ∝ T.</li>}
        {law === 'avogadro' && <li>Equal volumes of gases at the same T and P contain equal numbers of molecules (V ∝ n).</li>}
        <li>Lighter molecules (He) move much faster than heavy ones (CO₂) at the same temperature, yet exert the same pressure.</li>
      </ul>}
    />
  )
}

function GasScene({ V, T, n, M, colour, kinetic, P }: { V: number; T: number; n: number; M: number; colour: string; kinetic: React.MutableRefObject<{ P: number; hits: number; hitRate: number; tAcc: number }>; P: number }) {
  const mesh = useRef<THREE.InstancedMesh>(null)
  const piston = useRef<THREE.Group>(null)
  const sim = useMemo(() => {
    const r = rng(7)
    const pos = new Float32Array(MAX * 3), vel = new Float32Array(MAX * 3)
    for (let i = 0; i < MAX; i++) {
      const a = r() * Math.PI * 2, rad = Math.sqrt(r()) * (RADIUS - 0.05)
      pos.set([Math.cos(a) * rad, 0.05 + r() * 1.5, Math.sin(a) * rad], i * 3)
      vel.set([gaussian(r), gaussian(r), gaussian(r)], i * 3) // units of σ, scaled below
    }
    return { pos, vel, T: 300, M: 28 }
  }, [])
  const m4 = useMemo(() => new THREE.Matrix4(), [])
  const live = useRef({ V, T, n, M }); live.current = { V, T, n, M }

  useSimFrame((dt) => {
    const { V, T, n, M } = live.current
    const H = heightOf(V)
    const sigma = Math.sqrt((R * T) / (M / 1000)) // m/s per component
    const count = Math.max(8, Math.min(MAX, Math.round(n * 160)))
    let sumV2 = 0, hits = 0
    for (let i = 0; i < count; i++) {
      const k = i * 3
      for (let c = 0; c < 3; c++) sim.pos[k + c] += sim.vel[k + c] * sigma * VIS * dt
      // Cylinder side wall: specular reflection.
      const x = sim.pos[k], z = sim.pos[k + 2], rr = Math.hypot(x, z)
      if (rr > RADIUS - 0.03) {
        const nx = x / rr, nz = z / rr, vn = sim.vel[k] * nx + sim.vel[k + 2] * nz
        if (vn > 0) { sim.vel[k] -= 2 * vn * nx; sim.vel[k + 2] -= 2 * vn * nz }
        sim.pos[k] = nx * (RADIUS - 0.03); sim.pos[k + 2] = nz * (RADIUS - 0.03)
      }
      if (sim.pos[k + 1] < 0.03) { sim.pos[k + 1] = 0.03; sim.vel[k + 1] = Math.abs(sim.vel[k + 1]) }
      if (sim.pos[k + 1] > H - 0.03) { sim.pos[k + 1] = H - 0.03; if (sim.vel[k + 1] > 0) { sim.vel[k + 1] = -sim.vel[k + 1]; hits++ } }
      sumV2 += sim.vel[k] ** 2 + sim.vel[k + 1] ** 2 + sim.vel[k + 2] ** 2
    }
    // Kinetic-theory pressure from the sample: P = N m ⟨v²⟩ / (3V)  (kPa with V in L).
    const meanV2 = (sumV2 / count) * sigma * sigma
    const Pk = (n * (M / 1000) * meanV2) / (3 * V)
    const kin = kinetic.current
    kin.P += (Pk - kin.P) * Math.min(1, dt * 2)
    kin.hits += hits; kin.tAcc += dt
    if (kin.tAcc > 1) { kin.hitRate = kin.hits / kin.tAcc; kin.hits = 0; kin.tAcc = 0 }
  })

  useSimFrame(() => {
    if (!mesh.current) return
    const count = Math.max(8, Math.min(MAX, Math.round(live.current.n * 160)))
    for (let i = 0; i < MAX; i++) {
      if (i < count) m4.makeTranslation(sim.pos[i * 3], sim.pos[i * 3 + 1], sim.pos[i * 3 + 2]); else m4.makeScale(0, 0, 0)
      mesh.current.setMatrixAt(i, m4)
    }
    mesh.current.instanceMatrix.needsUpdate = true
    if (piston.current) piston.current.position.y += (heightOf(live.current.V) - piston.current.position.y) * 0.3
  })

  const H = heightOf(V)
  const heat = Math.max(0, Math.min(1, (T - 273) / 500)), cold = Math.max(0, Math.min(1, (273 - T) / 170))
  return (
    <group>
      <Bench width={3} depth={2} y={-0.12} />
      <mesh position={[0, -0.06, 0]}><cylinderGeometry args={[RADIUS + 0.1, RADIUS + 0.1, 0.1, 40]} /><meshStandardMaterial color={heat > 0 ? '#f97316' : '#38bdf8'} emissive={heat > 0 ? '#f97316' : '#38bdf8'} emissiveIntensity={Math.max(heat, cold) * 0.6} /></mesh>
      <mesh position={[0, 1.6, 0]}><cylinderGeometry args={[RADIUS, RADIUS, 3.2, 48, 1, true]} /><meshPhysicalMaterial {...glassProps} /></mesh>
      <instancedMesh ref={mesh} args={[undefined, undefined, MAX]} frustumCulled={false}><sphereGeometry args={[0.025, 8, 6]} /><meshStandardMaterial color={colour} /></instancedMesh>
      <group ref={piston} position={[0, H, 0]}>
        <mesh position={[0, 0.04, 0]} castShadow><cylinderGeometry args={[RADIUS - 0.01, RADIUS - 0.01, 0.08, 48]} /><meshStandardMaterial color='#64748b' metalness={0.6} roughness={0.3} /></mesh>
        <mesh position={[0, 0.6, 0]}><cylinderGeometry args={[0.04, 0.04, 1.1, 12]} /><meshStandardMaterial color='#94a3b8' metalness={0.7} /></mesh>
        <Label position={[0.9, 0.1, 0]} measure always>{P.toFixed(1)} kPa · {V.toFixed(2)} L</Label>
      </group>
      <Label position={[-1, 0.2, 0]} small>{T.toFixed(0)} K</Label>
    </group>
  )
}
