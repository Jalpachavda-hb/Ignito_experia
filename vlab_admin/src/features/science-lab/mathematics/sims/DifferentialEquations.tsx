/**
 * Experiment 10 (Linear Algebra): differential equations and engineering applications.
 *  • linear: x′ = Ax (+ optional forcing F cos ωt e₁) — trajectories from several seeds and the (time-dependent) vector field.
 *  • coupled: two masses joined by springs — normal modes are the eigenvectors of the stiffness matrix.
 *  • lorenz: the Lorenz system — a nonlinear trajectory, sensitive dependence on initial conditions.
 * Everything is integrated with RK4 in small sub-steps.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { SimLayout } from '../../engine/Shell'
import { Graph } from '../../engine/Graph'
import { Btn, Note, Range, Readout, Slider, Toggle } from '../../engine/ui'
import { Series, substeps, useOnReset, useParams, useSim, useSimFrame, useTicker } from '../../engine/core'
import { Spring } from '../../physics/scene'
import { Chips, COLORS, M, MathStage, MatrixInput, MLabel } from '../scene'
import { add, classifyEquilibrium, complexStr, eigen, matVec, rk4Vec, scale, type Mat3, type Vec3 } from '../science/linalg'

type Mode = 'linear' | 'coupled' | 'lorenz'
const LINEAR: { id: string; label: string; A: Mat3 }[] = [
  { id: 'spiral', label: 'Stable spiral', A: [[-0.15, -1, 0], [1, -0.15, 0], [0, 0, -0.4]] },
  { id: 'saddle', label: 'Saddle', A: [[0.6, 0, 0], [0, -0.8, 0], [0, 0, -0.3]] },
  { id: 'node', label: 'Stable node', A: [[-0.5, 0.2, 0], [0, -1, 0.3], [0, 0, -0.3]] },
  { id: 'centre', label: 'Centre (oscillation)', A: [[0, -1, 0], [1, 0, 0], [0, 0, -0.25]] },
  { id: 'unstable', label: 'Unstable spiral', A: [[0.08, -1, 0], [1, 0.08, 0], [0, 0, -0.5]] },
]
const SEED_COLORS = ['#0284c7', '#06b6d4', '#7c3aed', '#f59e0b', '#e11d48', '#16a34a', '#0ea5e9', '#a855f7']
const seeds = (): Vec3[] => Array.from({ length: 8 }, (_, i) => { const a = (i / 8) * 2 * Math.PI; return [2.6 * Math.cos(a), 2.6 * Math.sin(a), i % 2 ? 1.8 : -1.4] })

export default function DifferentialEquations() {
  const [mode, setMode] = useState<Mode>('linear')
  const modes = [{ value: 'linear', label: 'Linear x′ = Ax' }, { value: 'coupled', label: 'Coupled oscillators' }, { value: 'lorenz', label: 'Lorenz system' }]
  const props = { modes, mode, onMode: (m: string) => setMode(m as Mode) }
  return mode === 'linear' ? <LinearView {...props} /> : mode === 'coupled' ? <CoupledView {...props} /> : <LorenzView {...props} />
}
type ViewProps = { modes: { value: string; label: string }[]; mode: Mode; onMode: (m: string) => void }

/* ───────── trails ───────── */
type Trails = { pts: Vec3[][]; max: number }
const pushTrail = (tr: Trails, i: number, p: Vec3) => { const a = tr.pts[i]; a.push(p); if (a.length > tr.max) a.splice(0, a.length - tr.max) }
/** One line per seed, rebuilt every frame from the trail buffers (math coordinates × `k`, plus `shift`). */
function TrailLines({ trails, colors, k = 1, shift = [0, 0, 0] }: { trails: React.MutableRefObject<Trails>; colors: string[]; k?: number; shift?: Vec3 }) {
  const key = colors.join('|')
  const lines = useMemo(() => key.split('|').map((c) => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(trails.current.max * 3), 3))
    return new THREE.Line(g, new THREE.LineBasicMaterial({ color: c }))
  }), [key, trails])
  useEffect(() => () => lines.forEach((l) => { l.geometry.dispose(); (l.material as THREE.Material).dispose() }), [lines])
  useFrame(() => {
    lines.forEach((l, i) => {
      const pts = trails.current.pts[i] ?? []
      const arr = l.geometry.attributes.position.array as Float32Array
      pts.forEach((p, j) => { const t = M([p[0] * k + shift[0], p[1] * k + shift[1], p[2] * k + shift[2]]); arr[j * 3] = t[0]; arr[j * 3 + 1] = t[1]; arr[j * 3 + 2] = t[2] })
      l.geometry.attributes.position.needsUpdate = true
      l.geometry.setDrawRange(0, pts.length)
      l.geometry.computeBoundingSphere()
    })
  })
  return <>{lines.map((l, i) => <primitive key={i} object={l} />)}</>
}
/** Heads of the trajectories. */
function Heads({ state, colors, k = 1, shift = [0, 0, 0], r = 0.09 }: { state: React.MutableRefObject<Vec3[]>; colors: string[]; k?: number; shift?: Vec3; r?: number }) {
  const refs = useRef<(THREE.Mesh | null)[]>([])
  useFrame(() => state.current.forEach((p, i) => refs.current[i]?.position.set(...M([p[0] * k + shift[0], p[1] * k + shift[1], p[2] * k + shift[2]]))))
  return <>{colors.map((c, i) => <mesh key={i} ref={(el) => { refs.current[i] = el }}><sphereGeometry args={[r, 16, 12]} /><meshStandardMaterial color={c} emissive={c} emissiveIntensity={0.3} /></mesh>)}</>
}

