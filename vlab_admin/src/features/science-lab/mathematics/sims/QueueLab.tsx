/**
 * Queuing theory: a 3D service hall driven by a discrete-event simulation (science/queue.ts). Customers arrive as
 * a genuine Poisson process, wait in a serpentine queue, are served at the counters with the model's service-time
 * distribution, and leave by the exit. In finite-capacity models arrivals that find the hall full are turned away
 * along the red path; in the finite-source model the customers come from, and return to, a calling population.
 *
 * Simulated time is in minutes. Every number on the dashboard comes from the simulation; the theory column comes
 * from the steady-state formulas, so students can watch the running averages converge.
 *
 * The hall uses raw three.js coordinates: x to the right (entrance → counters → exit), y up, z toward the viewer.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { Html, Line } from '@react-three/drei'
import * as THREE from 'three'
import { Pause, Play, RotateCcw } from 'lucide-react'
import { SimLayout } from '../../engine/Shell'
import { Graph } from '../../engine/Graph'
import { Btn, Note, Readout, Select, Slider } from '../../engine/ui'
import { useClockState, useOnReset, useParams, useSim, useSimFrame, useTicker } from '../../engine/core'
import { effective, findModel, QUEUE_MODELS, queueMetrics, QueueSimulation, type QueueEvent, type QueueModelId, type QueueParams } from '../science/queue'

type P3 = [number, number, number]
type Agent = {
  id: number
  pos: THREE.Vector3
  /** Waypoints to walk through before heading to the live target. */
  way: THREE.Vector3[]
  /** Left the system (departed or rejected): removed once its walk ends. */
  gone: boolean
  rejected: boolean
  step: number
  /** Place in the calling population (finite-source model). */
  home?: P3
}

const MAX_AGENTS = 360
const MAX_COUNTERS = 40
const QUEUE_SHOWN = 99 // 9 rows of 11 slots; longer queues are summarised by a sign
const SPAWN: P3 = [-13, 0, 3.2], DOOR: P3 = [-9, 0, 3.2], FULL: P3 = [-8.2, 0, 5.2], AWAY: P3 = [-13, 0, 6.6]
const EXIT_DOOR: P3 = [10, 0, 0.6], OUTSIDE: P3 = [13, 0, 0.6]
const DESK_X = 4.7, CUSTOMER_X = 3.8, CLERK_X = 5.55
const COLORS = { walking: '#6366f1', queue: '#f59e0b', service: '#0284c7', departed: '#16a34a', rejected: '#dc2626', idle: '#94a3b8' }

const v3 = (p: P3) => new THREE.Vector3(p[0], p[1], p[2])
const counterSpacing = (count: number) => Math.min(1.5, 15 / Math.max(1, count))
const counterZ = (s: number, count: number) => (s - (count - 1) / 2) * counterSpacing(count)
/** Serpentine queue: slot 0 is the head, next to the counters. */
function slot(i: number): P3 {
  const row = Math.floor(i / 11), col = i % 11
  const x = 2.2 - (row % 2 === 0 ? col : 10 - col) * 0.82
  return [x, 0, 3.6 - row * 0.95]
}
/** Calling population (finite-source model): a pen at the back left. */
function penSlot(i: number): P3 { return [-11.6 + (i % 5) * 0.75, 0, -3.2 - Math.floor(i / 5) * 0.75] }

