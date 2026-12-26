/**
 * Electrochemistry. Galvanic mode: two half-cells, the Nernst equation gives the emf, the circuit
 * current I = E / (R + r) is integrated so the ion concentrations and electrode masses change and
 * the cell runs down. Electrolysis mode: Faraday's laws convert the current × time into products.
 */
import { useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { SimLayout } from '../../engine/Shell'
import { substeps, useOnReset, useParams, useSim, useSimFrame, useTicker } from '../../engine/core'
import { Btn, Note, Readout, Segmented, Select, Slider, Toggle } from '../../engine/ui'
import { Graph } from '../../engine/Graph'
import { Bench, Label, glassProps } from '../../engine/three'
import { COUPLES, ELECTROLYSIS, F, couple, galvanic, gasVolumeMl } from '../science/electrochem'

const VOL_L = 0.1 // each half-cell holds 100 mL
const R_INT = 2 // internal resistance of the cell (salt bridge), Ω
const WARP = [{ value: '1', label: '1×' }, { value: '60', label: '60×' }, { value: '600', label: '600×' }]
const hash = (i: number, k: number) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x) }
type Mode = 'galvanic' | 'electrolysis'

export default function Electrochemistry() {
  const [mode, setMode] = useState<Mode>('galvanic')
  const { clock } = useSim()
  const modes = { modes: [{ value: 'galvanic', label: 'Galvanic cell' }, { value: 'electrolysis', label: 'Electrolysis' }], mode, onMode: (m: string) => { clock.reset(); setMode(m as Mode) } }
  return mode === 'galvanic' ? <Galvanic {...modes} /> : <Electrolysis {...modes} />
}

type ModeProps = { modes: { value: string; label: string }[]; mode: Mode; onMode: (m: string) => void }

