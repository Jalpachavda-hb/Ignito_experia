/**
 * Heat transfer: conduction along rods of different metals (FTCS heat equation with surface
 * losses), radiation from dark and shiny surfaces, convection in heated water, and thermal
 * equilibrium between two bodies in contact.
 */
import { useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { SimLayout } from '../../engine/Shell'
import { Graph } from '../../engine/Graph'
import { Note, Range, Readout, Segmented, Slider } from '../../engine/ui'
import { Series, substeps, useOnReset, useParams, useSim, useSimFrame, useTicker } from '../../engine/core'
import { Label } from '../../engine/three'
import { WARP3, hash } from '../scene'
import { MATERIALS, SIGMA, rodHeatFlow, rodStep, type MaterialId } from '../science/thermo'

type Mode = 'conduction' | 'radiation' | 'convection' | 'equilibrium'
const RODS: MaterialId[] = ['copper', 'aluminium', 'brass', 'iron', 'steel', 'glass']
const CELLS = 41, ROD_L = 0.3, ROD_R = 0.004
const heatColour = (T: number, lo: number, hi: number) => new THREE.Color().setHSL(0.66 * (1 - Math.max(0, Math.min(1, (T - lo) / Math.max(1, hi - lo)))), 0.85, 0.5)

export default function HeatTransfer({ initialMode }: { initialMode?: string }) {
  const [mode, setMode] = useState<Mode>((['conduction', 'radiation', 'convection', 'equilibrium'] as const).find((m) => m === initialMode) ?? 'conduction')
  const { clock } = useSim()
  const mp = { modes: [{ value: 'conduction', label: 'Conduction' }, { value: 'convection', label: 'Convection' }, { value: 'radiation', label: 'Radiation' }, { value: 'equilibrium', label: 'Thermal equilibrium' }], mode, onMode: (m: string) => { clock.reset(); setMode(m as Mode) } }
  if (mode === 'conduction') return <Conduction {...mp} />
  if (mode === 'radiation') return <Radiation {...mp} />
  if (mode === 'convection') return <Convection {...mp} />
  return <Equilibrium {...mp} />
}
type MP = { modes: { value: string; label: string }[]; mode: Mode; onMode: (m: string) => void }

function Conduction(mp: MP) {
  const { p, set, spec } = useParams()
  useTicker(6)
  const [warp, setWarp] = useState('10')
  const rods = useRef(RODS.map(() => new Float64Array(CELLS).fill(p.ambient)))
  const t = useRef(0)
  const waxMelted = useRef<number[][]>(RODS.map(() => []))
  useOnReset(() => { rods.current = RODS.map(() => new Float64Array(CELLS).fill(p.ambient)); t.current = 0; waxMelted.current = RODS.map(() => []) })
  useSimFrame((dt) => {
    const h = dt * Number(warp)
    RODS.forEach((m, i) => {
      rodStep(rods.current[i], m, ROD_L, ROD_R, p.hot, p.ambient, p.loss, h)
      // Wax beads every 5 cm melt at 60 °C.
      for (let k = 1; k <= 5; k++) { const idx = Math.round((k * 0.05 / ROD_L) * (CELLS - 1)); if (rods.current[i][idx] >= 60 && !waxMelted.current[i][k]) waxMelted.current[i][k] = t.current + h }
    })
    t.current += h
  })
  return (
    <SimLayout
      {...mp}
      camera={{ position: [0.5, 2.4, 3.2], target: [0.5, 0, 0] }}
      scene={<RodScene rods={rods} hot={p.hot} ambient={p.ambient} melted={waxMelted} />}
      graph={<Graph title='Temperature along each rod' xLabel='distance from flame (cm)' yLabel='T (°C)' series={RODS.map((m, i) => ({ label: MATERIALS[m].name, color: MATERIALS[m].colour, points: Array.from(rods.current[i], (T, k) => [(k / (CELLS - 1)) * ROD_L * 100, T] as [number, number]) }))} hlines={[{ y: 60, label: 'wax melts' }]} height={170} />}
      controls={<div className='space-y-3'>
        <Slider spec={spec('hot')} value={p.hot} onChange={(v) => set('hot', v)} />
        <Slider spec={spec('ambient')} value={p.ambient} onChange={(v) => set('ambient', v)} />
        <Slider spec={spec('loss')} value={p.loss} onChange={(v) => set('loss', v)} />
        <Segmented label='Time compression' value={warp} onChange={setWarp} options={WARP3} />
        <Note>Six rods (30 cm × 8 mm) have one end in a hot block. Wax beads every 5 cm melt at 60 °C.</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Time' value={t.current} unit='s' />
        {RODS.map((m, i) => <Readout key={m} label={`${MATERIALS[m].name} (k = ${MATERIALS[m].k} W/m·K)`} value={`${rods.current[i][Math.round((CELLS - 1) / 2)].toFixed(1)} °C mid · ${rodHeatFlow(rods.current[i], m, ROD_L, ROD_R).toFixed(2)} W in · ${waxMelted.current[i].filter(Boolean).length}/5 wax`} />)}
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>Copper conducts best: its wax beads melt first and furthest along the rod. Glass hardly conducts at all.</li><li>With surface losses, each rod settles to a steady profile that falls with distance.</li></ul>}
    />
  )
}

function RodScene({ rods, hot, ambient, melted }: { rods: React.MutableRefObject<Float64Array[]>; hot: number; ambient: number; melted: React.MutableRefObject<number[][]> }) {
  const geoms = useMemo(() => RODS.map(() => { const g = new THREE.CylinderGeometry(0.04, 0.04, 3, 8, CELLS - 1, false); g.rotateZ(Math.PI / 2); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3)); return g }), [])
  const live = useRef({ hot, ambient }); live.current = { hot, ambient }
  useFrame(() => {
    geoms.forEach((g, i) => {
      const pos = g.attributes.position as THREE.BufferAttribute, col = g.attributes.color as THREE.BufferAttribute
      const T = rods.current[i]
      for (let v = 0; v < pos.count; v++) {
        const u = (pos.getX(v) + 1.5) / 3 // 0 at the hot end (x = −1.5)
        const c = heatColour(T[Math.round(u * (CELLS - 1))], live.current.ambient, live.current.hot)
        col.setXYZ(v, c.r, c.g, c.b)
      }
      col.needsUpdate = true
    })
  })
  return <group>
    <mesh position={[-1.75, 0, 0]}><boxGeometry args={[0.5, 0.3, 1.6]} /><meshStandardMaterial color='#ea580c' emissive='#ea580c' emissiveIntensity={0.4} /></mesh>
    {RODS.map((m, i) => <group key={m} position={[0, 0, -0.6 + i * 0.24]}>
      <mesh geometry={geoms[i]}><meshStandardMaterial vertexColors /></mesh>
      {[1, 2, 3, 4, 5].map((k) => !melted.current[i][k] && <mesh key={k} position={[-1.5 + (k * 0.05 / ROD_L) * 3, -0.05, 0]}><sphereGeometry args={[0.035, 10, 8]} /><meshStandardMaterial color='#fef3c7' /></mesh>)}
      <Label position={[1.75, 0, 0]} small>{MATERIALS[m].name}</Label>
    </group>)}
    <Label position={[-1.75, 0.35, 0]} small always>{hot} °C</Label>
  </group>
}