export default function QueueLab({ initialMode }: { initialMode?: string }) {
  const { p, set, spec } = useParams()
  const { clock } = useSim()
  const { playing, time: clockTime } = useClockState()
  useTicker(8)
  const [modelId, setModelId] = useState<QueueModelId>(findModel(initialMode ?? 'mm1').id)
  const model = findModel(modelId)
  const params: QueueParams = { lambda: p.lambda, mu: p.mu, c: p.c, K: p.K, N: p.N, k: p.k, cv: p.cv }
  const eff = effective(model, params)
  const theory = queueMetrics(model, params)
  // simulated minutes per real second at 1× (the toolbar speed multiplies it)
  const [pace, setPace] = useState(() => Math.max(0.05, Math.min(5, Number((1.4 / Math.max(0.1, p.lambda)).toFixed(2)))))

  const [seed, setSeed] = useState(1)
  const sim = useRef<QueueSimulation | null>(null)
  if (!sim.current) sim.current = new QueueSimulation(model, params, seed)
  const agents = useRef(new Map<number, Agent>())
  const trace = useRef<{ q: [number, number][]; lq: [number, number][]; nextSample: number }>({ q: [], lq: [], nextSample: 0 })
  const restart = () => {
    const s = (Math.random() * 2 ** 31) >>> 0
    setSeed(s)
    sim.current = new QueueSimulation(model, params, s)
    agents.current.clear()
    trace.current = { q: [], lq: [], nextSample: 0 }
  }
  useOnReset(restart)
  // a new model starts a fresh run (the averages of different models must not mix)
  const lastModel = useRef(modelId)
  useEffect(() => { if (lastModel.current !== modelId) { lastModel.current = modelId; clock.reset() } }, [modelId, clock])
  // parameter changes apply to the running simulation (exponential clocks are memoryless, so this is exact)
  useEffect(() => { sim.current?.configure(model, params) }, [model, p.lambda, p.mu, p.c, p.K, p.N, p.k, p.cv]) // eslint-disable-line react-hooks/exhaustive-deps

  const events = useRef<QueueEvent[]>([])
  useSimFrame((dt) => {
    const S = sim.current!
    const ev = S.advance(dt * pace)
    if (ev.length) events.current.push(...ev)
    const T = trace.current
    if (S.time >= T.nextSample) {
      T.nextSample = S.time + Math.max(0.02, pace / 6)
      T.q.push([S.time, S.queue.length])
      T.lq.push([S.time, S.areaQ / Math.max(1e-9, S.time)])
      if (T.q.length > 600) { T.q = T.q.filter((_, i) => i % 2 === 0); T.lq = T.lq.filter((_, i) => i % 2 === 0) }
    }
  })

  const S = sim.current
  const st = S.stats()
  const fmtT = (v: number) => (Number.isFinite(v) ? `${v.toFixed(3)} min` : '—')
  const fmtN = (v: number) => (Number.isFinite(v) ? v.toFixed(3) : '—')
  const fmtP = (v: number) => (Number.isFinite(v) ? `${(100 * v).toFixed(1)} %` : '—')
  const lambdaEffSim = st.time > 0 ? (st.arrivals - st.rejected) / st.time : NaN
  const started = st.time > 0
  const unstable = !theory.stable
  const dist = st.dist
  const nMax = Math.min(40, Math.max(dist.length, theory.probs.length, 6))

  return (
    <SimLayout
      camera={{ position: [1.5, 15, 17], target: [0, 0, -0.5], maxDistance: 70 }}
      scene={<Hall sim={sim} agents={agents} events={events} model={modelId} K={eff.K} />}
      graph={<div className='grid gap-2 lg:grid-cols-2'>
        <Graph title='Queue length over time' xLabel='time (min)' yLabel='customers waiting' height={150}
          series={[{ label: 'waiting now', color: '#f59e0b', points: trace.current.q.slice() }, { label: 'running average Lq', color: '#0284c7', points: trace.current.lq.slice(), width: 2 }]}
          hlines={!unstable && Number.isFinite(theory.Lq) ? [{ y: theory.Lq, label: 'theory Lq', color: '#0f172a' }] : []} />
        <Graph title='Distribution of the number in system' xLabel='n' yLabel='P(n)' height={150}
          series={[
            { label: 'simulation (time share)', color: '#0284c7', points: Array.from({ length: nMax }, (_, n) => [n, dist[n] ?? 0] as [number, number]), dots: true },
            ...(theory.probs.length && !unstable ? [{ label: 'theory Pₙ', color: '#0f172a', dashed: true, points: Array.from({ length: Math.min(nMax, theory.probs.length) }, (_, n) => [n, theory.probs[n]] as [number, number]) }] : []),
          ]} />
      </div>}
      controls={<div className='space-y-3'>
        <Select label='Queue model (Kendall notation)' value={modelId} onChange={(v) => setModelId(v)} options={QUEUE_MODELS.map((m) => ({ value: m.id, label: `${m.kendall}: ${m.name}` }))} />
        <p className='text-[11px] leading-relaxed text-slate-600'>{model.description}</p>
        <div className='flex flex-wrap gap-1.5'>
          {!playing
            ? <Btn tone='primary' onClick={() => clock.play()}><Play className='h-3.5 w-3.5' />{clockTime === 0 && st.time === 0 ? 'Start' : 'Resume'}</Btn>
            : <Btn onClick={() => clock.pause()}><Pause className='h-3.5 w-3.5' />Pause</Btn>}
          <Btn tone='danger' onClick={() => clock.reset()}><RotateCcw className='h-3.5 w-3.5' />Reset</Btn>
        </div>
        <Slider spec={{ key: 'pace', label: 'Simulation speed', unit: 'min per s', default: 1, min: 0.05, max: 10, step: 0.05 }} value={pace} onChange={setPace} />
        <Slider spec={spec('lambda')} value={p.lambda} onChange={(v) => set('lambda', v)} label={model.finiteSource ? 'Request rate λ per idle source (/min)' : undefined} />
        <Slider spec={spec('mu')} value={p.mu} onChange={(v) => set('mu', v)} />
        {model.uses.c && <Slider spec={spec('c')} value={p.c} onChange={(v) => set('c', v)} />}
        {model.uses.K && <Slider spec={spec('K')} value={Math.max(p.K, eff.c)} onChange={(v) => set('K', v)} />}
        {model.uses.N && <Slider spec={spec('N')} value={p.N} onChange={(v) => set('N', v)} />}
        {model.uses.k && <Slider spec={spec('k')} value={p.k} onChange={(v) => set('k', v)} />}
        {model.uses.cv && <Slider spec={spec('cv')} value={p.cv} onChange={(v) => set('cv', v)} />}
        {unstable && <Note tone='warn'>ρ = {fmtN(theory.rho)} ≥ 1: arrivals outpace service, so there is no steady state and the queue grows without bound. Lower λ or raise μ{model.uses.c ? ' or c' : ''}.</Note>}
        {theory.note && <Note>{theory.note}</Note>}
        <Legend finite={model.finiteSource} blocking={Number.isFinite(eff.K)} />
      </div>}
      readouts={<div className='space-y-2'>
        <div className='grid grid-cols-3 gap-1.5 text-center'>
          <Tile label='Arrivals' value={st.arrivals} />
          <Tile label='Waiting' value={st.waiting} tone='amber' />
          <Tile label='In service' value={st.inService} tone='sky' />
          <Tile label='Departed' value={st.departed} tone='green' />
          <Tile label='Rejected' value={st.rejected} tone='red' />
          <Tile label='Time' value={`${st.time.toFixed(1)}′`} />
        </div>
        <table className='w-full text-[11px] tabular-nums'>
          <thead><tr className='text-slate-500'><th className='text-left font-medium'>Measure</th><th className='text-right font-medium'>Simulation</th><th className='text-right font-medium'>Theory</th></tr></thead>
          <tbody className='text-slate-800'>
            <Row label='Wq, mean wait in queue' sim={started ? fmtT(st.Wq) : '—'} th={unstable ? '∞' : fmtT(theory.Wq)} />
            <Row label='W, mean time in system' sim={started ? fmtT(st.W) : '—'} th={unstable ? '∞' : fmtT(theory.W)} />
            <Row label='Lq, mean queue length' sim={started ? fmtN(st.Lq) : '—'} th={unstable ? '∞' : fmtN(theory.Lq)} />
            <Row label='L, mean number in system' sim={started ? fmtN(st.L) : '—'} th={unstable ? '∞' : fmtN(theory.L)} />
            <Row label={Number.isFinite(eff.c) ? 'Utilisation per counter' : 'Mean number busy'} sim={started ? (Number.isFinite(eff.c) ? fmtP(st.utilization) : fmtN(st.meanBusy)) : '—'} th={Number.isFinite(eff.c) ? (unstable ? '100 %' : fmtP(theory.utilization)) : fmtN(theory.a)} />
            {Number.isFinite(eff.K) && <Row label='P(blocked)' sim={st.arrivals ? fmtP(st.pBlock) : '—'} th={fmtP(theory.pBlock)} />}
            <Row label='Throughput λ_eff' sim={started ? `${fmtN(lambdaEffSim)}/min` : '—'} th={unstable ? `${fmtN(eff.c * p.mu)}/min` : `${fmtN(theory.lambdaEff)}/min`} />
          </tbody>
        </table>
        <Readout label="Little's law: λ_eff·W vs L (simulation)" value={started && Number.isFinite(st.W) ? `${(lambdaEffSim * st.W).toFixed(3)} vs ${st.L.toFixed(3)}` : '—'} />
        <Readout label='Offered load a = λ/μ' value={theory.a} digits={4} />
        {Number.isFinite(theory.pWait) && theory.pWait > 0 && <Readout label='P(an arrival waits), theory' value={fmtP(theory.pWait)} />}
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'>
        <li>The queue fluctuates randomly even when ρ is small; only the long-run averages settle down to the theoretical values.</li>
        <li>As ρ approaches 1 the waiting time explodes, not linearly but like 1/(1 − ρ).</li>
        <li>Less variable service (M/D/1, M/Eₖ/1 with large k) gives shorter queues at the same load: compare with M/M/1.</li>
        <li>Little's law L = λ_eff·W holds for the simulated run as well as for the formulas.</li>
      </ul>}
    />
  )
}