/* ───────── linear systems ───────── */
function LinearView(props: ViewProps) {
  useTicker(8)
  const { clock } = useSim()
  const [A, setA] = useState<Mat3>(LINEAR[0].A)
  const [preset, setPreset] = useState('spiral')
  const [forcing, setForcing] = useState(false)
  const [F, setF] = useState(0.8)
  const [w, setW] = useState(1.3)
  const state = useRef<Vec3[]>(seeds())
  const trails = useRef<Trails>({ pts: seeds().map(() => []), max: 500 })
  const time = useRef(0)
  const reset = () => { state.current = seeds(); trails.current = { pts: seeds().map(() => []), max: 500 }; time.current = 0 }
  useOnReset(reset)
  const f = (x: Vec3, t: number): Vec3 => add(matVec(A, x), forcing ? [F * Math.cos(w * t), 0, 0] : [0, 0, 0])
  useSimFrame((dt) => substeps(dt, 0.005, (h) => {
    state.current = state.current.map((x) => {
      const y = rk4Vec(f, x, time.current, h)
      // keep escaping trajectories bounded on screen
      return y.map((v) => Math.max(-40, Math.min(40, v))) as Vec3
    })
    time.current += h
    if (Math.round(time.current / h) % 4 === 0) state.current.forEach((x, i) => pushTrail(trails.current, i, x))
  }))
  const eig = useMemo(() => eigen(A), [A])
  return (
    <SimLayout {...props}
      camera={{ position: [7, 6, 8], target: [0, 0.3, 0], maxDistance: 50 }}
      scene={<group>
        <MathStage size={4} ticks={false} />
        <Field getF={(x) => f(x, time.current)} />
        <TrailLines trails={trails} colors={SEED_COLORS} />
        <Heads state={state} colors={SEED_COLORS} />
        {eig.filter((e) => Math.abs(e.value.im) < 1e-9).flatMap((e, i) => e.vectors.map((v, k) => <MLabel key={`${i}${k}`} at={scale(v, 3.4)} small color={COLORS.ink}>λ = {complexStr(e.value, 2)}</MLabel>))}
      </group>}
      controls={<div className='space-y-3'>
        <Chips value={preset} options={LINEAR.map((x) => ({ value: x.id, label: x.label }))} onChange={(id) => { setPreset(id); setA(LINEAR.find((x) => x.id === id)!.A); reset(); clock.play() }} />
        <MatrixInput value={A} onChange={(m) => { setPreset(''); setA(m) }} />
        <Toggle label='Forcing F cos(ωt) on x (time-dependent field)' checked={forcing} onChange={setForcing} />
        {forcing && <><Range label='Forcing amplitude F' value={F} min={0} max={3} step={0.05} onChange={setF} /><Range label='Forcing frequency ω' value={w} min={0.1} max={4} step={0.05} unit='rad/s' onChange={setW} /></>}
        <Btn onClick={() => { reset(); clock.play() }}>Restart from the 8 seeds</Btn>
        <Note>Press Play. The arrows show the vector field Ax{forcing ? ' + F cos(ωt) e₁ — they change with time' : ''}; every trajectory is tangent to it.</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Equilibrium x = 0' value={classifyEquilibrium(A)} strong />
        <Readout label='Eigenvalues' value={eig.flatMap((e) => Array(e.algebraic).fill(complexStr(e.value, 3))).join(', ')} />
        <Readout label='Time' value={time.current} unit='s' />
        {forcing && <Readout label='Forcing now' value={F * Math.cos(w * time.current)} />}
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'>
        <li>Re λ &lt; 0 makes that mode decay as e^(Re λ·t); Re λ &gt; 0 makes it grow; Im λ ≠ 0 makes it rotate with angular frequency |Im λ|.</li>
        <li>Along a real eigenvector the solution stays on a straight line through the origin.</li>
        {forcing && <li>With forcing, a stable system settles onto a periodic orbit at the forcing frequency (the particular solution).</li>}
      </ul>}
    />
  )
}