function Galvanic(mp: ModeProps) {
  const { p, set, spec } = useParams()
  const { clock } = useSim()
  useTicker(8)
  const [left, setLeft] = useState('Zn')
  const [right, setRight] = useState('Cu')
  const [closed, setClosed] = useState(true)
  const [bridge, setBridge] = useState(true)
  const [warp, setWarp] = useState('60')
  const init = () => ({ cL: p.concLeft, cR: p.concRight, dmL: 0, dmR: 0, q: 0, t: 0, trace: [] as [number, number][] })
  const s = useRef(init())
  useOnReset(() => { s.current = init() })
  const A = couple(left), B = couple(right)

  const cell = (cL: number, cR: number) => galvanic(A, cL, B, cR)
  useSimFrame((dt) => substeps(dt * Number(warp), 1, (h) => {
    const x = s.current
    const g = cell(x.cL, x.cR)
    const E = Math.max(0, g.E)
    const I = closed && bridge && A !== B ? E / (p.resistance + R_INT) : 0
    if (I > 0) {
      const ne = (I * h) / F // mol e⁻
      const leftIsAnode = g.anode === A
      const dAn = ne / g.anode.z, dCat = ne / g.cathode.z
      // Anode metal dissolves into its solution; cathode ions plate out as metal.
      if (leftIsAnode) { x.cL += dAn / VOL_L; x.cR = Math.max(1e-6, x.cR - dCat / VOL_L); x.dmL -= dAn * A.M; x.dmR += dCat * B.M }
      else { x.cR += dAn / VOL_L; x.cL = Math.max(1e-6, x.cL - dCat / VOL_L); x.dmR -= dAn * B.M; x.dmL += dCat * A.M }
      x.q += I * h
    }
    x.t += h
    const tr = x.trace
    if (!tr.length || x.t - tr[tr.length - 1][0] > Number(warp) * 0.5) { tr.push([x.t / 60, I * p.resistance]); if (tr.length > 800) tr.shift() }
  }))
  const x = s.current
  const g = cell(x.cL, x.cR)
  const E = A === B ? 0 : g.E
  const I = closed && bridge && A !== B ? Math.max(0, E) / (p.resistance + R_INT) : 0
  const Vterm = closed && bridge ? I * p.resistance : bridge ? E : 0
  const leftIsAnode = g.anode === A
  const setConc = (k: 'concLeft' | 'concRight', v: number) => { set(k, v); if (k === 'concLeft') s.current.cL = v; else s.current.cR = v }

  return (
    <SimLayout
      {...mp}
      camera={{ position: [0, 1.6, 3.6], target: [0, 0.7, 0] }}
      scene={<GalvanicScene A={A} B={B} cL={x.cL} cR={x.cR} I={I} leftIsAnode={leftIsAnode} bridge={bridge} dmL={x.dmL} dmR={x.dmR} V={Vterm} />}
      graph={<Graph title='Terminal voltage over time' xLabel='Time (min)' yLabel='V' series={[{ label: 'V', color: '#0d9488', points: x.trace.slice() }]} height={150} legend={false} />}
      controls={<div className='space-y-3'>
        <div className='grid grid-cols-2 gap-2'>
          <Select label='Left half-cell' value={left} onChange={(v) => { setLeft(v); clock.reset(); s.current = { ...init() } }} options={COUPLES.map((c) => ({ value: c.metal, label: `${c.metal} | ${c.ion} (E° ${c.E0.toFixed(3)} V)` }))} />
          <Select label='Right half-cell' value={right} onChange={(v) => { setRight(v); clock.reset(); s.current = { ...init() } }} options={COUPLES.map((c) => ({ value: c.metal, label: `${c.metal} | ${c.ion} (E° ${c.E0.toFixed(3)} V)` }))} />
        </div>
        <Slider spec={spec('concLeft')} value={x.cL} onChange={(v) => setConc('concLeft', v)} label={`[${A.ion}] left`} />
        <Slider spec={spec('concRight')} value={x.cR} onChange={(v) => setConc('concRight', v)} label={`[${B.ion}] right`} />
        <Slider spec={spec('resistance')} value={p.resistance} onChange={(v) => set('resistance', v)} />
        <Toggle label='Switch closed (external circuit)' checked={closed} onChange={setClosed} />
        <Toggle label='Salt bridge in place' checked={bridge} onChange={setBridge} />
        <Segmented label='Time compression' value={warp} onChange={setWarp} options={WARP} />
        {A === B && <Note tone='warn'>Both half-cells are the same metal: this is a concentration cell with E° = 0.</Note>}
        {!bridge && <Note tone='warn'>Without the salt bridge the circuit is incomplete. No current flows, because the charge could not stay balanced.</Note>}
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Anode (oxidation, −)' value={`${g.anode.metal} → ${g.anode.ion} + ${g.anode.z}e⁻`} />
        <Readout label='Cathode (reduction, +)' value={`${g.cathode.ion} + ${g.cathode.z}e⁻ → ${g.cathode.metal}`} />
        <Readout label='E°cell = E°cathode − E°anode' value={A === B ? 0 : g.E0} unit='V' />
        <Readout label='Q (reaction quotient)' value={g.Q} />
        <Readout label='Ecell (Nernst)' value={E} unit='V' strong />
        <Readout label='Voltmeter reading' value={Vterm} unit='V' strong />
        <Readout label='Current' value={I * 1000} unit='mA' />
        <Readout label='Charge passed' value={x.q} unit='C' />
        <Readout label={`${A.metal} electrode mass change`} value={x.dmL * 1000} unit='mg' />
        <Readout label={`${B.metal} electrode mass change`} value={x.dmR * 1000} unit='mg' />
        <Readout label='ΔG = −nFE' value={(-g.n * F * E) / 1000} unit='kJ/mol' />
        <Readout label='Elapsed (simulated)' value={x.t / 60} unit='min' />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'>
        <li>Electrons flow through the wire from the {g.anode.metal} anode to the {g.cathode.metal} cathode.</li>
        <li>In the salt bridge, anions move toward the anode and cations toward the cathode, keeping each solution neutral.</li>
        <li>As the cell runs, [{g.anode.ion}] rises and [{g.cathode.ion}] falls, so Q increases and the voltage drops.</li>
        {g.cathode.metal === 'Cu' && <li>The blue Cu²⁺ solution fades as copper plates onto the cathode.</li>}
      </ul>}
      liveEquations={<div className='font-mono text-[11px]'>E = E° − (RT/nF)·ln Q = {(A === B ? 0 : g.E0).toFixed(3)} − (0.025693/{g.n})·ln({g.Q.toExponential(2)})</div>}
    />
  )
}