function Tile({ label, value, tone }: { label: string; value: number | string; tone?: 'amber' | 'sky' | 'green' | 'red' }) {
  const c = tone === 'amber' ? 'text-amber-600' : tone === 'sky' ? 'text-sky-600' : tone === 'green' ? 'text-emerald-600' : tone === 'red' ? 'text-red-600' : 'text-slate-900'
  return <div className='rounded-md border border-slate-200 bg-white px-1 py-1.5'><div className={`text-base font-semibold tabular-nums ${c}`}>{value}</div><div className='text-[10px] text-slate-500'>{label}</div></div>
}
function Row({ label, sim, th }: { label: string; sim: string; th: string }) {
  return <tr className='border-t border-slate-100'><td className='py-0.5 pr-1 text-slate-600'>{label}</td><td className='py-0.5 text-right font-medium'>{sim}</td><td className='py-0.5 text-right text-slate-500'>{th}</td></tr>
}
function Legend({ finite, blocking }: { finite: boolean; blocking: boolean }) {
  const items: [string, string][] = [[COLORS.walking, 'entering'], [COLORS.queue, 'waiting'], [COLORS.service, 'being served'], [COLORS.departed, finite ? 'returning' : 'leaving']]
  if (blocking) items.push([COLORS.rejected, 'turned away'])
  if (finite) items.push([COLORS.idle, 'idle in population'])
  return <div className='flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-600'>{items.map(([c, l]) => <span key={l} className='inline-flex items-center gap-1'><span className='h-2.5 w-2.5 rounded-full' style={{ background: c }} />{l}</span>)}</div>
}