/** The vector field on a 5×5×5 grid as instanced cones pointing along f(x), coloured by magnitude. */
function Field({ getF }: { getF: (x: Vec3) => Vec3 }) {
  const ref = useRef<THREE.InstancedMesh>(null)
  const grid = useMemo(() => { const g: Vec3[] = []; for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) for (let k = -2; k <= 2; k++) g.push([i * 1.5, j * 1.5, k * 1.5]); return g }, [])
  const fn = useRef(getF)
  fn.current = getF
  const tmp = useMemo(() => ({ m: new THREE.Matrix4(), q: new THREE.Quaternion(), s: new THREE.Vector3(), p: new THREE.Vector3(), d: new THREE.Vector3(), up: new THREE.Vector3(0, 1, 0), c: new THREE.Color() }), [])
  useFrame(() => {
    const mesh = ref.current
    if (!mesh) return
    const mags = grid.map((x) => Math.hypot(...fn.current(x)))
    const top = Math.max(...mags) || 1
    grid.forEach((x, i) => {
      const v = fn.current(x)
      tmp.d.set(...M(v))
      const L = mags[i]
      if (L > 1e-9) tmp.q.setFromUnitVectors(tmp.up, tmp.d.normalize())
      tmp.s.setScalar(L > 1e-9 ? 0.35 + 0.65 * (L / top) : 0.001)
      tmp.p.set(...M(x))
      mesh.setMatrixAt(i, tmp.m.compose(tmp.p, tmp.q, tmp.s))
      mesh.setColorAt(i, tmp.c.setHSL(0.58 - 0.5 * (L / top), 0.8, 0.5))
    })
    mesh.count = grid.length
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  })
  return <instancedMesh ref={ref} args={[undefined, undefined, grid.length]} frustumCulled={false}><coneGeometry args={[0.07, 0.42, 10]} /><meshStandardMaterial color='#ffffff' transparent opacity={0.75} /></instancedMesh>
}

