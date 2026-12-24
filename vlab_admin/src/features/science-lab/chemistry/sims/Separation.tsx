/**
 * Separation techniques. Each technique is driven by its physical model:
 * filtration (head-driven flow through paper), evaporation and crystallisation (energy balance and
 * solubility), simple/fractional distillation (Rayleigh distillation with Raoult's-law stages),
 * paper chromatography (Lucas–Washburn front, Rf), separating funnel (Torricelli outflow) and
 * sublimation (iodine vapour pressure).
 */
import { useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { SimLayout } from '../../engine/Shell'
import { substeps, useOnReset, useParams, useSim, useSimFrame, useTicker } from '../../engine/core'
import { Btn, Note, Range, Readout, Segmented, Select, Slider } from '../../engine/ui'
import { Graph } from '../../engine/Graph'
import { Bench, Label, glassProps } from '../../engine/three'
import { INK_DYES, LIQUID_PAIRS, REFERENCE_DYES, WATER_M, bubblePoint, columnTop, iodineVapourKPa, mixHvap } from '../science/separation'
import { SOLUTES, solubility } from '../science/solutions'

type Tech = 'filtration' | 'evaporation' | 'crystallisation' | 'distillation' | 'chromatography' | 'funnel' | 'sublimation'
const TECHS: { value: Tech; label: string }[] = [
  { value: 'filtration', label: 'Filtration' }, { value: 'evaporation', label: 'Evaporation' }, { value: 'crystallisation', label: 'Crystallisation' },
  { value: 'distillation', label: 'Distillation (simple / fractional)' }, { value: 'chromatography', label: 'Paper chromatography' },
  { value: 'funnel', label: 'Separating funnel' }, { value: 'sublimation', label: 'Sublimation' },
]
const WARP = [{ value: '1', label: '1×' }, { value: '10', label: '10×' }, { value: '60', label: '60×' }]
const hash = (i: number, k: number) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x) }
const ML_ETOH = 58.4, ML_H2O = 18.07 // molar volumes, mL/mol

export default function Separation() {
  const [tech, setTech] = useState<Tech>('distillation')
  const { clock } = useSim()
  const pick = (t: Tech) => { clock.reset(); setTech(t) }
  const selector = <Select label='Technique' value={tech} onChange={pick} options={TECHS} />
  switch (tech) {
    case 'filtration': return <Filtration key={tech} selector={selector} />
    case 'evaporation': return <Evaporation key={tech} selector={selector} crystallise={false} />
    case 'crystallisation': return <Evaporation key={tech} selector={selector} crystallise />
    case 'distillation': return <Distillation key={tech} selector={selector} />
    case 'chromatography': return <Chromatography key={tech} selector={selector} />
    case 'funnel': return <Funnel key={tech} selector={selector} />
    case 'sublimation': return <Sublimation key={tech} selector={selector} />
  }
}

/* ───────────────────────── Filtration ───────────────────────── */
function Filtration({ selector }: { selector: React.ReactNode }) {
  useTicker(8)
  const { clock } = useSim()
  // Funnel liquid volume (mL), filtrate (mL), residue (g sand), dissolved salt carried (g).
  const s = useRef({ funnel: 0, filtrate: 0, residue: 0, salt: 0, saltIn: 0 })
  const [sand, setSand] = useState(10)
  const [saltG, setSaltG] = useState(5)
  const [clog, setClog] = useState(1)
  useOnReset(() => { s.current = { funnel: 0, filtrate: 0, residue: 0, salt: 0, saltIn: 0 } })
  useSimFrame((dt) => substeps(dt, 0.05, (h) => {
    const x = s.current
    // Flow through the paper ∝ liquid head (Darcy); the filter cake slows it as residue builds up.
    const k = 0.09 / (clog * (1 + x.residue / 15))
    const q = Math.min(x.funnel, k * x.funnel * h)
    const c = x.funnel > 0 ? x.saltIn / (x.funnel + x.filtrate) : 0
    x.funnel -= q; x.filtrate += q; x.salt = c * x.filtrate
  }))
  const pour = () => { const x = s.current; x.funnel += 50; x.residue += sand / 2; x.saltIn += saltG / 2; if (!clock.playing) clock.play() }
  const x = s.current
  return (
    <SimLayout
      camera={{ position: [1.4, 1.4, 2.4], target: [0, 0.8, 0] }}
      scene={<FiltrationScene funnel={x.funnel} filtrate={x.filtrate} residue={x.residue} />}
      controls={<div className='space-y-3'>{selector}
        <Range label='Sand in the mixture (g per 100 mL)' value={sand} min={0} max={30} step={1} onChange={setSand} />
        <Range label='Salt dissolved (g per 100 mL)' value={saltG} min={0} max={20} step={1} onChange={setSaltG} />
        <Segmented label='Filter paper grade' value={String(clog)} onChange={(v) => setClog(Number(v))} options={[{ value: '0.5', label: 'Coarse' }, { value: '1', label: 'Medium' }, { value: '2', label: 'Fine' }]} />
        <Btn tone='primary' onClick={pour}>Pour 50 mL of mixture</Btn>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Liquid in funnel' value={x.funnel} unit='mL' />
        <Readout label='Filtrate collected' value={x.filtrate} unit='mL' strong />
        <Readout label='Residue (sand) on paper' value={x.residue} unit='g' strong />
        <Readout label='Salt in the filtrate' value={x.salt} unit='g' hint='Dissolved solids pass through the paper' />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>Insoluble sand stays on the paper as the residue; the clear filtrate still contains the dissolved salt.</li><li>Flow slows as the liquid level falls and as the filter cake thickens.</li></ul>}
    />
  )
}