function Radiation(mp: MP) {
  const { p, set, spec } = useParams()
  useTicker(8)
  const [lamp, setLamp] = useState(200) // W/m² absorbed irradiance at the cans
  const [warp, setWarp] = useState('10')
  const cans = [{ name: 'Matt black', eps: 0.95, colour: '#111827' }, { name: 'White', eps: 0.25, colour: '#f8fafc' }, { name: 'Shiny silver', eps: 0.05, colour: '#d1d5db' }]
  // Each can: 330 mL of water (C ≈ 1380 J/K), area 0.03 m². Absorptivity = emissivity (Kirchhoff).
  const s = useRef(cans.map(() => ({ T: p.ambient })))
  const ser = useRef(cans.map(() => new Series(800))); const t = useRef(0)
  useOnReset(() => { s.current = cans.map(() => ({ T: p.ambient })); ser.current.forEach((q) => q.clear()); t.current = 0 })
  useSimFrame((dt) => substeps(dt * Number(warp), 1, (h) => {
    cans.forEach((c, i) => {
      const x = s.current[i]
      const A = 0.03, C = 1380
      const absorbed = c.eps * lamp * A
      const emitted = c.eps * SIGMA * A * ((x.T + 273.15) ** 4 - (p.ambient + 273.15) ** 4)
      const conv = p.loss * A * (x.T - p.ambient)
      x.T += ((absorbed - emitted - conv) * h) / C
    })
    t.current += h
    if (Math.round(t.current) % 5 === 0) cans.forEach((_, i) => ser.current[i].push(t.current / 60, s.current[i].T))
  }))
  return (
    <SimLayout
      {...mp}
      camera={{ position: [0, 1.5, 4], target: [0, 0.5, 0] }}
      scene={<group>
        <mesh position={[0, 2.2, 0]}><sphereGeometry args={[0.25, 20, 14]} /><meshStandardMaterial color='#fde68a' emissive='#f59e0b' emissiveIntensity={lamp / 300} /></mesh>
        <pointLight position={[0, 2.2, 0]} intensity={lamp / 20} color='#fbbf24' />
        {cans.map((c, i) => <group key={c.name} position={[(i - 1) * 1.2, 0, 0]}>
          <mesh position={[0, 0.5, 0]}><cylinderGeometry args={[0.3, 0.3, 1, 32]} /><meshStandardMaterial color={c.colour} metalness={c.eps < 0.1 ? 1 : 0} roughness={c.eps < 0.1 ? 0.1 : 0.9} /></mesh>
          <Label position={[0, 1.2, 0]} always>{c.name}: {s.current[i].T.toFixed(1)} °C</Label>
        </group>)}
      </group>}
      graph={<Graph title='Temperature of the cans' xLabel='t (min)' yLabel='T (°C)' series={cans.map((c, i) => ({ label: c.name, color: i === 0 ? '#111827' : i === 1 ? '#94a3b8' : '#2563eb', points: ser.current[i].points.slice() }))} height={160} />}
      controls={<div className='space-y-3'>
        <Range label='Radiant heater irradiance (W/m²)' value={lamp} min={0} max={800} step={10} onChange={setLamp} />
        <Slider spec={spec('ambient')} value={p.ambient} onChange={(v) => set('ambient', v)} />
        <Slider spec={spec('loss')} value={p.loss} onChange={(v) => set('loss', v)} label='Convective loss coefficient' />
        <Segmented label='Time compression' value={warp} onChange={setWarp} options={WARP3} />
        <Note>Set the heater to 0 to compare how fast the cans cool by radiation.</Note>
      </div>}
      readouts={<div className='space-y-1.5'>{cans.map((c, i) => { const x = s.current[i]; return <Readout key={c.name} label={`${c.name} (ε = ${c.eps})`} value={`${x.T.toFixed(2)} °C · radiates ${(c.eps * SIGMA * 0.03 * ((x.T + 273.15) ** 4 - (p.ambient + 273.15) ** 4)).toFixed(2)} W net`} /> })}</div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>Matt black surfaces are the best absorbers and the best emitters; shiny surfaces are the worst at both.</li><li>Radiation needs no medium: it crosses a vacuum (P = εσA(T⁴ − T₀⁴)).</li></ul>}
    />
  )
}