/* ───────── the 3D hall ───────── */

function Hall({ sim, agents, events, model, K }: { sim: React.MutableRefObject<QueueSimulation | null>; agents: React.MutableRefObject<Map<number, Agent>>; events: React.MutableRefObject<QueueEvent[]>; model: QueueModelId; K: number }) {
  const finite = findModel(model).finiteSource
  const blocking = Number.isFinite(K)
  return <group>
    <Floor finite={finite} />
    <Tag at={[-9, 2.3, 3.2]} color='#4f46e5'>Entrance</Tag>
    <Tag at={[-2, 2.2, 4.6]} color='#b45309'>Waiting area</Tag>
    <Tag at={[DESK_X, 2.6, -8]} color='#0369a1'>Counters</Tag>
    <Tag at={[EXIT_DOOR[0], 2.3, EXIT_DOOR[2]]} color='#15803d'>Exit</Tag>
    {finite && <Tag at={[-10.1, 1.8, -2.4]} color='#475569'>Calling population</Tag>}
    {blocking && <>
      <Line points={[DOOR, FULL, AWAY].map((q) => [q[0], 0.03, q[2]] as P3)} color='#ef4444' lineWidth={2} dashed dashSize={0.3} gapSize={0.2} />
      <Tag at={[FULL[0] - 1.6, 1.4, FULL[2] + 0.4]} color='#b91c1c' small>Turned away when full (K = {K})</Tag>
    </>}
    <Door at={[DOOR[0], 0, DOOR[2]]} color='#6366f1' />
    <Door at={EXIT_DOOR} color='#22c55e' />
    <FullLamp sim={sim} K={K} />
    <Counters sim={sim} />
    <Crowd sim={sim} agents={agents} events={events} />
    <QueueOverflow sim={sim} />
  </group>
}