function FiltrationScene({ funnel, filtrate, residue }: { funnel: number; filtrate: number; residue: number }) {
  const drip = useRef<THREE.Mesh>(null)
  useFrame((st) => { if (drip.current) { drip.current.visible = funnel > 0.5; drip.current.position.y = 0.95 - ((st.clock.elapsedTime * 1.5) % 1) * 0.45 } })
  const fh = Math.min(0.45, Math.cbrt(funnel / 100) * 0.4)
  return (
    <group>
      <Bench width={3} depth={2} />
      <mesh position={[0, 0.4, 0]}><cylinderGeometry args={[0.35, 0.35, 0.8, 32, 1, true]} /><meshPhysicalMaterial {...glassProps} /></mesh>
      <mesh position={[0, Math.min(0.75, filtrate / 400) / 2 + 0.01, 0]}><cylinderGeometry args={[0.33, 0.33, Math.max(0.001, Math.min(0.75, filtrate / 400)), 32]} /><meshStandardMaterial color='#dbeafe' transparent opacity={0.55} depthWrite={false} /></mesh>
      <mesh position={[0, 1.35, 0]} rotation={[Math.PI, 0, 0]}><coneGeometry args={[0.45, 0.55, 32, 1, true]} /><meshPhysicalMaterial {...glassProps} /></mesh>
      <mesh position={[0, 1.36, 0]} rotation={[Math.PI, 0, 0]}><coneGeometry args={[0.43, 0.52, 32, 1, true]} /><meshStandardMaterial color='#f8fafc' side={THREE.DoubleSide} transparent opacity={0.9} /></mesh>
      {funnel > 0.1 && <mesh position={[0, 1.1 + fh / 2, 0]} rotation={[Math.PI, 0, 0]}><coneGeometry args={[0.1 + fh * 0.75, fh, 32]} /><meshStandardMaterial color='#a8a29e' transparent opacity={0.6} /></mesh>}
      {residue > 0 && <mesh position={[0, 1.12, 0]} rotation={[Math.PI, 0, 0]}><coneGeometry args={[0.06 + Math.min(0.2, residue / 80), Math.min(0.25, residue / 60) + 0.02, 24]} /><meshStandardMaterial color='#a16207' roughness={1} /></mesh>}
      <mesh position={[0, 0.95, 0]}><cylinderGeometry args={[0.03, 0.03, 0.35, 12]} /><meshPhysicalMaterial {...glassProps} /></mesh>
      <mesh ref={drip} position={[0, 0.8, 0]}><sphereGeometry args={[0.02, 8, 6]} /><meshStandardMaterial color='#bfdbfe' /></mesh>
      <Label position={[0.6, 1.4, 0]} small>Residue</Label>
      <Label position={[0.6, 0.3, 0]} small>Filtrate</Label>
    </group>
  )
}

