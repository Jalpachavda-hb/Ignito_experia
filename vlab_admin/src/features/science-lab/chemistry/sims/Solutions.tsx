/** Solutions and solubility: dissolve, saturate, heat, cool into supersaturation, seed, dilute. */
import { useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { SimLayout } from '../../engine/Shell'
import { formula, useOnReset, useParams, useSim, useSimFrame, useTicker } from '../../engine/core'
import { Btn, Note, Readout, Select, Slider } from '../../engine/ui'
import { Graph } from '../../engine/Graph'
import { Bench, Label, glassProps } from '../../engine/three'
import { SOLUTES, massPercent, molarity, saturation, solubility, stepSolution, type SolutionState } from '../science/solutions'

const MAX_GRAINS = 400
const MAX_IONS = 260
const R_BEAKER = 0.6

/** Deterministic pseudo-random sequence for grain/ion placement. */
const hash = (i: number, k: number) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x) }

export default function Solutions() {
  const { p, set, spec } = useParams()
  const { clock } = useSim()
  useTicker(8)
  const [soluteId, setSoluteId] = useState('KNO3')
  const sol = SOLUTES.find((s) => s.id === soluteId)!
  const st = useRef<SolutionState>({ dissolved: 0, solid: 0, crystallising: false })
  const temp = useRef(p.temperature)
  const seeded = useRef(false)
  const dilution = useRef<{ c1: number; v1: number } | null>(null)
  const history = useRef<[number, number][]>([])

  useOnReset(() => { st.current = { dissolved: 0, solid: 0, crystallising: false }; temp.current = p.temperature; seeded.current = false; dilution.current = null; history.current = [] })

  useSimFrame((dt, t) => {
    // Hot-plate/ice-bath: solution temperature relaxes toward the set point (τ ≈ 8 s).
    temp.current += (p.temperature - temp.current) * (1 - Math.exp(-dt / 8))
    const cap = (solubility(sol, temp.current) * p.water) / 100
    st.current = stepSolution(st.current, cap, p.stir, seeded.current, dt)
    if (st.current.solid > 0.01) seeded.current = false
    const h = history.current
    if (!h.length || t - h[h.length - 1][0] > 0.25) { h.push([t, st.current.dissolved]); if (h.length > 600) h.shift() }
  })

  const T = temp.current
  const cap = (solubility(sol, T) * p.water) / 100
  const s = st.current
  const state = saturation(s.dissolved, cap)
  const M = molarity(s.dissolved, sol.molarMass, p.water)
  const addSolid = (g: number) => { st.current = { ...st.current, solid: st.current.solid + g }; if (!clock.playing) clock.play() }
  const addWater = (g: number) => {
    if (!dilution.current) dilution.current = { c1: M, v1: p.water }
    set('water', Math.min(spec('water').max, p.water + g))
  }
  const choose = (id: string) => { setSoluteId(id); clock.reset() }

  const curve: [number, number][] = Array.from({ length: 101 }, (_, i) => [i, solubility(sol, i)])
  const per100 = (s.dissolved * 100) / p.water

  return (
    <SimLayout
      camera={{ position: [1.6, 1.6, 2.6], target: [0, 0.5, 0] }}
      scene={<SolutionScene sol={sol} st={st} temp={temp} water={p.water} stir={p.stir} M={M} />}
      graph={<div className='grid gap-2 md:grid-cols-2'>
        <Graph title={`Solubility curve of ${formula(sol.formula)}`} xLabel='Temperature (°C)' yLabel='g per 100 g water' series={[{ label: 'Solubility', color: '#0d9488', points: curve }]} markers={[{ x: T, y: per100, label: state, color: state === 'supersaturated' ? '#dc2626' : '#2563eb' }]} height={150} legend={false} />
        <Graph title='Dissolved mass over time' xLabel='Time (s)' yLabel='Dissolved (g)' series={[{ label: 'Dissolved', color: '#2563eb', points: history.current.slice() }]} hlines={[{ y: cap, label: 'saturation' }]} height={150} legend={false} />
      </div>}
      controls={<div className='space-y-3'>
        <Select label='Solute' value={soluteId} onChange={choose} options={SOLUTES.map((x) => ({ value: x.id, label: `${x.name} (${formula(x.formula)})` }))} />
        <div className='grid grid-cols-3 gap-1.5'>
          <Btn onClick={() => addSolid(1)}>+1 g</Btn>
          <Btn onClick={() => addSolid(5)}>+5 g</Btn>
          <Btn onClick={() => addSolid(20)}>+20 g</Btn>
        </div>
        <Slider spec={spec('temperature')} value={p.temperature} onChange={(v) => set('temperature', v)} label='Hot plate / bath set point' />
        <Slider spec={spec('stir')} value={p.stir} onChange={(v) => set('stir', v)} />
        <Slider spec={spec('water')} value={p.water} onChange={(v) => set('water', v)} />
        <div className='grid grid-cols-2 gap-1.5'>
          <Btn onClick={() => addWater(10)}>Dilute +10 mL</Btn>
          <Btn tone='primary' disabled={state !== 'supersaturated'} onClick={() => { seeded.current = true }}>Drop seed crystal</Btn>
        </div>
        {state === 'supersaturated' && !s.crystallising && <Note tone='warn'>Supersaturated: the solution holds more solute than its solubility allows. It is metastable, so a seed crystal will start crystallisation.</Note>}
        {s.crystallising && <Note tone='ok'>Crystallisation in progress: solute is coming out of solution.</Note>}
        {sol.note && <Note>{sol.note}</Note>}
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Solution temperature' value={T} unit='°C' digits={3} />
        <Readout label='Solubility at T' value={solubility(sol, T)} unit='g / 100 g water' />
        <Readout label='Capacity of this water' value={cap} unit='g' />
        <Readout label='Dissolved' value={s.dissolved} unit='g' strong />
        <Readout label='Undissolved / crystals' value={s.solid} unit='g' />
        <Readout label='Saturation state' value={state} strong />
        <Readout label='Molarity (V ≈ water volume)' value={M} unit='mol/L' />
        <Readout label='Mass percent' value={massPercent(s.dissolved, p.water)} unit='%' />
        {dilution.current && <>
          <Readout label='c₁V₁ (before dilution)' value={dilution.current.c1 * dilution.current.v1} unit='mmol' />
          <Readout label='c₂V₂ (now)' value={M * p.water} unit='mmol' hint='Equal while no solid dissolves or crystallises' />
        </>}
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'>
        <li>{state === 'unsaturated' ? (s.solid > 0.01 ? 'Solid is still dissolving.' : 'All the solute has dissolved; more can dissolve.') : state === 'saturated' ? 'No more solute dissolves at this temperature; extra solid stays at the bottom.' : 'More solute is dissolved than the solubility allows.'}</li>
        <li>Faster stirring speeds up dissolving, but it does not change how much can dissolve.</li>
        {sol.id === 'NaCl' && <li>NaCl solubility hardly changes with temperature, so cooling gives few crystals.</li>}
        {sol.id === 'KNO3' && <li>KNO₃ solubility rises steeply with temperature, so it is ideal for crystallisation by cooling.</li>}
      </ul>}
    />
  )
}