function GalvanicScene({ A, B, cL, cR, I, leftIsAnode, bridge, dmL, dmR, V }: { A: ReturnType<typeof couple>; B: ReturnType<typeof couple>; cL: number; cR: number; I: number; leftIsAnode: boolean; bridge: boolean; dmL: number; dmR: number; V: number }) {
  const electrons = useRef<THREE.InstancedMesh>(null)
  const ions = useRef<THREE.InstancedMesh>(null)
  const m4 = useMemo(() => new THREE.Matrix4(), [])
  const phase = useRef(0)
  const ionPhase = useRef(0)
  // Wire path: up from left electrode, across the top through the voltmeter, down to the right electrode.
  const path = useMemo(() => new THREE.CatmullRomCurve3([new THREE.Vector3(-1.1, 1.0, 0), new THREE.Vector3(-1.1, 1.7, 0), new THREE.Vector3(0, 1.9, 0), new THREE.Vector3(1.1, 1.7, 0), new THREE.Vector3(1.1, 1.0, 0)]), [])
  const tube = useMemo(() => new THREE.TubeGeometry(path, 60, 0.012, 6, false), [path])
  const live = useRef({ I, leftIsAnode, bridge }); live.current = { I, leftIsAnode, bridge }
  useFrame((_, dt) => {
    const { I, leftIsAnode, bridge } = live.current
    phase.current += dt * Math.min(2, I * 40) * (leftIsAnode ? 1 : -1)
    ionPhase.current += dt * Math.min(2, I * 40)
    if (electrons.current) {
      for (let i = 0; i < 24; i++) {
        if (I > 1e-6) { const u = (((i / 24 + phase.current * 0.2) % 1) + 1) % 1; const pt = path.getPointAt(u); m4.makeTranslation(pt.x, pt.y, pt.z) } else m4.makeScale(0, 0, 0)
        electrons.current.setMatrixAt(i, m4)
      }
      electrons.current.instanceMatrix.needsUpdate = true
    }
    if (ions.current) {
      for (let i = 0; i < 20; i++) {
        const anion = i % 2 === 0
        // Anions drift toward the anode side, cations toward the cathode side.
        const anodeSide = leftIsAnode ? -1 : 1
        const u = (hash(i, 1) + ionPhase.current * 0.1) % 1
        const xpos = (u - 0.5) * 1.6 * (anion ? anodeSide : -anodeSide)
        if (bridge && I > 1e-6) m4.makeTranslation(xpos, 1.18 + Math.sin(u * Math.PI) * 0.12, (hash(i, 2) - 0.5) * 0.05); else m4.makeScale(0, 0, 0)
        ions.current.setMatrixAt(i, m4)
      }
      ions.current.instanceMatrix.needsUpdate = true
    }
  })
  const half = (c: ReturnType<typeof couple>, conc: number, x: number, dm: number, anode: boolean) => {
    const col = new THREE.Color('#e0f2fe').lerp(new THREE.Color(c.ionColour), Math.min(1, conc))
    const thick = Math.max(0.01, 0.06 + dm * 0.05)
    return (
      <group position={[x, 0, 0]}>
        <mesh position={[0, 0.45, 0]}><cylinderGeometry args={[0.45, 0.45, 0.9, 40, 1, true]} /><meshPhysicalMaterial {...glassProps} /></mesh>
        <mesh position={[0, 0.33, 0]}><cylinderGeometry args={[0.43, 0.43, 0.65, 40]} /><meshStandardMaterial color={col} transparent opacity={0.55} depthWrite={false} /></mesh>
        <mesh position={[0, 0.6, 0]} castShadow><boxGeometry args={[thick, 0.9, 0.25]} /><meshStandardMaterial color={c.metalColour} metalness={0.7} roughness={0.35} /></mesh>
        <Label position={[0, 1.15, 0.25]} always>{c.metal} {anode ? '(anode −)' : '(cathode +)'}</Label>
        <Label position={[0, 0.1, 0.5]} small>[{c.ion}] = {conc.toPrecision(3)} M</Label>
      </group>
    )
  }
  return (
    <group>
      <Bench width={4} depth={2} />
      {half(A, cL, -1.1, dmL, leftIsAnode)}
      {half(B, cR, 1.1, dmR, !leftIsAnode)}
      {bridge && <mesh position={[0, 1.0, 0]} rotation={[0, 0, 0]}><torusGeometry args={[0.85, 0.06, 12, 40, Math.PI]} /><meshPhysicalMaterial color='#fef9c3' transparent opacity={0.6} /></mesh>}
      <mesh geometry={tube}><meshStandardMaterial color='#b45309' metalness={0.6} /></mesh>
      <mesh position={[0, 1.9, 0]}><boxGeometry args={[0.5, 0.3, 0.12]} /><meshStandardMaterial color='#0f172a' /></mesh>
      <Label position={[0, 1.9, 0.1]} always>{V.toFixed(3)} V</Label>
      <instancedMesh ref={electrons} args={[undefined, undefined, 24]}><sphereGeometry args={[0.025, 8, 6]} /><meshStandardMaterial color='#facc15' emissive='#facc15' emissiveIntensity={0.6} /></instancedMesh>
      <instancedMesh ref={ions} args={[undefined, undefined, 20]}><sphereGeometry args={[0.03, 8, 6]} /><meshStandardMaterial color='#a855f7' /></instancedMesh>
      <Label position={[0, 2.15, 0]} small>e⁻ flow: {leftIsAnode ? 'left → right' : 'right → left'}</Label>
    </group>
  )
}