/* ─────────────────── Evaporation / crystallisation ─────────────────── */
function Evaporation({ selector, crystallise }: { selector: React.ReactNode; crystallise: boolean }) {
  const { p, set, spec } = useParams()
  useTicker(8)
  const [soluteId, setSoluteId] = useState(crystallise ? 'KNO3' : 'NaCl')
  const sol = SOLUTES.find((x) => x.id === soluteId)!
  const [warp, setWarp] = useState('10')
  const [cooling, setCooling] = useState(false)
  const init = () => ({ T: 20, water: 100, solute: crystallise ? 40 : 20, crystals: 0 })
  const s = useRef(init())
  useOnReset(() => { s.current = init(); setCooling(false) })
  useSimFrame((dt) => substeps(dt * Number(warp), 0.2, (h) => {
    const x = s.current
    const heat = cooling ? 0 : p.heat
    const C = x.water * 4.18 + 200 // J/K including basin
    const loss = (cooling ? 1.2 : 0.4) * (x.T - 20)
    if (x.T >= 100 && heat > 0 && x.water > 0) {
      // At the boiling point the surplus power evaporates water (L = 2257 J/g).
      const evap = Math.min(x.water, ((heat - loss) * h) / 2257)
      x.water -= Math.max(0, evap)
    } else x.T += ((heat - loss) * h) / C
    x.T = Math.max(20, Math.min(100, x.T))
    const cap = (solubility(sol, x.T) * x.water) / 100
    const total = x.solute + x.crystals
    const dissolved = Math.min(total, cap)
    x.crystals = total - dissolved; x.solute = dissolved
  }))
  const x = s.current
  const conc = x.water > 0 ? (x.solute / x.water) * 100 : 0
  return (
    <SimLayout
      camera={{ position: [1.2, 1.3, 2], target: [0, 0.4, 0] }}
      scene={<BasinScene water={x.water} crystals={x.crystals} T={x.T} colour={sol.solution} crystal={sol.crystal} heating={!cooling && p.heat > 0} />}
      controls={<div className='space-y-3'>{selector}
        <Select label='Dissolved solid' value={soluteId} onChange={(v) => { setSoluteId(v); s.current = init() }} options={SOLUTES.filter((q) => q.id !== 'sucrose').map((q) => ({ value: q.id, label: q.name }))} />
        <Slider spec={spec('heat')} value={p.heat} onChange={(v) => set('heat', v)} />
        {crystallise && <Btn tone={cooling ? 'primary' : 'default'} onClick={() => setCooling((c) => !c)}>{cooling ? 'Cooling: leave to cool (on)' : 'Stop heating and leave to cool'}</Btn>}
        <Segmented label='Time compression' value={warp} onChange={setWarp} options={WARP} />
        {!crystallise && x.water < 5 && <Note tone='warn'>Almost dry: in a real basin the solid now spits. Stop heating and let the last water evaporate slowly.</Note>}
        {crystallise && <Note>Heat to the crystallisation point (the first crystals appear at the edge), then stop heating and let it cool: the solubility falls and crystals grow.</Note>}
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Temperature' value={x.T} unit='°C' strong />
        <Readout label='Water remaining' value={x.water} unit='g' />
        <Readout label='Dissolved solid' value={x.solute} unit='g' />
        <Readout label='Crystals' value={x.crystals} unit='g' strong />
        <Readout label='Concentration' value={conc} unit='g / 100 g water' />
        <Readout label={`Solubility at ${x.T.toFixed(0)} °C`} value={solubility(sol, x.T)} unit='g / 100 g water' />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'>
        {x.T < 100 && !cooling && <li>The solution is warming; evaporation becomes rapid at the boiling point.</li>}
        {x.crystals > 0.01 && <li>The solution is saturated and crystals of {sol.name.toLowerCase()} are forming.</li>}
        {crystallise && cooling && <li>As it cools, the solubility falls, so more solute crystallises out of solution.</li>}
      </ul>}
    />
  )
}

function BasinScene({ water, crystals, T, colour, crystal, heating }: { water: number; crystals: number; T: number; colour: string; crystal: string; heating: boolean }) {
  const steam = useRef<THREE.InstancedMesh>(null)
  const m4 = useMemo(() => new THREE.Matrix4(), [])
  useFrame((st) => {
    if (!steam.current) return
    const on = T > 70 && water > 0
    for (let i = 0; i < 50; i++) {
      if (on) m4.makeTranslation((hash(i, 1) - 0.5) * 0.6, 0.35 + ((hash(i, 2) + st.clock.elapsedTime * 0.3) % 1) * 0.8, (hash(i, 3) - 0.5) * 0.6); else m4.makeScale(0, 0, 0)
      steam.current.setMatrixAt(i, m4)
    }
    steam.current.instanceMatrix.needsUpdate = true
  })
  const depth = Math.max(0, Math.min(0.12, water / 800))
  return (
    <group>
      <Bench width={3} depth={2} y={-0.5} />
      {heating && <mesh position={[0, -0.15, 0]}><coneGeometry args={[0.1, 0.3, 16]} /><meshBasicMaterial color='#60a5fa' transparent opacity={0.7} /></mesh>}
      <mesh position={[0, -0.3, 0]}><cylinderGeometry args={[0.07, 0.12, 0.4, 16]} /><meshStandardMaterial color='#475569' /></mesh>
      <mesh position={[0, 0.06, 0]}><torusGeometry args={[0.5, 0.012, 6, 40]} /><meshStandardMaterial color='#64748b' /></mesh>
      <mesh position={[0, 0.15, 0]} rotation={[Math.PI, 0, 0]}><sphereGeometry args={[0.5, 40, 16, 0, Math.PI * 2, 0, Math.PI / 3]} /><meshStandardMaterial color='#f5f5f4' side={THREE.DoubleSide} /></mesh>
      {depth > 0.001 && <mesh position={[0, -0.22 + depth + 0.02, 0]}><cylinderGeometry args={[0.2 + depth * 2.2, 0.18, depth * 0.8, 32]} /><meshStandardMaterial color={colour} transparent opacity={0.6} /></mesh>}
      {Array.from({ length: Math.min(60, Math.round(crystals * 2)) }, (_, i) => <mesh key={i} position={[(hash(i, 4) - 0.5) * 0.5, -0.17 + hash(i, 5) * 0.03, (hash(i, 6) - 0.5) * 0.5]} rotation={[hash(i, 7), hash(i, 8), 0]}><boxGeometry args={[0.03, 0.03, 0.03]} /><meshStandardMaterial color={crystal} /></mesh>)}
      <instancedMesh ref={steam} args={[undefined, undefined, 50]}><sphereGeometry args={[0.03, 6, 5]} /><meshStandardMaterial color='#e2e8f0' transparent opacity={0.4} /></instancedMesh>
      <Label position={[0, 0.6, 0]} measure>{T.toFixed(0)} °C</Label>
    </group>
  )
}