function SolutionScene({ sol, st, temp, water, stir, M }: { sol: (typeof SOLUTES)[number]; st: React.MutableRefObject<SolutionState>; temp: React.MutableRefObject<number>; water: number; stir: number; M: number }) {
  const grains = useRef<THREE.InstancedMesh>(null)
  const ions = useRef<THREE.InstancedMesh>(null)
  const rod = useRef<THREE.Group>(null)
  const liquidMat = useRef<THREE.MeshStandardMaterial>(null)
  const steam = useRef<THREE.Points>(null)
  const m4 = useMemo(() => new THREE.Matrix4(), [])
  const q = useMemo(() => new THREE.Quaternion(), [])
  const e = useMemo(() => new THREE.Euler(), [])
  const level = Math.min(1.05, 0.1 + water / 250)
  const base = new THREE.Color(sol.solution), clear = new THREE.Color('#e0f2fe')
  const steamGeo = useMemo(() => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(60 * 3), 3)); return g }, [])
  const ang = useRef(0)

  useFrame((state, delta) => {
    const s = st.current
    const t = state.clock.elapsedTime
    if (grains.current) {
      const n = Math.min(MAX_GRAINS, Math.ceil(s.solid * 8))
      for (let i = 0; i < MAX_GRAINS; i++) {
        if (i < n) {
          const r = Math.sqrt(hash(i, 1)) * (R_BEAKER - 0.08), a = hash(i, 2) * Math.PI * 2
          const y = s.crystallising && i % 3 === 0 ? 0.02 + hash(i, 3) * level * 0.8 : 0.03 + (i / MAX_GRAINS) * 0.08
          e.set(hash(i, 4) * 3, hash(i, 5) * 3, 0); q.setFromEuler(e)
          const sc = 0.02 + hash(i, 6) * 0.02
          m4.compose(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r), q, new THREE.Vector3(sc, sc * (sol.id === 'KNO3' ? 3 : 1), sc))
        } else m4.makeScale(0, 0, 0)
        grains.current.setMatrixAt(i, m4)
      }
      grains.current.instanceMatrix.needsUpdate = true
    }
    if (ions.current) {
      const n = Math.min(MAX_IONS, Math.round(Math.sqrt(s.dissolved) * 14))
      const speed = 0.3 + (temp.current + 273) / 600
      for (let i = 0; i < MAX_IONS; i++) {
        if (i < n) {
          const a = hash(i, 7) * Math.PI * 2 + t * speed * (0.3 + stir * 0.4) * (hash(i, 8) - 0.3)
          const r = Math.sqrt(hash(i, 9)) * (R_BEAKER - 0.06)
          const y = 0.05 + ((hash(i, 10) * level + Math.sin(t * speed + i) * 0.03) % (level - 0.06))
          m4.makeTranslation(Math.cos(a) * r, Math.max(0.04, y), Math.sin(a) * r)
        } else m4.makeScale(0, 0, 0)
        ions.current.setMatrixAt(i, m4)
      }
      ions.current.instanceMatrix.needsUpdate = true
    }
    ang.current += delta * stir * 4
    if (rod.current) rod.current.rotation.y = ang.current
    if (liquidMat.current) liquidMat.current.color.copy(clear.clone().lerp(base, Math.min(1, M / 1.2)))
    if (steam.current) {
      const pos = steamGeo.attributes.position as THREE.BufferAttribute
      const on = temp.current > 70
      for (let i = 0; i < 60; i++) {
        const ph = (hash(i, 11) + t * 0.25) % 1
        pos.setXYZ(i, (hash(i, 12) - 0.5) * 0.8 + Math.sin(t + i) * 0.05, on ? level + 0.05 + ph * 0.8 : -10, (hash(i, 13) - 0.5) * 0.8)
      }
      pos.needsUpdate = true
    }
  })

  const plate = temp.current > 30 ? '#f97316' : temp.current < 15 ? '#38bdf8' : '#94a3b8'
  return (
    <group>
      <Bench width={4} depth={2.4} y={-0.13} />
      <mesh position={[0, -0.07, 0]} receiveShadow><boxGeometry args={[1.6, 0.12, 1.6]} /><meshStandardMaterial color='#334155' /></mesh>
      <mesh position={[0, -0.005, 0]}><cylinderGeometry args={[0.7, 0.7, 0.01, 40]} /><meshStandardMaterial color={plate} emissive={plate} emissiveIntensity={temp.current > 30 ? Math.min(1, (temp.current - 30) / 70) : 0.1} /></mesh>
      <mesh position={[0, 0.65, 0]}><cylinderGeometry args={[R_BEAKER, R_BEAKER, 1.3, 48, 1, true]} /><meshPhysicalMaterial {...glassProps} /></mesh>
      <mesh position={[0, level / 2 + 0.01, 0]}><cylinderGeometry args={[R_BEAKER - 0.02, R_BEAKER - 0.02, level, 48]} /><meshStandardMaterial ref={liquidMat} transparent opacity={0.45} depthWrite={false} roughness={0.1} /></mesh>
      <instancedMesh ref={grains} args={[undefined, undefined, MAX_GRAINS]} castShadow><boxGeometry args={[1, 1, 1]} /><meshStandardMaterial color={sol.crystal} roughness={0.3} /></instancedMesh>
      <instancedMesh ref={ions} args={[undefined, undefined, MAX_IONS]}><sphereGeometry args={[0.012, 6, 5]} /><meshStandardMaterial color={sol.id === 'CuSO4' ? '#1d4ed8' : '#0d9488'} /></instancedMesh>
      <group ref={rod}><mesh position={[0.25, 0.75, 0]} rotation={[0, 0, 0.15]}><cylinderGeometry args={[0.015, 0.015, 1.6, 10]} /><meshPhysicalMaterial {...glassProps} opacity={0.5} /></mesh></group>
      <points ref={steam} geometry={steamGeo}><pointsMaterial size={0.05} color='#e2e8f0' transparent opacity={0.6} /></points>
      <Label position={[0.85, 1.25, 0]} measure>{temp.current.toFixed(1)} °C</Label>
      <Label position={[-0.85, level, 0]} small>{water} g water</Label>
    </group>
  )
}
