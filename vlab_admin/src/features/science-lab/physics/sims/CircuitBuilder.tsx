/**
 * Circuit builder. Components are placed on the edges of a node grid; every frame the circuit that
 * is actually connected is solved by modified nodal analysis (Kirchhoff's laws exactly), with
 * capacitors integrated in time. Readings, bulb brightness and current flow all come from the solve.
 */
import { useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { SimLayout } from '../../engine/Shell'
import { Btn, Note, Range, Readout, cxs } from '../../engine/ui'
import { Graph } from '../../engine/Graph'
import { Series, useOnReset, useSim, useTicker } from '../../engine/core'
import { Label } from '../../engine/three'
import { solve, updateCapacitors, type CompKind, type Component, type Solution } from '../science/circuits'

const COLS = 7, ROWS = 5, SP = 1
type Tool = CompKind | 'select' | 'delete'
const TOOLS: { value: Tool; label: string }[] = [
  { value: 'select', label: 'Select' }, { value: 'wire', label: 'Wire' }, { value: 'resistor', label: 'Resistor' }, { value: 'bulb', label: 'Bulb' },
  { value: 'battery', label: 'Battery' }, { value: 'switch', label: 'Switch' }, { value: 'capacitor', label: 'Capacitor' }, { value: 'diode', label: 'Diode' },
  { value: 'ammeter', label: 'Ammeter' }, { value: 'voltmeter', label: 'Voltmeter' }, { value: 'delete', label: 'Delete' },
]
const DEFAULTS: Record<CompKind, number> = { wire: 0, resistor: 10, bulb: 12, battery: 6, switch: 0, capacitor: 0.01, ammeter: 0, voltmeter: 0, diode: 0 }
const UNIT: Partial<Record<CompKind, string>> = { resistor: 'Ω', bulb: 'Ω', battery: 'V', capacitor: 'F' }
const nodeName = (x: number, y: number) => `${x},${y}`
const nodePos = (n: string): [number, number] => { const [x, y] = n.split(',').map(Number); return [(x - (COLS - 1) / 2) * SP, (y - (ROWS - 1) / 2) * SP] }
const edgeKey = (a: string, b: string) => [a, b].sort().join('|')

let uid = 0
const mk = (kind: CompKind, a: [number, number], b: [number, number], value = DEFAULTS[kind], extra: Partial<Component> = {}): Component => ({ id: `${kind}${++uid}`, kind, a: nodeName(...a), b: nodeName(...b), value, closed: true, vc: 0, r: kind === 'battery' ? 0.1 : undefined, ...extra })
const PRESETS: Record<string, { name: string; build: () => Component[] }> = {
  series: { name: 'Series bulbs', build: () => [mk('battery', [1, 1], [1, 3], 6), mk('wire', [1, 3], [2, 3]), mk('bulb', [2, 3], [3, 3]), mk('bulb', [3, 3], [4, 3]), mk('wire', [4, 3], [5, 3]), mk('ammeter', [5, 3], [5, 2]), mk('wire', [5, 2], [5, 1]), mk('switch', [5, 1], [4, 1]), mk('wire', [4, 1], [3, 1]), mk('wire', [3, 1], [2, 1]), mk('wire', [2, 1], [1, 1])] },
  parallel: { name: 'Parallel bulbs', build: () => [mk('battery', [1, 1], [1, 3], 6), mk('wire', [1, 3], [2, 3]), mk('wire', [2, 3], [3, 3]), mk('wire', [3, 3], [4, 3]), mk('bulb', [2, 3], [2, 1]), mk('bulb', [3, 3], [3, 1]), mk('bulb', [4, 3], [4, 1]), mk('wire', [2, 1], [1, 1]), mk('wire', [3, 1], [2, 1]), mk('wire', [4, 1], [3, 1]), mk('voltmeter', [3, 4], [3, 3]), mk('wire', [3, 4], [2, 4]), mk('wire', [2, 4], [1, 4]), mk('wire', [1, 4], [1, 3])] },
  combo: { name: 'Combination (series + parallel)', build: () => [mk('battery', [0, 1], [0, 3], 12), mk('wire', [0, 3], [1, 3]), mk('resistor', [1, 3], [2, 3], 4), mk('resistor', [2, 3], [2, 1], 6), mk('resistor', [2, 3], [3, 3], 3), mk('resistor', [3, 3], [3, 1], 6), mk('wire', [3, 1], [2, 1]), mk('ammeter', [2, 1], [1, 1]), mk('wire', [1, 1], [0, 1])] },
  rc: { name: 'RC charging / discharging', build: () => [mk('battery', [1, 1], [1, 3], 9), mk('switch', [1, 3], [2, 3]), mk('resistor', [2, 3], [3, 3], 100), mk('capacitor', [3, 3], [3, 1], 0.05), mk('wire', [3, 1], [2, 1]), mk('wire', [2, 1], [1, 1]), mk('resistor', [3, 3], [4, 3], 200, { closed: true }), mk('switch', [4, 3], [4, 1], 0, { closed: false }), mk('wire', [4, 1], [3, 1]), mk('voltmeter', [3, 4], [3, 3]), mk('wire', [3, 4], [4, 4]), mk('wire', [4, 4], [5, 4]), mk('wire', [5, 4], [5, 1]), mk('wire', [5, 1], [4, 1])] },
  kirchhoff: { name: 'Two sources (Kirchhoff)', build: () => [mk('battery', [1, 1], [1, 3], 12), mk('wire', [1, 3], [2, 3]), mk('resistor', [2, 3], [3, 3], 4), mk('resistor', [3, 3], [3, 1], 8), mk('resistor', [3, 3], [4, 3], 2), mk('battery', [5, 1], [5, 3], 6), mk('wire', [4, 3], [5, 3]), mk('wire', [5, 1], [4, 1]), mk('wire', [4, 1], [3, 1]), mk('wire', [3, 1], [2, 1]), mk('wire', [2, 1], [1, 1])] },
}

export default function CircuitBuilder() {
  useTicker(8)
  const { clock } = useSim()
  const [comps, setComps] = useState<Component[]>(() => PRESETS.series.build())
  const [tool, setTool] = useState<Tool>('select')
  const [sel, setSel] = useState<string | null>(null)
  const sol = useRef<Solution | null>(null)
  const t = useRef(0)
  const capSeries = useRef(new Series(600))
  useOnReset(() => { comps.forEach((c) => { c.vc = 0 }); t.current = 0; capSeries.current.clear() })
  const byEdge = useMemo(() => new Map(comps.map((c) => [edgeKey(c.a, c.b), c])), [comps])
  const place = (a: string, b: string) => {
    const k = edgeKey(a, b), existing = byEdge.get(k)
    if (tool === 'select') { if (existing) { if (existing.kind === 'switch') { existing.closed = !existing.closed; setComps([...comps]) } setSel(existing?.id ?? null) } return }
    if (tool === 'delete') { if (existing) setComps(comps.filter((c) => c !== existing)); return }
    const c = mk(tool, a.split(',').map(Number) as [number, number], b.split(',').map(Number) as [number, number])
    setComps([...comps.filter((q) => q !== existing), c]); setSel(c.id)
  }
  const selected = comps.find((c) => c.id === sel) ?? null
  const update = (patch: Partial<Component>) => { if (!selected) return; Object.assign(selected, patch); setComps([...comps]) }
  const s = sol.current
  const bat = comps.filter((c) => c.kind === 'battery')
  const caps = comps.filter((c) => c.kind === 'capacitor')
  const kcl = useMemo(() => {
    if (!s?.ok) return 0
    const tally = new Map<string, number>()
    for (const c of comps) { const i = c.kind === 'battery' ? -(s.i[c.id] ?? 0) : s.i[c.id] ?? 0; tally.set(c.a, (tally.get(c.a) ?? 0) - i); tally.set(c.b, (tally.get(c.b) ?? 0) + i) }
    return Math.max(0, ...[...tally.values()].map(Math.abs))
  }, [s, comps])

  return (
    <SimLayout
      camera={{ position: [0, -3.2, 6.2], target: [0, 0, 0] }}
      scene={<Board comps={comps} sol={sol} t={t} capSeries={capSeries} onEdge={place} selected={sel} clockPlaying={() => clock.playing} clockDt={() => clock.dt} />}
      graph={caps.length ? <Graph title='Capacitor voltage' xLabel='t (s)' yLabel='V (V)' series={[{ label: 'Vc', color: '#9333ea', points: capSeries.current.points.slice() }]} height={130} legend={false} /> : undefined}
      controls={<div className='space-y-3'>
        <div className='grid grid-cols-3 gap-1'>{TOOLS.map((tl) => <button key={tl.value} type='button' onClick={() => setTool(tl.value)} className={cxs('rounded-md border px-1.5 py-1 text-[11px]', tool === tl.value ? 'border-teal-600 bg-teal-50 text-teal-800' : 'border-slate-200 hover:border-teal-400')}>{tl.label}</button>)}</div>
        <Note>Choose a component, then click a gap between two grid points to place it. With Select, click a part to edit it; clicking a switch toggles it.</Note>
        <div className='grid grid-cols-2 gap-1'>{Object.entries(PRESETS).map(([k, pr]) => <Btn key={k} onClick={() => { setComps(pr.build()); setSel(null); clock.reset() }}>{pr.name}</Btn>)}</div>
        <Btn tone='danger' onClick={() => { setComps([]); setSel(null) }}>Clear board</Btn>
        {selected && <div className='space-y-2 rounded-md border border-slate-200 p-2'>
          <div className='text-xs font-semibold capitalize'>{selected.kind} {selected.id}</div>
          {selected.kind === 'resistor' && <Range label='Resistance (Ω)' value={selected.value} min={1} max={1000} step={1} onChange={(v) => update({ value: v })} />}
          {selected.kind === 'bulb' && <Range label='Bulb resistance (Ω)' value={selected.value} min={2} max={100} step={1} onChange={(v) => update({ value: v })} />}
          {selected.kind === 'battery' && <><Range label='EMF (V)' value={selected.value} min={0} max={24} step={0.5} onChange={(v) => update({ value: v })} /><Range label='Internal resistance (Ω)' value={selected.r ?? 0} min={0} max={5} step={0.1} onChange={(v) => update({ r: v })} /><Btn onClick={() => update({ a: selected.b, b: selected.a })}>Reverse polarity</Btn></>}
          {selected.kind === 'capacitor' && <Range label='Capacitance (mF)' value={selected.value * 1000} min={1} max={200} step={1} onChange={(v) => update({ value: v / 1000 })} />}
          {selected.kind === 'diode' && <Btn onClick={() => update({ a: selected.b, b: selected.a })}>Reverse diode</Btn>}
          {selected.kind === 'switch' && <Btn onClick={() => update({ closed: !selected.closed })}>{selected.closed ? 'Open switch' : 'Close switch'}</Btn>}
        </div>}
      </div>}
      readouts={<div className='space-y-1.5'>
        {!s?.ok && comps.length > 0 && <Note tone='warn'>{s?.reason ?? 'Solving…'}</Note>}
        {s?.shortCircuit.length ? <Note tone='warn'>Short circuit: a battery is connected straight across a wire. The current is very large.</Note> : null}
        {selected && s?.ok && <>
          <Readout label='Voltage across' value={s.vdrop[selected.id]} unit='V' strong />
          <Readout label='Current through' value={s.i[selected.id] ?? 0} unit='A' strong />
          <Readout label='Power' value={Math.abs(s.power[selected.id] ?? 0)} unit='W' />
          {(selected.kind === 'resistor' || selected.kind === 'bulb') && <Readout label='Check V/I = R' value={Math.abs(s.i[selected.id]) > 1e-9 ? s.vdrop[selected.id] / s.i[selected.id] : null} unit='Ω' />}
        </>}
        {s?.ok && bat.map((b) => <Readout key={b.id} label={`Battery ${b.value} V delivers`} value={`${(s.i[b.id] ?? 0).toFixed(3)} A, ${(s.power[b.id] ?? 0).toFixed(2)} W`} />)}
        {s?.ok && comps.filter((c) => c.kind === 'ammeter').map((c) => <Readout key={c.id} label='Ammeter' value={Math.abs(s.i[c.id])} unit='A' strong />)}
        {s?.ok && comps.filter((c) => c.kind === 'voltmeter').map((c) => <Readout key={c.id} label='Voltmeter' value={Math.abs(s.vdrop[c.id])} unit='V' strong />)}
        {s?.ok && <Readout label='Kirchhoff current-law residual' value={kcl} unit='A' hint='Largest current imbalance at any junction (≈ 0)' />}
        {s?.ok && caps.map((c) => <Readout key={c.id} label={`Capacitor ${(c.value * 1000).toFixed(0)} mF charge Q = CV`} value={c.value * (c.vc ?? 0) * 1000} unit='mC' />)}
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>In series the same current flows through every component and the voltages add up.</li><li>In parallel every branch has the same voltage and the currents add up.</li><li>Bulb brightness follows the power P = I²R.</li></ul>}
    />
  )
}

function Board({ comps, sol, t, capSeries, onEdge, selected, clockPlaying, clockDt }: { comps: Component[]; sol: React.MutableRefObject<Solution | null>; t: React.MutableRefObject<number>; capSeries: React.MutableRefObject<Series>; onEdge: (a: string, b: string) => void; selected: string | null; clockPlaying: () => boolean; clockDt: () => number }) {
  const dots = useRef<THREE.InstancedMesh>(null)
  const phase = useRef<Record<string, number>>({})
  const m4 = useMemo(() => new THREE.Matrix4(), [])
  const bulbs = useRef<Record<string, THREE.MeshStandardMaterial | null>>({})
  const DOTS = 4
  useFrame(() => {
    const playing = clockPlaying(), dt = clockDt()
    const s = comps.length ? solve(comps, playing && dt > 0 ? dt : 1e-3) : null
    if (s && playing && dt > 0) { updateCapacitors(comps, s); t.current += dt; const c = comps.find((q) => q.kind === 'capacitor'); if (c) capSeries.current.push(t.current, c.vc ?? 0) }
    sol.current = s
    if (!dots.current) return
    comps.forEach((c, k) => {
      const I = s?.ok ? (c.kind === 'battery' ? -(s.i[c.id] ?? 0) : s.i[c.id] ?? 0) : 0
      phase.current[c.id] = ((phase.current[c.id] ?? 0) + (playing ? Math.max(-1.5, Math.min(1.5, I * 0.8)) * Math.min(dt, 0.05) * 2 : 0) + 10) % 1
      const [ax, ay] = nodePos(c.a), [bx, by] = nodePos(c.b)
      for (let j = 0; j < DOTS; j++) {
        const u = (phase.current[c.id] + j / DOTS) % 1
        if (Math.abs(I) > 1e-4 && k * DOTS + j < 400) m4.makeTranslation(ax + (bx - ax) * u, ay + (by - ay) * u, 0.12); else m4.makeScale(0, 0, 0)
        dots.current!.setMatrixAt(k * DOTS + j, m4)
      }
      const mat = bulbs.current[c.id]
      if (mat && s?.ok) { const P = Math.abs(s.power[c.id] ?? 0); mat.emissiveIntensity = Math.min(3, P / 1.5); }
    })
    for (let j = comps.length * DOTS; j < 400; j++) { m4.makeScale(0, 0, 0); dots.current.setMatrixAt(j, m4) }
    dots.current.instanceMatrix.needsUpdate = true
  })
  const edges: [string, string][] = []
  for (let x = 0; x < COLS; x++) for (let y = 0; y < ROWS; y++) { if (x < COLS - 1) edges.push([nodeName(x, y), nodeName(x + 1, y)]); if (y < ROWS - 1) edges.push([nodeName(x, y), nodeName(x, y + 1)]) }
  const s = sol.current
  return (
    <group>
      <mesh position={[0, 0, -0.05]} receiveShadow><boxGeometry args={[COLS * SP + 0.4, ROWS * SP + 0.4, 0.08]} /><meshStandardMaterial color='#f1f5f9' /></mesh>
      {Array.from({ length: COLS * ROWS }, (_, i) => { const [x, y] = nodePos(nodeName(i % COLS, Math.floor(i / COLS))); return <mesh key={i} position={[x, y, 0]}><cylinderGeometry args={[0.05, 0.05, 0.04, 12]} /><meshStandardMaterial color='#94a3b8' /></mesh> })}
      {edges.map(([a, b]) => { const [ax, ay] = nodePos(a), [bx, by] = nodePos(b); return <mesh key={a + b} position={[(ax + bx) / 2, (ay + by) / 2, 0.05]} onClick={(e) => { e.stopPropagation(); onEdge(a, b) }}><boxGeometry args={[ax === bx ? 0.25 : 0.7, ay === by ? 0.25 : 0.7, 0.05]} /><meshBasicMaterial transparent opacity={0.0} depthWrite={false} /></mesh> })}
      {comps.map((c) => <Part key={c.id} c={c} selected={selected === c.id} reading={s?.ok ? (c.kind === 'ammeter' ? `${Math.abs(s.i[c.id]).toFixed(3)} A` : c.kind === 'voltmeter' ? `${Math.abs(s.vdrop[c.id]).toFixed(2)} V` : null) : null} bulbRef={(m) => { bulbs.current[c.id] = m }} onClick={() => onEdge(c.a, c.b)} />)}
      <instancedMesh ref={dots} args={[undefined, undefined, 400]} frustumCulled={false}><sphereGeometry args={[0.035, 8, 6]} /><meshStandardMaterial color='#facc15' emissive='#facc15' emissiveIntensity={0.5} /></instancedMesh>
    </group>
  )
}

function Part({ c, selected, reading, bulbRef, onClick }: { c: Component; selected: boolean; reading: string | null; bulbRef: (m: THREE.MeshStandardMaterial | null) => void; onClick: () => void }) {
  const [ax, ay] = nodePos(c.a), [bx, by] = nodePos(c.b)
  const mid: [number, number, number] = [(ax + bx) / 2, (ay + by) / 2, 0.08]
  const ang = Math.atan2(by - ay, bx - ax)
  const wire = <mesh rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.02, 0.02, SP, 8]} /><meshStandardMaterial color='#b45309' metalness={0.6} roughness={0.3} /></mesh>
  const leads = <mesh rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.015, 0.015, SP, 8]} /><meshStandardMaterial color='#a1a1aa' metalness={0.7} /></mesh>
  let body: React.ReactNode = wire
  if (c.kind === 'resistor') body = <>{leads}<mesh rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.08, 0.08, 0.4, 16]} /><meshStandardMaterial color='#e7c99a' /></mesh></>
  if (c.kind === 'bulb') body = <>{leads}<mesh position={[0, 0, 0.12]}><sphereGeometry args={[0.16, 20, 14]} /><meshStandardMaterial ref={bulbRef} color='#fef9c3' emissive='#facc15' emissiveIntensity={0} transparent opacity={0.85} /></mesh></>
  if (c.kind === 'battery') body = <>{leads}<mesh rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.12, 0.12, 0.45, 20]} /><meshStandardMaterial color='#1e293b' /></mesh><mesh position={[-0.25, 0, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.05, 0.05, 0.06, 12]} /><meshStandardMaterial color='#dc2626' /></mesh></>
  if (c.kind === 'switch') body = <><mesh position={[-0.35, 0, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.015, 0.015, 0.3, 8]} /><meshStandardMaterial color='#a1a1aa' /></mesh><mesh position={[0.35, 0, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.015, 0.015, 0.3, 8]} /><meshStandardMaterial color='#a1a1aa' /></mesh><group position={[-0.2, 0, 0.02]} rotation={[0, c.closed ? 0 : -0.6, 0]}><mesh position={[0.2, 0, 0]} rotation={[0, 0, Math.PI / 2]}><boxGeometry args={[0.03, 0.42, 0.03]} /><meshStandardMaterial color={c.closed ? '#16a34a' : '#dc2626'} /></mesh></group></>
  if (c.kind === 'capacitor') body = <><mesh position={[-0.3, 0, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.015, 0.015, 0.4, 8]} /><meshStandardMaterial color='#a1a1aa' /></mesh><mesh position={[0.3, 0, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.015, 0.015, 0.4, 8]} /><meshStandardMaterial color='#a1a1aa' /></mesh><mesh position={[-0.06, 0, 0]}><boxGeometry args={[0.03, 0.3, 0.15]} /><meshStandardMaterial color='#9333ea' /></mesh><mesh position={[0.06, 0, 0]}><boxGeometry args={[0.03, 0.3, 0.15]} /><meshStandardMaterial color='#9333ea' /></mesh></>
  if (c.kind === 'diode') body = <>{leads}<mesh rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.07, 0.07, 0.3, 16]} /><meshStandardMaterial color='#0f172a' /></mesh><mesh position={[0.12, 0, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.072, 0.072, 0.04, 16]} /><meshStandardMaterial color='#e2e8f0' /></mesh></>
  if (c.kind === 'ammeter' || c.kind === 'voltmeter') body = <>{leads}<mesh><cylinderGeometry args={[0.2, 0.2, 0.08, 24]} /><meshStandardMaterial color={c.kind === 'ammeter' ? '#2563eb' : '#0d9488'} /></mesh></>
  return (
    <group position={mid} rotation={[0, 0, ang]} onClick={(e) => { e.stopPropagation(); onClick() }}>
      {body}
      {selected && <mesh><torusGeometry args={[0.32, 0.015, 6, 32]} /><meshBasicMaterial color='#0d9488' /></mesh>}
      {reading && <Label position={[0, 0.35, 0.1]} always small>{reading}</Label>}
      {(c.kind === 'battery' || c.kind === 'resistor' || c.kind === 'capacitor') && <Label position={[0, -0.3, 0.1]} small>{c.kind === 'capacitor' ? `${(c.value * 1000).toFixed(0)} mF` : `${c.value} ${UNIT[c.kind]}`}</Label>}
    </group>
  )
}