/* ─────────────────── Distillation ─────────────────── */
function Distillation({ selector }: { selector: React.ReactNode }) {
  const { p, set, spec } = useParams()
  useTicker(8)
  const [vol, setVol] = useState(30) // % v/v ethanol in the pot
  const [plates, setPlates] = useState(1)
  const [warp, setWarp] = useState('10')
  const init = (v = vol) => {
    const ne = (100 * v / 100) / ML_ETOH, nw = (100 * (1 - v / 100)) / ML_H2O
    return { T: 20, ne, nw, de: 0, dw: 0, trace: [] as [number, number][] }
  }
  const s = useRef(init())
  useOnReset(() => { s.current = init() })
  useSimFrame((dt) => substeps(dt * Number(warp), 0.2, (h) => {
    const x = s.current
    const N = x.ne + x.nw
    if (N < 0.05) return
    const xe = x.ne / N
    const Tb = bubblePoint(xe)
    const loss = 0.6 * (x.T - 20)
    if (x.T < Tb - 0.01) {
      const C = x.ne * 112 + x.nw * 75.3 + 150 // J/K
      x.T = Math.min(Tb, x.T + ((p.heat - loss) * h) / C)
      return
    }
    x.T = Tb
    // Boil-up at the bubble point: moles vaporised = surplus power / molar ΔHvap; distillate y from the column.
    const dn = Math.max(0, ((p.heat - loss) * h) / (mixHvap(xe) * 1000))
    const y = columnTop(xe, plates)
    const take = Math.min(dn, N - 0.04)
    const de = Math.min(x.ne, take * y), dw = Math.min(x.nw, take * (1 - y))
    x.ne -= de; x.nw -= dw; x.de += de; x.dw += dw
    const dv = x.de * ML_ETOH + x.dw * ML_H2O
    const topT = bubblePoint(plates > 1 ? columnTop(xe, plates - 1) : xe)
    const tr = x.trace
    if (!tr.length || dv - tr[tr.length - 1][0] > 0.5) tr.push([dv, topT])
  }))
  const x = s.current
  const N = x.ne + x.nw
  const xe = N > 0 ? x.ne / N : 0
  const boiling = x.T >= bubblePoint(xe) - 0.05 && p.heat > 0
  const distV = x.de * ML_ETOH + x.dw * ML_H2O
  const distPct = distV > 0 ? (x.de * ML_ETOH * 100) / distV : 0
  const potV = x.ne * ML_ETOH + x.nw * ML_H2O
  const yTop = columnTop(xe, plates)
  return (
    <SimLayout
      camera={{ position: [0.8, 1.4, 3.4], target: [0.6, 0.8, 0] }}
      scene={<DistillScene potV={potV} distV={distV} boiling={boiling} plates={plates} T={x.T} />}
      graph={<Graph title='Vapour temperature at the still head' xLabel='Distillate collected (mL)' yLabel='T (°C)' series={[{ label: 'T', color: '#dc2626', points: x.trace.slice() }]} hlines={[{ y: 78.4, label: 'ethanol bp' }, { y: 100, label: 'water bp' }]} yDomain={[70, 102]} height={160} legend={false} />}
      controls={<div className='space-y-3'>{selector}
        <Range label='Starting mixture: ethanol (% v/v)' value={vol} min={5} max={90} step={1} onChange={(v) => { setVol(v); s.current = init(v) }} />
        <Segmented label='Apparatus' value={plates === 1 ? 'simple' : 'fractional'} onChange={(v) => setPlates(v === 'simple' ? 1 : 5)} options={[{ value: 'simple', label: 'Simple' }, { value: 'fractional', label: 'Fractional column' }]} />
        {plates > 1 && <Range label='Column theoretical plates' value={plates} min={2} max={12} step={1} onChange={setPlates} />}
        <Slider spec={spec('heat')} value={p.heat} onChange={(v) => set('heat', v)} />
        <Segmented label='Time compression' value={warp} onChange={setWarp} options={WARP} />
        {potV < 15 && <Note tone='warn'>Nearly dry: never distil to dryness. Stop heating.</Note>}
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Pot temperature' value={x.T} unit='°C' strong />
        <Readout label='Pot: ethanol mole fraction' value={xe} digits={3} />
        <Readout label='Pot volume' value={potV} unit='mL' />
        <Readout label='Vapour at the column top: ethanol mole fraction' value={yTop} digits={3} />
        <Readout label='Distillate volume' value={distV} unit='mL' strong />
        <Readout label='Distillate: ethanol' value={distPct} unit='% v/v' strong />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'>
        {!boiling && <li>The mixture is heating up and has not yet reached its bubble point.</li>}
        {boiling && <li>Boiling at {x.T.toFixed(1)} °C, which lies between the boiling points of ethanol (78 °C) and water (100 °C).</li>}
        <li>{plates > 1 ? 'Each plate re-vaporises the condensate, so the column-top vapour is much richer in ethanol.' : 'A single vaporisation gives only partial enrichment.'}</li>
        <li>As ethanol is removed, the pot gets richer in water and its temperature rises.</li>
      </ul>}
    />
  )
}