function Convection(mp: MP) {
  useTicker(4)
  const [power, setPower] = useState(1)
  const { clock } = useSim()
  const N = 220
  const mesh = useRef<THREE.InstancedMesh>(null)
  const m4 = useMemo(() => new THREE.Matrix4(), [])
  const pts = useRef(Array.from({ length: N }, (_, i) => ({ x: (hash(i, 1) - 0.5) * 1.6, y: hash(i, 2) * 1.6 + 0.1, T: 0 })))
  const colour = useMemo(() => new THREE.Color(), [])
  // Conceptual convection cell: heated at the bottom-left, the warm parcels rise (buoyancy), cool at the
  // surface and sink on the far side. The flow speed scales with the heating power.
  useFrame((_, dtRaw) => {
    if (!mesh.current) return
    const dt = clock.playing ? Math.min(dtRaw, 0.05) * clock.speed : 0
    pts.current.forEach((q, i) => {
      const cx = 0, cy = 0.85
      const dx = q.x - cx, dy = q.y - cy
      const sp = 0.25 * power
      // Clockwise cell (dy, −dx): rises on the heated left side, sinks on the right.
      q.x += dy * sp * dt * 1.2; q.y += -dx * sp * dt * 1.2
      if (q.y < 0.12 && q.x < -0.2) q.T = Math.min(1, q.T + dt * power * 0.8)
      if (q.y > 1.55) q.T = Math.max(0, q.T - dt * 0.6)
      q.x = Math.max(-0.78, Math.min(0.78, q.x)); q.y = Math.max(0.08, Math.min(1.65, q.y))
      m4.makeTranslation(q.x, q.y, (hash(i, 3) - 0.5) * 0.5)
      mesh.current!.setMatrixAt(i, m4)
      colour.setHSL(0.66 * (1 - q.T), 0.85, 0.5); mesh.current!.setColorAt(i, colour)
    })
    mesh.current.instanceMatrix.needsUpdate = true
    if (mesh.current.instanceColor) mesh.current.instanceColor.needsUpdate = true
  })
  return (
    <SimLayout
      {...mp}
      camera={{ position: [0, 1, 3.2], target: [0, 0.85, 0] }}
      scene={<group>
        <mesh position={[0, 0.88, 0]}><boxGeometry args={[1.7, 1.75, 0.6]} /><meshPhysicalMaterial color='#e0f2fe' transparent opacity={0.18} /></mesh>
        <mesh position={[-0.45, -0.05, 0]}><coneGeometry args={[0.12, 0.3 * power, 16]} /><meshBasicMaterial color='#60a5fa' transparent opacity={0.7} /></mesh>
        <instancedMesh ref={mesh} args={[undefined, undefined, N]}><sphereGeometry args={[0.025, 8, 6]} /><meshStandardMaterial /></instancedMesh>
        <Label position={[-0.45, -0.3, 0]} small always>heat</Label>
      </group>}
      controls={<div className='space-y-3'>
        <Range label='Burner power (relative)' value={power} min={0.2} max={3} step={0.1} onChange={setPower} />
        <Note>This is a conceptual flow model: the direction and colour show where water is heated and cooled, not a solved fluid flow.</Note>
      </div>}
      readouts={<div className='space-y-1.5'><Readout label='Circulation speed (relative)' value={power} /></div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>Heated water expands, becomes less dense and rises; cooler, denser water sinks to replace it, forming a convection current.</li><li>Convection needs a fluid; it cannot happen in a solid.</li></ul>}
    />
  )
}