function Tag({ at, color, small, children }: { at: P3; color: string; small?: boolean; children: React.ReactNode }) {
  return <Html position={at} center zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
    <div className={`whitespace-nowrap rounded border border-white/70 bg-white/90 px-1.5 py-0.5 font-semibold shadow-sm ${small ? 'text-[9px]' : 'text-[11px]'}`} style={{ color }}>{children}</div>
  </Html>
}

function Floor({ finite }: { finite: boolean }) {
  return <group>
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, -1]} receiveShadow><planeGeometry args={[28, 20]} /><meshStandardMaterial color='#ffffff' /></mesh>
    {/* zones painted on the floor */}
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-2, 0, -0.2]} receiveShadow><planeGeometry args={[10.4, 9.6]} /><meshStandardMaterial color='#fef3c7' transparent opacity={0.55} /></mesh>
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[DESK_X, 0.001, -0.5]} receiveShadow><planeGeometry args={[3.6, 16.5]} /><meshStandardMaterial color='#e0f2fe' transparent opacity={0.7} /></mesh>
    {finite && <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-10.1, 0.001, -5.8]} receiveShadow><planeGeometry args={[4.4, 6]} /><meshStandardMaterial color='#f1f5f9' /></mesh>}
    {/* back wall and side walls (low, so the camera can see over them) */}
    <mesh position={[0, 0.6, -11]} receiveShadow castShadow><boxGeometry args={[28, 1.2, 0.2]} /><meshStandardMaterial color='#e2e8f0' /></mesh>
    <mesh position={[-14, 0.6, -5.5]} castShadow><boxGeometry args={[0.2, 1.2, 11]} /><meshStandardMaterial color='#e2e8f0' /></mesh>
    <mesh position={[14, 0.6, -5.5]} castShadow><boxGeometry args={[0.2, 1.2, 11]} /><meshStandardMaterial color='#e2e8f0' /></mesh>
    {/* queue rails between the serpentine rows */}
    {Array.from({ length: 8 }, (_, r) => <mesh key={r} position={[-1.9, 0.45, 3.6 - r * 0.95 - 0.475]}><boxGeometry args={[8.6, 0.04, 0.04]} /><meshStandardMaterial color='#94a3b8' /></mesh>)}
  </group>
}

function Door({ at, color }: { at: P3; color: string }) {
  return <group position={at}>
    <mesh position={[0, 1.1, -0.85]} castShadow><boxGeometry args={[0.18, 2.2, 0.18]} /><meshStandardMaterial color={color} /></mesh>
    <mesh position={[0, 1.1, 0.85]} castShadow><boxGeometry args={[0.18, 2.2, 0.18]} /><meshStandardMaterial color={color} /></mesh>
    <mesh position={[0, 2.25, 0]} castShadow><boxGeometry args={[0.2, 0.18, 1.9]} /><meshStandardMaterial color={color} /></mesh>
  </group>
}

/** Red when the hall is full (arrivals are being turned away), green otherwise. */
function FullLamp({ sim, K }: { sim: React.MutableRefObject<QueueSimulation | null>; K: number }) {
  const mat = useRef<THREE.MeshStandardMaterial>(null)
  useFrame(() => {
    const S = sim.current
    if (!S || !mat.current) return
    const full = Number.isFinite(K) && S.queue.length + S.busy() >= K
    mat.current.color.set(full ? '#ef4444' : '#22c55e')
    mat.current.emissive.set(full ? '#7f1d1d' : '#14532d')
  })
  if (!Number.isFinite(K)) return null
  return <mesh position={[DOOR[0], 2.6, DOOR[2]]}><sphereGeometry args={[0.18, 16, 12]} /><meshStandardMaterial ref={mat} emissiveIntensity={0.8} /></mesh>
}