function DistillScene({ potV, distV, boiling, plates, T }: { potV: number; distV: number; boiling: boolean; plates: number; T: number }) {
  const bub = useRef<THREE.InstancedMesh>(null)
  const drip = useRef<THREE.Mesh>(null)
  const m4 = useMemo(() => new THREE.Matrix4(), [])
  useFrame((st) => {
    const t = st.clock.elapsedTime
    if (bub.current) { for (let i = 0; i < 40; i++) { if (boiling) m4.makeTranslation((hash(i, 1) - 0.5) * 0.4, 0.15 + ((hash(i, 2) + t) % 1) * 0.25, (hash(i, 3) - 0.5) * 0.4); else m4.makeScale(0, 0, 0); bub.current.setMatrixAt(i, m4) } bub.current.instanceMatrix.needsUpdate = true }
    if (drip.current) { drip.current.visible = boiling; drip.current.position.y = 0.75 - ((t * 1.2) % 1) * 0.35 }
  })
  const lvl = Math.max(0, potV / 100)
  const colH = plates > 1 ? 0.9 : 0.35
  return (
    <group>
      <Bench width={4} depth={2} y={-0.4} />
      <mesh position={[0, -0.2, 0]}><cylinderGeometry args={[0.32, 0.32, 0.25, 32]} /><meshStandardMaterial color={boiling ? '#ea580c' : '#78716c'} emissive='#ea580c' emissiveIntensity={boiling ? 0.25 : 0} /></mesh>
      <mesh position={[0, 0.25, 0]}><sphereGeometry args={[0.3, 32, 24]} /><meshPhysicalMaterial {...glassProps} /></mesh>
      {lvl > 0.01 && <mesh position={[0, 0.25 - 0.3 + lvl * 0.25, 0]}><sphereGeometry args={[0.28, 24, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2]} /><meshStandardMaterial color='#dbeafe' transparent opacity={0.6} /></mesh>}
      <instancedMesh ref={bub} args={[undefined, undefined, 40]}><sphereGeometry args={[0.015, 6, 5]} /><meshStandardMaterial color='#fff' /></instancedMesh>
      <mesh position={[0, 0.55 + colH / 2, 0]}><cylinderGeometry args={[0.06, 0.06, colH, 16, 1, true]} /><meshPhysicalMaterial {...glassProps} opacity={0.4} /></mesh>
      {plates > 1 && Array.from({ length: plates }, (_, i) => <mesh key={i} position={[0, 0.6 + (i + 0.5) * (colH / plates), 0]}><torusGeometry args={[0.05, 0.008, 6, 16]} /><meshStandardMaterial color='#94a3b8' /></mesh>)}
      <group position={[0, 0.55 + colH, 0]}>
        <mesh position={[0.65, -0.25, 0]} rotation={[0, 0, -1.2]}><cylinderGeometry args={[0.07, 0.07, 1.4, 16]} /><meshPhysicalMaterial color='#bae6fd' transparent opacity={0.35} /></mesh>
        <mesh position={[0.65, -0.25, 0]} rotation={[0, 0, -1.2]}><cylinderGeometry args={[0.025, 0.025, 1.45, 8]} /><meshPhysicalMaterial {...glassProps} opacity={0.6} /></mesh>
        <Label position={[0.1, 0.15, 0]} measure always>{T.toFixed(1)} °C</Label>
        <Label position={[0.7, 0.05, 0]} small>Condenser (cold water)</Label>
      </group>
      <group position={[1.35, -0.4, 0]}>
        <mesh position={[0, 0.3, 0]}><cylinderGeometry args={[0.18, 0.18, 0.6, 24, 1, true]} /><meshPhysicalMaterial {...glassProps} /></mesh>
        {distV > 0.1 && <mesh position={[0, Math.min(0.55, distV / 120) / 2 + 0.01, 0]}><cylinderGeometry args={[0.17, 0.17, Math.min(0.55, distV / 120), 24]} /><meshStandardMaterial color='#e0f2fe' transparent opacity={0.6} /></mesh>}
        <mesh ref={drip} position={[0, 0.7, 0]}><sphereGeometry args={[0.015, 6, 5]} /><meshStandardMaterial color='#bfdbfe' /></mesh>
        <Label position={[0, 0.8, 0]} small>Distillate</Label>
      </group>
    </group>
  )
}