/* ───────── coupled oscillators ───────── */
function CoupledView(props: ViewProps) {
  const { p, set, spec } = useParams()
  const { clock } = useSim()
  useTicker(30)
  const s = useRef({ x1: 1, x2: 0, v1: 0, v2: 0, t: 0 })
  const ser = useRef({ x1: new Series(900), x2: new Series(900) })
  const trails = useRef<Trails>({ pts: [[]], max: 900 })
  const start = (x1: number, x2: number) => { s.current = { x1, x2, v1: 0, v2: 0, t: 0 }; ser.current.x1.clear(); ser.current.x2.clear(); trails.current = { pts: [[]], max: 900 }; clock.play() }
  useOnReset(() => start(1, 0))
  const m = 1
  useSimFrame((dt) => substeps(dt, 0.002, (h) => {
    // y = (x1, x2, v1, v2); RK4 on the 4-dimensional first-order system
    const der = (y: number[]) => [y[2], y[3], (-p.k * y[0] - p.kc * (y[0] - y[1]) - p.damping * y[2]) / m, (-p.k * y[1] - p.kc * (y[1] - y[0]) - p.damping * y[3]) / m]
    const y0 = [s.current.x1, s.current.x2, s.current.v1, s.current.v2]
    const k1 = der(y0), k2 = der(y0.map((v, i) => v + (h / 2) * k1[i])), k3 = der(y0.map((v, i) => v + (h / 2) * k2[i])), k4 = der(y0.map((v, i) => v + h * k3[i]))
    const y = y0.map((v, i) => v + (h / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]))
    s.current = { x1: y[0], x2: y[1], v1: y[2], v2: y[3], t: s.current.t + h }
    if (Math.round(s.current.t / h) % 10 === 0) {
      ser.current.x1.push(s.current.t, y[0]); ser.current.x2.push(s.current.t, y[1])
      pushTrail(trails.current, 0, [y[0], y[1], y[2] / Math.sqrt(p.k)])
    }
  }))
  const w1 = Math.sqrt(p.k / m), w2 = Math.sqrt((p.k + 2 * p.kc) / m)
  const { x1, x2 } = s.current
  // positions on the rail (three.js coordinates; the rail runs along x at height 1.2)
  const y = 1.2, base1 = -1.3, base2 = 1.3, X1 = base1 + x1 * 0.6, X2 = base2 + x2 * 0.6
  const head = useRef<Vec3[]>([[x1, x2, 0]])
  head.current = [[s.current.x1, s.current.x2, s.current.v1 / Math.sqrt(p.k)]]
  return (
    <SimLayout {...props}
      camera={{ position: [0.5, 3.5, 8], target: [0, 0.6, 0], maxDistance: 40 }}
      scene={<group>
        <mesh position={[0, y - 0.26, 0]} receiveShadow><boxGeometry args={[6.4, 0.06, 0.5]} /><meshStandardMaterial color='#cbd5e1' /></mesh>
        <mesh position={[-3.2, y, 0]}><boxGeometry args={[0.12, 1, 0.8]} /><meshStandardMaterial color='#475569' /></mesh>
        <mesh position={[3.2, y, 0]}><boxGeometry args={[0.12, 1, 0.8]} /><meshStandardMaterial color='#475569' /></mesh>
        <Spring from={[-3.14, y, 0]} to={[X1 - 0.25, y, 0]} coils={12} radius={0.1} />
        <Spring from={[X1 + 0.25, y, 0]} to={[X2 - 0.25, y, 0]} coils={10} radius={0.08} color={COLORS.violet} />
        <Spring from={[X2 + 0.25, y, 0]} to={[3.14, y, 0]} coils={12} radius={0.1} />
        <mesh position={[X1, y, 0]} castShadow><boxGeometry args={[0.5, 0.45, 0.45]} /><meshStandardMaterial color={COLORS.primary} /></mesh>
        <mesh position={[X2, y, 0]} castShadow><boxGeometry args={[0.5, 0.45, 0.45]} /><meshStandardMaterial color={COLORS.accent} /></mesh>
        {/* phase space (x₁, x₂, v₁/√k) below the apparatus */}
        <group position={[0, -1.4, 0]}>
          <MathStage size={1.6} ticks={false} grid={false} />
          <TrailLines trails={trails} colors={[COLORS.violet]} k={0.9} />
          <Heads state={head} colors={[COLORS.violet]} k={0.9} r={0.06} />
          <MLabel at={[1.9, 0, 0]} small>x₁</MLabel><MLabel at={[0, 1.9, 0]} small>x₂</MLabel><MLabel at={[0, 0, 1.9]} small>v₁/√k</MLabel>
        </group>
      </group>}
      graph={<Graph title='Displacements' xLabel='t (s)' yLabel='x' height={130} series={[{ label: 'x₁', color: COLORS.primary, points: ser.current.x1.points.slice() }, { label: 'x₂', color: COLORS.accent, points: ser.current.x2.points.slice() }]} />}
      controls={<div className='space-y-3'>
        <Slider spec={spec('k')} value={p.k} onChange={(v) => set('k', v)} />
        <Slider spec={spec('kc')} value={p.kc} onChange={(v) => set('kc', v)} />
        <Slider spec={spec('damping')} value={p.damping} onChange={(v) => set('damping', v)} />
        <div className='flex flex-wrap gap-1.5'>
          <Btn onClick={() => start(1, 1)}>Mode 1 (in phase)</Btn>
          <Btn onClick={() => start(1, -1)}>Mode 2 (opposite)</Btn>
          <Btn onClick={() => start(1, 0)}>One mass (beats)</Btn>
        </div>
        <Note>Stiffness matrix K = [[k + k_c, −k_c], [−k_c, k + k_c]]. Its eigenvectors (1, 1) and (1, −1) are the normal modes.</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='ω₁ = √(k/m)' value={w1} unit='rad/s' strong />
        <Readout label='ω₂ = √((k + 2k_c)/m)' value={w2} unit='rad/s' strong />
        <Readout label='Beat period 2π/(ω₂ − ω₁)' value={w2 > w1 ? (2 * Math.PI) / (w2 - w1) : Infinity} unit='s' />
        <Readout label='x₁, x₂' value={`${x1.toFixed(3)}, ${x2.toFixed(3)}`} />
        <Readout label='Energy' value={0.5 * (s.current.v1 ** 2 + s.current.v2 ** 2) + 0.5 * p.k * (x1 ** 2 + x2 ** 2) + 0.5 * p.kc * (x1 - x2) ** 2} unit='J' />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'>
        <li>Started in a normal mode, the motion stays in that mode at a single frequency.</li>
        <li>Started with one mass displaced, energy passes back and forth between the masses (beats): the sum of the two modes.</li>
      </ul>}
    />
  )
}