function Equilibrium(mp: MP) {
  useTicker(8)
  const [mA, setMA] = useState(0.5), [mB, setMB] = useState(1)
  const [matA, setMatA] = useState<MaterialId>('copper'), [matB, setMatB] = useState<MaterialId>('aluminium')
  const [TA0, setTA0] = useState(90), [TB0, setTB0] = useState(20)
  const k = 2 // W/K contact conductance
  const s = useRef({ TA: TA0, TB: TB0, t: 0 })
  const ser = useRef({ a: new Series(800), b: new Series(800) })
  const reset = () => { s.current = { TA: TA0, TB: TB0, t: 0 }; ser.current.a.clear(); ser.current.b.clear() }
  useOnReset(reset)
  useSimFrame((dt) => substeps(dt * 10, 0.5, (h) => {
    const x = s.current, CA = mA * MATERIALS[matA].c, CB = mB * MATERIALS[matB].c
    const q = k * (x.TA - x.TB) * h
    x.TA -= q / CA; x.TB += q / CB; x.t += h
    if (Math.round(x.t / h) % 4 === 0) { ser.current.a.push(x.t, x.TA); ser.current.b.push(x.t, x.TB) }
  }))
  const x = s.current
  const CA = mA * MATERIALS[matA].c, CB = mB * MATERIALS[matB].c
  const Tf = (CA * TA0 + CB * TB0) / (CA + CB)
  const opts = (Object.keys(MATERIALS) as MaterialId[]).map((m) => ({ value: m, label: MATERIALS[m].name }))
  return (
    <SimLayout
      {...mp}
      camera={{ position: [0, 1.2, 3], target: [0, 0.3, 0] }}
      scene={<group>
        <mesh position={[-0.4, 0.3, 0]}><boxGeometry args={[0.8, 0.6, 0.6]} /><meshStandardMaterial color={heatColour(x.TA, 0, 100)} /></mesh>
        <mesh position={[0.4, 0.3, 0]}><boxGeometry args={[0.8, 0.6, 0.6]} /><meshStandardMaterial color={heatColour(x.TB, 0, 100)} /></mesh>
        <Label position={[-0.4, 0.8, 0]} always>{MATERIALS[matA].name} {x.TA.toFixed(1)} °C</Label>
        <Label position={[0.4, 0.8, 0]} always>{MATERIALS[matB].name} {x.TB.toFixed(1)} °C</Label>
      </group>}
      graph={<Graph title='Approach to equilibrium' xLabel='t (s)' yLabel='T (°C)' series={[{ label: 'A', color: '#dc2626', points: ser.current.a.points.slice() }, { label: 'B', color: '#2563eb', points: ser.current.b.points.slice() }]} hlines={[{ y: Tf, label: 'Tf' }]} height={150} />}
      controls={<div className='space-y-3'>
        <Segmented label='Block A' value={matA} onChange={(v) => { setMatA(v); reset() }} options={opts.slice(0, 4)} />
        <Range label='Mass A (kg)' value={mA} min={0.1} max={3} step={0.1} onChange={setMA} />
        <Range label='Initial T A (°C)' value={TA0} min={0} max={200} step={1} onChange={(v) => { setTA0(v); s.current.TA = v }} />
        <Segmented label='Block B' value={matB} onChange={(v) => { setMatB(v); reset() }} options={opts.slice(0, 4)} />
        <Range label='Mass B (kg)' value={mB} min={0.1} max={3} step={0.1} onChange={setMB} />
        <Range label='Initial T B (°C)' value={TB0} min={0} max={200} step={1} onChange={(v) => { setTB0(v); s.current.TB = v }} />
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Final temperature Σ mcT / Σ mc' value={Tf} unit='°C' strong />
        <Readout label='Heat lost by A' value={CA * (TA0 - x.TA)} unit='J' />
        <Readout label='Heat gained by B' value={CB * (x.TB - TB0)} unit='J' />
        <Readout label='Time' value={x.t} unit='s' />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>Heat flows from hot to cold until both blocks reach the same temperature (thermal equilibrium).</li><li>The heat lost by one block equals the heat gained by the other.</li></ul>}
    />
  )
}