/* ─────────────────── Chromatography ─────────────────── */
function Chromatography({ selector }: { selector: React.ReactNode }) {
  useTicker(10)
  const { clock } = useSim()
  // Lucas–Washburn: front height h = √(D·t); D chosen so the front reaches 8 cm in about 3 minutes.
  const D = 0.36 // cm²/s
  const front = useRef(0)
  const [stopped, setStopped] = useState(false)
  useOnReset(() => { front.current = 0; setStopped(false) })
  useSimFrame((dt) => { if (!stopped && front.current < 9) front.current = Math.min(9, Math.sqrt(front.current ** 2 + D * dt)) })
  const f = front.current
  const samples = [{ name: 'Black ink', dyes: INK_DYES }, ...REFERENCE_DYES.map((r) => ({ name: r.name, dyes: [r] }))]
  return (
    <SimLayout
      camera={{ position: [0, 0.8, 2.2], target: [0, 0.6, 0] }}
      scene={<ChromScene front={f} samples={samples} />}
      controls={<div className='space-y-3'>{selector}
        <Note>The paper starts with the pencil baseline just above the solvent. Press Play to let the solvent rise, then stop it before it reaches the top.</Note>
        <Btn tone='primary' disabled={stopped || f === 0} onClick={() => { setStopped(true); clock.pause() }}>Remove paper and mark the solvent front</Btn>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Solvent front above baseline' value={f} unit='cm' strong />
        {samples.map((s) => s.dyes.map((d) => <Readout key={s.name + d.name} label={`${s.name}: ${d.name}`} value={stopped ? `${(d.rf * f).toFixed(2)} cm → Rf ${(d.rf).toFixed(2)}` : `${(d.rf * f).toFixed(2)} cm`} />))}
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'>
        <li>The black ink separates into {INK_DYES.length} dyes. Dyes more soluble in the solvent, and less attracted to the paper, travel further.</li>
        <li>The ink's blue and yellow spots match references A and B (same Rf), which identifies them.</li>
        <li>The front slows as it climbs (h ∝ √t).</li>
      </ul>}
    />
  )
}

function ChromScene({ front, samples }: { front: number; samples: { name: string; dyes: { name: string; colour: string; rf: number }[] }[] }) {
  const S = 0.1 // scene units per cm
  const base = 0.25
  return (
    <group>
      <Bench width={2.4} depth={1.6} />
      <mesh position={[0, 0.6, 0]}><boxGeometry args={[0.9, 1.2, 0.35]} /><meshPhysicalMaterial {...glassProps} /></mesh>
      <mesh position={[0, 0.08, 0]}><boxGeometry args={[0.86, 0.14, 0.31]} /><meshStandardMaterial color='#e0f2fe' transparent opacity={0.6} /></mesh>
      <mesh position={[0, 0.62, 0]}><planeGeometry args={[0.7, 1.1]} /><meshStandardMaterial color='#fafaf9' side={THREE.DoubleSide} /></mesh>
      <mesh position={[0, 0.07 + (base + front * S) / 2, 0.001]}><planeGeometry args={[0.7, base + front * S - 0.07]} /><meshStandardMaterial color='#e0f2fe' transparent opacity={0.5} side={THREE.DoubleSide} /></mesh>
      <mesh position={[0, base, 0.002]}><planeGeometry args={[0.7, 0.004]} /><meshBasicMaterial color='#475569' /></mesh>
      {samples.map((s, i) => s.dyes.map((d) => {
        const y = base + d.rf * front * S
        const spread = 0.02 + d.rf * front * 0.004
        return <mesh key={s.name + d.name} position={[-0.22 + i * 0.22, y, 0.003]}><circleGeometry args={[spread, 20]} /><meshBasicMaterial color={d.colour} transparent opacity={0.85} /></mesh>
      }))}
      {samples.map((s, i) => <Label key={s.name} position={[-0.22 + i * 0.22, 0.13, 0.05]} small>{s.name.replace('Reference ', 'Ref ')}</Label>)}
      <Label position={[0.5, base + front * S, 0]} measure>front {front.toFixed(2)} cm</Label>
    </group>
  )
}