/** Desks, clerks, status lamps and service-progress bars, one instanced mesh each; the number follows the simulation. */
function Counters({ sim }: { sim: React.MutableRefObject<QueueSimulation | null> }) {
  const desk = useRef<THREE.InstancedMesh>(null), clerk = useRef<THREE.InstancedMesh>(null), head = useRef<THREE.InstancedMesh>(null)
  const lamp = useRef<THREE.InstancedMesh>(null), barBg = useRef<THREE.InstancedMesh>(null), bar = useRef<THREE.InstancedMesh>(null)
  const m = useMemo(() => new THREE.Matrix4(), [])
  const q = useMemo(() => new THREE.Quaternion(), [])
  const sc = useMemo(() => new THREE.Vector3(), [])
  const ps = useMemo(() => new THREE.Vector3(), [])
  const col = useMemo(() => new THREE.Color(), [])
  const [count, setCount] = useState(1)
  useFrame(() => {
    const S = sim.current
    if (!S) return
    const n = Math.min(MAX_COUNTERS, S.servers.length)
    if (n !== count) setCount(n)
    const { c } = effective(S.model, S.params)
    for (let s = 0; s < n; s++) {
      const z = counterZ(s, n), w = Math.min(1.05, counterSpacing(n) * 0.72)
      desk.current?.setMatrixAt(s, m.compose(ps.set(DESK_X, 0.45, z), q, sc.set(0.6, 0.9, w)))
      clerk.current?.setMatrixAt(s, m.compose(ps.set(CLERK_X, 0.55, z), q, sc.set(1, 1, 1)))
      head.current?.setMatrixAt(s, m.compose(ps.set(CLERK_X, 1.17, z), q, sc.set(1, 1, 1)))
      const id = S.servers[s]
      const busy = id !== null && id !== undefined
      const open = s < c
      lamp.current?.setMatrixAt(s, m.compose(ps.set(DESK_X, 1.05, z), q, sc.set(1, 1, 1)))
      lamp.current?.setColorAt(s, col.set(busy ? '#0ea5e9' : open ? '#22c55e' : '#cbd5e1'))
      let frac = 0
      if (busy) { const x = S.customers.get(id); if (x) frac = Math.max(0, Math.min(1, (S.time - x.serviceStart) / Math.max(1e-9, x.serviceEnd - x.serviceStart))) }
      const L = w * 0.95
      barBg.current?.setMatrixAt(s, m.compose(ps.set(DESK_X, 1.45, z), q, sc.set(1, 1, busy ? L : 0.0001)))
      bar.current?.setMatrixAt(s, m.compose(ps.set(DESK_X + 0.01, 1.45, z - L / 2 + (frac * L) / 2), q, sc.set(1, 1, Math.max(0.0001, frac * L))))
    }
    for (const r of [desk, clerk, head, lamp, barBg, bar]) if (r.current) { r.current.count = n; r.current.instanceMatrix.needsUpdate = true }
    if (lamp.current?.instanceColor) lamp.current.instanceColor.needsUpdate = true
  })
  return <group>
    <instancedMesh ref={desk} args={[undefined, undefined, MAX_COUNTERS]} castShadow receiveShadow frustumCulled={false}><boxGeometry args={[1, 1, 1]} /><meshStandardMaterial color='#f8fafc' roughness={0.6} /></instancedMesh>
    <instancedMesh ref={clerk} args={[undefined, undefined, MAX_COUNTERS]} castShadow frustumCulled={false}><capsuleGeometry args={[0.2, 0.55, 4, 10]} /><meshStandardMaterial color='#334155' /></instancedMesh>
    <instancedMesh ref={head} args={[undefined, undefined, MAX_COUNTERS]} castShadow frustumCulled={false}><sphereGeometry args={[0.16, 14, 10]} /><meshStandardMaterial color='#fcd9b6' /></instancedMesh>
    <instancedMesh ref={lamp} args={[undefined, undefined, MAX_COUNTERS]} frustumCulled={false}><sphereGeometry args={[0.1, 12, 8]} /><meshStandardMaterial color='#ffffff' emissive='#0c4a6e' emissiveIntensity={0.25} /></instancedMesh>
    <instancedMesh ref={barBg} args={[undefined, undefined, MAX_COUNTERS]} frustumCulled={false}><boxGeometry args={[0.04, 0.12, 1]} /><meshBasicMaterial color='#e2e8f0' /></instancedMesh>
    <instancedMesh ref={bar} args={[undefined, undefined, MAX_COUNTERS]} frustumCulled={false}><boxGeometry args={[0.06, 0.13, 1]} /><meshBasicMaterial color='#0284c7' /></instancedMesh>
    {count <= 14 && Array.from({ length: count }, (_, s) => <Tag key={s} at={[DESK_X + 1.2, 0.3, counterZ(s, count)]} color='#0369a1' small>{s + 1}</Tag>)}
  </group>
}