/* ───────── Lorenz ───────── */
const LORENZ_COLORS = ['#0284c7', '#e11d48', '#16a34a']
const LK = 0.11, LSHIFT: Vec3 = [0, 0, -25 * 0.11]
function LorenzView(props: ViewProps) {
  useTicker(8)
  const [sigma, setSigma] = useState(10)
  const [rho, setRho] = useState(28)
  const [beta, setBeta] = useState(8 / 3)
  const init = (): Vec3[] => [[1, 1, 1], [1.0001, 1, 1], [1, 1.0001, 1]]
  const state = useRef<Vec3[]>(init())
  const trails = useRef<Trails>({ pts: [[], [], []], max: 2500 })
  const time = useRef(0)
  useOnReset(() => { state.current = init(); trails.current = { pts: [[], [], []], max: 2500 }; time.current = 0 })
  const f = (x: Vec3): Vec3 => [sigma * (x[1] - x[0]), x[0] * (rho - x[2]) - x[1], x[0] * x[1] - beta * x[2]]
  useSimFrame((dt) => substeps(dt, 0.003, (h) => {
    state.current = state.current.map((x) => rk4Vec(f, x, 0, h))
    time.current += h
    if (Math.round(time.current / h) % 3 === 0) state.current.forEach((x, i) => pushTrail(trails.current, i, x))
  }))
  const [a, b] = state.current
  const sep = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
  const eqR = rho > 1 ? Math.sqrt(beta * (rho - 1)) : 0
  return (
    <SimLayout {...props}
      camera={{ position: [6, 4, 7], target: [0, 0.2, 0], maxDistance: 40 }}
      scene={<group>
        <MathStage size={3.5} ticks={false} grid={false} />
        <TrailLines trails={trails} colors={LORENZ_COLORS} k={LK} shift={LSHIFT} />
        <Heads state={state} colors={LORENZ_COLORS} k={LK} shift={LSHIFT} r={0.07} />
        {rho > 1 && <>
          <mesh position={M([eqR * LK, eqR * LK, (rho - 1) * LK + LSHIFT[2]])}><sphereGeometry args={[0.06, 12, 8]} /><meshStandardMaterial color='#0f172a' /></mesh>
          <mesh position={M([-eqR * LK, -eqR * LK, (rho - 1) * LK + LSHIFT[2]])}><sphereGeometry args={[0.06, 12, 8]} /><meshStandardMaterial color='#0f172a' /></mesh>
        </>}
      </group>}
      controls={<div className='space-y-3'>
        <Range label='σ (Prandtl number)' value={sigma} min={1} max={20} step={0.1} onChange={setSigma} />
        <Range label='ρ (Rayleigh number)' value={rho} min={0.5} max={50} step={0.1} onChange={setRho} />
        <Range label='β' value={beta} min={0.5} max={5} step={0.01} onChange={setBeta} />
        <Note>Three trajectories start 10⁻⁴ apart. Press Play: for ρ = 28 they separate exponentially and end up on different wings of the attractor. For ρ &lt; 24.74 they settle on an equilibrium.</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Separation of the blue and red runs' value={sep} strong />
        <Readout label='Equilibria' value={rho > 1 ? `0 and (±${eqR.toFixed(2)}, ±${eqR.toFixed(2)}, ${(rho - 1).toFixed(2)})` : 'only 0'} />
        <Readout label='Blue state (x, y, z)' value={`${a.map((x) => x.toFixed(2)).join(', ')}`} />
        <Readout label='Time' value={time.current} unit='s' />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'>
        <li>The Jacobian at the equilibria has eigenvalues with positive real part for ρ &gt; 24.74, so the steady convection becomes unstable and the motion is chaotic.</li>
        <li>Nearby starts diverge roughly as e^(0.9 t) (largest Lyapunov exponent ≈ 0.9 for the classic parameters).</li>
      </ul>}
    />
  )
}