/* ─────────────────── Separating funnel ─────────────────── */
function Funnel({ selector }: { selector: React.ReactNode }) {
  useTicker(10)
  const [pairId, setPairId] = useState(LIQUID_PAIRS[0].id)
  const pair = LIQUID_PAIRS.find((x) => x.id === pairId)!
  const [open, setOpen] = useState(false)
  const { clock } = useSim()
  const s = useRef({ bottom: 50, top: 50, outB: 0, outT: 0 })
  useOnReset(() => { s.current = { bottom: 50, top: 50, outB: 0, outT: 0 }; setOpen(false) })
  useSimFrame((dt) => {
    if (!open) return
    const x = s.current
    const head = (x.bottom + x.top) / 100 * 0.12 // m
    const q = Math.min(x.bottom + x.top, 0.6 * Math.PI * 0.002 ** 2 * Math.sqrt(2 * 9.81 * head) * 1e6 * dt) // mL
    const fromB = Math.min(x.bottom, q)
    x.bottom -= fromB; x.outB += fromB
    const rest = q - fromB
    if (rest > 0) { const t = Math.min(x.top, rest); x.top -= t; x.outT += t }
  })
  const x = s.current
  return (
    <SimLayout
      camera={{ position: [1, 1.1, 2.2], target: [0, 0.8, 0] }}
      scene={<FunnelScene x={x} pair={pair} open={open} />}
      controls={<div className='space-y-3'>{selector}
        <Select label='Liquid pair' value={pairId} onChange={(v) => { setPairId(v); s.current = { bottom: 50, top: 50, outB: 0, outT: 0 }; setOpen(false) }} options={LIQUID_PAIRS.map((q) => ({ value: q.id, label: `${q.top.name} / ${q.bottom.name}` }))} />
        <Btn tone='primary' onClick={() => { setOpen((o) => !o); if (!clock.playing) clock.play() }}>{open ? 'Close tap' : 'Open tap'}</Btn>
        {x.bottom < 0.5 && x.outT === 0 && <Note tone='ok'>The interface has reached the tap. Close it now for a clean separation.</Note>}
        {x.outT > 0 && <Note tone='warn'>{x.outT.toFixed(1)} mL of the upper layer ({pair.top.name}) has run into the beaker: the lower fraction is contaminated.</Note>}
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label={`Upper layer: ${pair.top.name}`} value={`${x.top.toFixed(1)} mL (ρ ${pair.top.density} g/mL)`} />
        <Readout label={`Lower layer: ${pair.bottom.name}`} value={`${x.bottom.toFixed(1)} mL (ρ ${pair.bottom.density} g/mL)`} />
        <Readout label='Collected: lower liquid' value={x.outB} unit='mL' strong />
        <Readout label='Collected: upper liquid (contamination)' value={x.outT} unit='mL' />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>The denser liquid ({pair.bottom.name}) forms the lower layer and drains first.</li><li>The flow slows as the head of liquid falls (Torricelli: v = √(2gh)).</li></ul>}
    />
  )
}

function FunnelScene({ x, pair, open }: { x: { bottom: number; top: number; outB: number; outT: number }; pair: (typeof LIQUID_PAIRS)[number]; open: boolean }) {
  const r = 0.32
  const hB = (x.bottom / 100) * 0.6, hT = (x.top / 100) * 0.6
  return (
    <group>
      <Bench width={2.4} depth={1.6} />
      <mesh position={[0, 1.2, 0]}><sphereGeometry args={[r, 32, 24]} /><meshPhysicalMaterial {...glassProps} /></mesh>
      <mesh position={[0, 0.82, 0]}><cylinderGeometry args={[0.02, 0.02, 0.3, 10]} /><meshPhysicalMaterial {...glassProps} /></mesh>
      <mesh position={[0, 0.78, 0]} rotation={[0, open ? 0 : Math.PI / 2, Math.PI / 2]}><cylinderGeometry args={[0.025, 0.025, 0.14, 10]} /><meshStandardMaterial color='#0f766e' /></mesh>
      {hB > 0.002 && <mesh position={[0, 0.9 + hB / 2, 0]}><cylinderGeometry args={[r * 0.85, r * 0.4, hB, 32]} /><meshStandardMaterial color={pair.bottom.colour} transparent opacity={0.7} /></mesh>}
      {hT > 0.002 && <mesh position={[0, 0.9 + hB + hT / 2, 0]}><cylinderGeometry args={[r * 0.9, r * 0.85, hT, 32]} /><meshStandardMaterial color={pair.top.colour} transparent opacity={0.7} /></mesh>}
      {open && x.bottom + x.top > 0 && <mesh position={[0, 0.5, 0]}><cylinderGeometry args={[0.008, 0.008, 0.5, 6]} /><meshStandardMaterial color={x.bottom > 0 ? pair.bottom.colour : pair.top.colour} /></mesh>}
      <mesh position={[0, 0.2, 0]}><cylinderGeometry args={[0.2, 0.2, 0.4, 24, 1, true]} /><meshPhysicalMaterial {...glassProps} /></mesh>
      {x.outB + x.outT > 0.1 && <mesh position={[0, (x.outB + x.outT) / 300 + 0.01, 0]}><cylinderGeometry args={[0.19, 0.19, (x.outB + x.outT) / 150, 24]} /><meshStandardMaterial color={x.outT > 0 ? '#d9f99d' : pair.bottom.colour} transparent opacity={0.7} /></mesh>}
      <Label position={[0.45, 0.9 + hB, 0]} small>interface</Label>
    </group>
  )
}