/** Every customer: an instanced body and head that walk between the positions the simulation assigns. */
function Crowd({ sim, agents, events }: { sim: React.MutableRefObject<QueueSimulation | null>; agents: React.MutableRefObject<Map<number, Agent>>; events: React.MutableRefObject<QueueEvent[]> }) {
  const body = useRef<THREE.InstancedMesh>(null), head = useRef<THREE.InstancedMesh>(null)
  const m = useMemo(() => new THREE.Matrix4(), [])
  const col = useMemo(() => new THREE.Color(), [])
  const tgt = useMemo(() => new THREE.Vector3(), [])
  const palette = useMemo(() => Object.fromEntries(Object.entries(COLORS).map(([k, v]) => [k, new THREE.Color(v)])) as Record<keyof typeof COLORS, THREE.Color>, [])
  useFrame((_, rawDt) => {
    const S = sim.current
    if (!S) return
    const dt = Math.min(rawDt, 0.05)
    const A = agents.current
    const nServers = Math.min(MAX_COUNTERS, S.servers.length)
    const counterPos = (s: number) => [CUSTOMER_X, 0, counterZ(Math.min(s, nServers - 1), nServers)] as P3
    const leaveVia = (s: number): P3[] => { const z = counterZ(Math.min(s, nServers - 1), nServers), g = counterSpacing(nServers) / 2; return [[CUSTOMER_X, 0, z + g], [6.6, 0, z + g]] }
    const create = (id: number, at: P3) => { const a: Agent = { id, pos: v3(at), way: [], gone: false, rejected: false, step: Math.random() * 6 }; A.set(id, a); return a }

    // 1. events from the simulation step: they decide the walks between places
    for (const e of events.current) {
      if (e.type === 'arrive') {
        const a = A.get(e.id)
        if (a) a.way = [v3([-9.6, 0, -1.2]), v3(DOOR)] // finite source: from the pen to the entrance
        else create(e.id, SPAWN).way = [v3(DOOR)]
      } else if (e.type === 'reject') {
        const a = A.get(e.id) ?? create(e.id, SPAWN)
        a.gone = true; a.rejected = true
        a.way = [v3(DOOR), v3(FULL), v3(AWAY)]
      } else if (e.type === 'depart') {
        const a = A.get(e.id)
        if (!a) continue
        const s = e.server ?? 0
        a.way = [v3(counterPos(s)), ...leaveVia(s).map(v3)]
        if (S.model.finiteSource) a.way.push(v3([6.6, 0, -9.6]), v3([-9.6, 0, -9.6]))
        else { a.gone = true; a.way.push(v3(EXIT_DOOR), v3(OUTSIDE)) }
      }
    }
    events.current.length = 0

    // 2. live targets from the simulation state
    const qIndex = new Map<number, number>()
    S.queue.forEach((id, i) => qIndex.set(id, i))
    let idleIdx = 0
    for (const x of S.customers.values()) {
      let a = A.get(x.id)
      if (!a) {
        if (x.state === 'idle') a = create(x.id, penSlot(idleIdx))
        else if (x.state === 'queue' || x.state === 'service') a = create(x.id, DOOR)
        else continue
      }
      if (x.state === 'idle') a.home = penSlot(idleIdx++)
    }

    // 3. move and draw
    let i = 0
    const bodyMesh = body.current, headMesh = head.current
    for (const a of A.values()) {
      const x = S.customers.get(a.id)
      let goal: P3 | null = null, color = palette.walking
      if (a.gone) color = a.rejected ? palette.rejected : palette.departed
      else if (!x) { A.delete(a.id); continue }
      else if (x.state === 'queue') { const qi = qIndex.get(a.id) ?? 0; goal = qi < QUEUE_SHOWN ? slot(qi) : slot(QUEUE_SHOWN - 1); color = a.way.length ? palette.walking : palette.queue }
      else if (x.state === 'service') { goal = counterPos(x.server); color = palette.service }
      else if (x.state === 'idle') { goal = a.home ?? penSlot(0); color = a.way.length ? palette.departed : palette.idle }
      // walk: waypoints first, then the live goal
      const next = a.way[0] ?? (goal ? tgt.set(goal[0], goal[1], goal[2]) : null)
      let moving = false
      if (next) {
        const d = a.pos.distanceTo(next)
        const stepLen = Math.min(d, Math.max(4.2 * dt, d * (1 - Math.exp(-2.5 * dt))) * (a.way.length > 2 ? 1.6 : 1))
        if (d > 1e-3) { a.pos.addScaledVector(next.clone().sub(a.pos).normalize(), stepLen); moving = stepLen > 1e-3 }
        if (a.way.length && a.pos.distanceTo(a.way[0]) < 0.08) a.way.shift()
      }
      if (a.gone && a.way.length === 0) { A.delete(a.id); continue }
      // hidden: waiting beyond the drawn rows, or over the instance budget
      const qi = x?.state === 'queue' ? qIndex.get(a.id) ?? 0 : 0
      if (qi >= QUEUE_SHOWN || i >= MAX_AGENTS || !bodyMesh || !headMesh) continue
      if (moving) a.step += dt * 11
      const bob = moving ? Math.abs(Math.sin(a.step)) * 0.07 : 0
      bodyMesh.setMatrixAt(i, m.makeTranslation(a.pos.x, 0.42 + bob, a.pos.z))
      headMesh.setMatrixAt(i, m.makeTranslation(a.pos.x, 0.93 + bob, a.pos.z))
      bodyMesh.setColorAt(i, col.copy(color))
      i++
    }
    if (bodyMesh && headMesh) {
      bodyMesh.count = i; headMesh.count = i
      bodyMesh.instanceMatrix.needsUpdate = true; headMesh.instanceMatrix.needsUpdate = true
      if (bodyMesh.instanceColor) bodyMesh.instanceColor.needsUpdate = true
    }
  })
  return <group>
    <instancedMesh ref={body} args={[undefined, undefined, MAX_AGENTS]} castShadow frustumCulled={false}><capsuleGeometry args={[0.17, 0.42, 4, 10]} /><meshStandardMaterial color='#ffffff' roughness={0.45} /></instancedMesh>
    <instancedMesh ref={head} args={[undefined, undefined, MAX_AGENTS]} castShadow frustumCulled={false}><sphereGeometry args={[0.13, 14, 10]} /><meshStandardMaterial color='#fcd9b6' roughness={0.6} /></instancedMesh>
  </group>
}

/** A sign at the end of the drawn queue when more customers are waiting than the rows can show. */
function QueueOverflow({ sim }: { sim: React.MutableRefObject<QueueSimulation | null> }) {
  const [extra, setExtra] = useState(0)
  useFrame(() => { const e = Math.max(0, (sim.current?.queue.length ?? 0) - QUEUE_SHOWN); if (e !== extra) setExtra(e) })
  if (!extra) return null
  const at = slot(QUEUE_SHOWN - 1)
  return <Tag at={[at[0], 1.6, at[2] - 0.6]} color='#b45309'>+{extra} more waiting</Tag>
}