function Electrolysis(mp: ModeProps) {
  const { p, set, spec } = useParams()
  useTicker(8)
  const [sysId, setSysId] = useState('water')
  const sys = ELECTROLYSIS.find((x) => x.id === sysId)!
  const [warp, setWarp] = useState('60')
  const s = useRef({ q: 0, t: 0 })
  useOnReset(() => { s.current = { q: 0, t: 0 } })
  const cellR = 4 // Ω, electrolyte + contacts
  const I = Math.min(p.current, Math.max(0, (p.supplyV - sys.minVoltage) / cellR))
  useSimFrame((dt) => { const h = dt * Number(warp); s.current.q += I * h; s.current.t += h })
  const x = s.current
  const ne = x.q / F
  const cat = sys.cathode, an = sys.anode
  // Faraday: moles of product = moles of electrons / electrons per formula unit.
  const catProd = ne / cat.z
  const anProd = ne / an.z
  const catVol = cat.gas ? gasVolumeMl(catProd) : 0
  const anVol = an.gas ? gasVolumeMl(anProd) : 0
  return (
    <SimLayout
      {...mp}
      camera={{ position: [0, 1.4, 3], target: [0, 0.8, 0] }}
      scene={<ElectrolysisScene sys={sys} I={I} catVol={catVol} anVol={anVol} q={x.q} />}
      controls={<div className='space-y-3'>
        <Select label='Electrolyte' value={sysId} onChange={(v) => { setSysId(v); s.current = { q: 0, t: 0 } }} options={ELECTROLYSIS.map((e) => ({ value: e.id, label: e.name }))} />
        <Slider spec={spec('supplyV')} value={p.supplyV} onChange={(v) => set('supplyV', v)} />
        <Slider spec={spec('current')} value={p.current} onChange={(v) => set('current', v)} />
        <Segmented label='Time compression' value={warp} onChange={setWarp} options={WARP} />
        <Btn onClick={() => { s.current = { q: 0, t: 0 } }}>Empty the collection tubes</Btn>
        {p.supplyV < sys.minVoltage && <Note tone='warn'>{p.supplyV.toFixed(1)} V is below the {sys.minVoltage} V needed for this electrolysis, so no current flows.</Note>}
        <Note>{sys.note}</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Electrodes' value={sys.electrodes} />
        <Readout label='Cathode (−) reduction' value={cat.eq} />
        <Readout label='Anode (+) oxidation' value={an.eq} />
        <Readout label='Current' value={I} unit='A' strong />
        <Readout label='Time' value={x.t / 60} unit='min' />
        <Readout label='Charge Q = It' value={x.q} unit='C' />
        <Readout label='Electrons transferred' value={ne} unit='mol' />
        {cat.gas ? <Readout label={`${cat.product} at the cathode`} value={catVol} unit='mL (25 °C, 1 atm)' strong /> : <Readout label={`${cat.product} deposited on the cathode`} value={catProd * (cat.M ?? 0)} unit='g' strong />}
        {an.gas ? <Readout label={`${an.product} at the anode`} value={anVol} unit='mL (25 °C, 1 atm)' strong /> : <Readout label='Anode mass change' value={anProd * (an.M ?? 0)} unit='g' />}
        {cat.gas && an.gas && anVol > 0 && <Readout label='Volume ratio cathode : anode' value={catVol / anVol} />}
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'>
        <li>Cations move to the cathode (−) and gain electrons; anions move to the anode (+) and lose electrons.</li>
        {sys.id === 'water' && <li>Twice as much hydrogen as oxygen is collected, because 4 e⁻ give one O₂ but two H₂.</li>}
        {sys.id === 'cuso4' && <li>The cathode gains exactly the mass the anode loses.</li>}
        {sys.id === 'brine' && <li>The pale green chlorine is less than the hydrogen in the tube, because Cl₂ is somewhat soluble in water.</li>}
      </ul>}
      liveEquations={<div className='font-mono text-[11px]'>n = Q / (zF) = {x.q.toFixed(1)} / (z × 96485)</div>}
    />
  )
}