/* ─────────────────── Sublimation ─────────────────── */
function Sublimation({ selector }: { selector: React.ReactNode }) {
  const { p, set, spec } = useParams({ heat: 40 })
  useTicker(8)
  const [warp, setWarp] = useState('10')
  const s = useRef({ T: 20, iodine: 2, sand: 3, deposit: 0 })
  useOnReset(() => { s.current = { T: 20, iodine: 2, sand: 3, deposit: 0 } })
  useSimFrame((dt) => substeps(dt * Number(warp), 0.2, (h) => {
    const x = s.current
    x.T += ((p.heat - 0.5 * (x.T - 20)) * h) / 60
    // Sublimation rate ∝ vapour pressure (Hertz–Knudsen); iodine melts at 113.7 °C but sublimes below it.
    const rate = Math.min(x.iodine, 0.0012 * iodineVapourKPa(x.T) * h)
    x.iodine -= rate; x.deposit += rate
  }))
  const x = s.current
  return (
    <SimLayout
      camera={{ position: [1, 1, 1.8], target: [0, 0.4, 0] }}
      scene={<SublimationScene x={x} />}
      controls={<div className='space-y-3'>{selector}
        <Note>The mixture is iodine and sand. Gentle heating makes the iodine sublime; it deposits as crystals on the cold finger and the sand is left behind.</Note>
        <Slider spec={spec('heat')} value={p.heat} onChange={(v) => set('heat', v)} />
        <Segmented label='Time compression' value={warp} onChange={setWarp} options={WARP} />
        {x.T > 113.7 && <Note tone='warn'>Above 113.7 °C iodine melts. Heat gently so that it sublimes instead.</Note>}
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Temperature' value={x.T} unit='°C' strong />
        <Readout label='Iodine vapour pressure' value={iodineVapourKPa(x.T)} unit='kPa' />
        <Readout label='Iodine left in the mixture' value={x.iodine} unit='g' />
        <Readout label='Iodine on the cold finger' value={x.deposit} unit='g' strong />
        <Readout label='Sand (does not sublime)' value={x.sand} unit='g' />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>Violet iodine vapour fills the beaker; shiny grey-black crystals deposit on the cold surface.</li></ul>}
    />
  )
}

function SublimationScene({ x }: { x: { T: number; iodine: number; sand: number; deposit: number } }) {
  const vap = Math.min(0.6, iodineVapourKPa(x.T) / 4) * (x.iodine > 0.01 ? 1 : 0.2)
  return (
    <group>
      <Bench width={2.4} depth={1.6} y={-0.3} />
      <mesh position={[0, -0.15, 0]}><cylinderGeometry args={[0.32, 0.32, 0.25, 32]} /><meshStandardMaterial color='#78716c' emissive='#ea580c' emissiveIntensity={Math.min(0.4, (x.T - 20) / 300)} /></mesh>
      <mesh position={[0, 0.3, 0]}><cylinderGeometry args={[0.3, 0.3, 0.6, 32, 1, true]} /><meshPhysicalMaterial {...glassProps} /></mesh>
      <mesh position={[0, 0.03, 0]}><cylinderGeometry args={[0.28, 0.28, 0.05, 32]} /><meshStandardMaterial color='#d6b98c' roughness={1} /></mesh>
      {Array.from({ length: Math.round(x.iodine * 15) }, (_, i) => <mesh key={i} position={[(hash(i, 1) - 0.5) * 0.4, 0.07, (hash(i, 2) - 0.5) * 0.4]}><boxGeometry args={[0.025, 0.012, 0.02]} /><meshStandardMaterial color='#334155' metalness={0.7} roughness={0.2} /></mesh>)}
      <mesh position={[0, 0.3, 0]}><cylinderGeometry args={[0.28, 0.28, 0.5, 32]} /><meshStandardMaterial color='#7e22ce' transparent opacity={vap} depthWrite={false} /></mesh>
      <mesh position={[0, 0.6, 0]}><cylinderGeometry args={[0.1, 0.1, 0.6, 24]} /><meshPhysicalMaterial color='#bae6fd' transparent opacity={0.5} /></mesh>
      {Array.from({ length: Math.round(x.deposit * 25) }, (_, i) => { const a = hash(i, 3) * Math.PI * 2; return <mesh key={i} position={[Math.cos(a) * 0.105, 0.35 + hash(i, 4) * 0.12, Math.sin(a) * 0.105]}><boxGeometry args={[0.02, 0.01, 0.02]} /><meshStandardMaterial color='#1e293b' metalness={0.8} roughness={0.2} /></mesh> })}
      <Label position={[0.3, 0.95, 0]} small>Cold finger (ice water)</Label>
      <Label position={[0.5, 0.2, 0]} measure>{x.T.toFixed(0)} °C</Label>
    </group>
  )
}