function ElectrolysisScene({ sys, I, catVol, anVol, q }: { sys: (typeof ELECTROLYSIS)[number]; I: number; catVol: number; anVol: number; q: number }) {
  const bub = useRef<THREE.InstancedMesh>(null)
  const ions = useRef<THREE.InstancedMesh>(null)
  const m4 = useMemo(() => new THREE.Matrix4(), [])
  const live = useRef(I); live.current = I
  useFrame((st) => {
    const t = st.clock.elapsedTime
    const on = live.current > 1e-6
    if (bub.current) {
      for (let i = 0; i < 60; i++) {
        const left = i % 3 !== 0 // cathode gets 2/3 of the bubbles for water
        const gas = left ? sys.cathode.gas : sys.anode.gas
        if (on && gas) m4.makeTranslation((left ? -0.45 : 0.45) + (hash(i, 1) - 0.5) * 0.08, 0.25 + ((hash(i, 2) + t * 0.6) % 1) * 0.9, (hash(i, 3) - 0.5) * 0.08)
        else m4.makeScale(0, 0, 0)
        bub.current.setMatrixAt(i, m4)
      }
      bub.current.instanceMatrix.needsUpdate = true
    }
    if (ions.current) {
      for (let i = 0; i < 30; i++) {
        const cation = i % 2 === 0
        const u = ((hash(i, 4) + t * 0.15 * (on ? 1 : 0)) % 1)
        // Cations drift to the cathode (left), anions to the anode (right).
        m4.makeTranslation(cation ? 0.4 - u * 0.8 : -0.4 + u * 0.8, 0.3 + hash(i, 5) * 0.4, (hash(i, 6) - 0.5) * 0.4)
        ions.current.setMatrixAt(i, m4)
      }
      ions.current.instanceMatrix.needsUpdate = true
    }
  })
  const tubeH = 1.1
  const gasH = (v: number) => Math.min(tubeH - 0.05, v / 60)
  const plated = sys.id === 'cuso4' ? Math.min(0.05, q / 20000) : 0
  return (
    <group>
      <Bench width={3} depth={2} />
      <mesh position={[0, 0.4, 0]}><boxGeometry args={[1.5, 0.8, 0.6]} /><meshPhysicalMaterial {...glassProps} /></mesh>
      <mesh position={[0, 0.33, 0]}><boxGeometry args={[1.46, 0.64, 0.56]} /><meshStandardMaterial color={sys.solutionColour} transparent opacity={0.5} depthWrite={false} /></mesh>
      {[-0.45, 0.45].map((x, k) => {
        const isCat = k === 0
        const prod = isCat ? sys.cathode : sys.anode
        const v = isCat ? catVol : anVol
        return (
          <group key={k} position={[x, 0, 0]}>
            <mesh position={[0, 0.35, 0]}><boxGeometry args={[0.06 + (isCat ? plated : -plated * 0.6), 0.5, 0.2]} /><meshStandardMaterial color={sys.id === 'cuso4' ? '#b45309' : '#9ca3af'} metalness={0.7} /></mesh>
            {prod.gas && <>
              <mesh position={[0, 0.25 + tubeH / 2, 0]}><cylinderGeometry args={[0.12, 0.12, tubeH, 24, 1, true]} /><meshPhysicalMaterial {...glassProps} /></mesh>
              <mesh position={[0, 0.25 + (tubeH - gasH(v)) / 2, 0]}><cylinderGeometry args={[0.11, 0.11, tubeH - gasH(v), 24]} /><meshStandardMaterial color={sys.solutionColour} transparent opacity={0.45} /></mesh>
              {v > 0.01 && <mesh position={[0, 0.25 + tubeH - gasH(v) / 2, 0]}><cylinderGeometry args={[0.11, 0.11, gasH(v), 24]} /><meshStandardMaterial color={prod.colour} transparent opacity={0.35} /></mesh>}
              <Label position={[0, 0.3 + tubeH + 0.1, 0]} measure always>{prod.product}: {v.toFixed(1)} mL</Label>
            </>}
            <Label position={[0, 0.0, 0.4]} small>{isCat ? 'Cathode (−)' : 'Anode (+)'}</Label>
          </group>
        )
      })}
      <instancedMesh ref={bub} args={[undefined, undefined, 60]}><sphereGeometry args={[0.015, 6, 5]} /><meshStandardMaterial color='#fff' /></instancedMesh>
      <instancedMesh ref={ions} args={[undefined, undefined, 30]}><sphereGeometry args={[0.02, 6, 5]} /><meshStandardMaterial color='#a855f7' transparent opacity={0.7} /></instancedMesh>
      <mesh position={[0, 1.65, 0]}><boxGeometry args={[0.5, 0.25, 0.15]} /><meshStandardMaterial color='#0f172a' /></mesh>
      <Label position={[0, 1.65, 0.1]} always>{I.toFixed(2)} A</Label>
    </group>
  )
}
