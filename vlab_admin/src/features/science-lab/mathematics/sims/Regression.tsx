/**
 * Experiment 10 (Probability & Statistics): least-squares regression. Data follow y = β₀ + β₁x₁ (+ β₂x₂) + ε.
 * The fitted line or plane is a live object: Play runs gradient descent on the mean squared error from the
 * current fit, Fit glides to the exact normal-equation solution. Residuals are drawn as vertical segments.
 *
 * Math coordinates: x₁ → x, x₂ → y (depth), response → z (up), shown through M().
 */
import { useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { Shuffle } from 'lucide-react'
import { SimLayout } from '../../engine/Shell'
import { Graph } from '../../engine/Graph'
import { Btn, Note, Readout, Segmented, Slider } from '../../engine/ui'
import { useAnyFrame, useOnReset, useParams, useSimFrame, useTicker } from '../../engine/core'
import { Axes, FloorGrid, M, MLabel } from '../scene'
import { linearFit, makeRng, mean, planeFit, randNormal, randomSeed, randUniform } from '../science/stats'
import type { Vec3 } from '../science/linalg'

type Mode = 'simple' | 'multiple'
type Coef = [number, number, number]
const X = 3 // predictors range over [−X, X]
const LR = 0.06 // learning rate of gradient descent (per step)
const STEPS = 30 // descent steps per simulated second

export default function Regression() {
  const { p, set, spec } = useParams()
  useTicker(10)
  const [mode, setMode] = useState<Mode>('multiple')
  const [seed, setSeed] = useState(5)
  const n = Math.round(p.n)
  const multi = mode === 'multiple'
  // fixed raw draws; the response is rebuilt from them when β or the noise changes
  const raw = useMemo(() => { const r = makeRng(seed); return Array.from({ length: 300 }, () => [randUniform(r, -X, X), randUniform(r, -X, X), randNormal(r)] as Vec3) }, [seed])
  const data = useMemo(() => raw.slice(0, n).map(([a, b, e]) => { const x2 = multi ? b : 0; return [a, x2, p.b0 + p.b1 * a + (multi ? p.b2 * x2 : 0) + p.noise * e] as Vec3 }), [raw, n, multi, p.b0, p.b1, p.b2, p.noise])
  const ols = useMemo(() => {
    const x1 = data.map((d) => d[0]), x2 = data.map((d) => d[1]), y = data.map((d) => d[2])
    if (multi) return planeFit(x1, x2, y)
    const f = linearFit(x1, y)
    return { ...f, b2: 0 }
  }, [data, multi])
  // vertical scale so the data fit in a box about 6 units tall
  const sz = useMemo(() => 3 / Math.max(2, ...data.map((d) => Math.abs(d[2]))), [data])
  const view = (v: Vec3): Vec3 => [v[0], v[1], v[2] * sz]

  const coef = useRef<Coef>([0, 0, 0])
  const target = useRef<Coef | null>(null)
  const steps = useRef(0)
  const curve = useRef<[number, number][]>([])
  const sse = (b: Coef) => { let s = 0; for (const d of data) s += (d[2] - b[0] - b[1] * d[0] - b[2] * d[1]) ** 2; return s }
  const flat = () => { coef.current = [mean(data.map((d) => d[2])), 0, 0]; target.current = null; steps.current = 0; curve.current = [[0, sse(coef.current)]] }
  useOnReset(flat)
  // a new data set restarts the descent from a flat fit
  const dataKey = useRef(data)
  if (dataKey.current !== data) { dataKey.current = data; if (!target.current) curve.current = [[steps.current, sse(coef.current)]] }

  const step = () => {
    const b = coef.current, m = data.length
    let g0 = 0, g1 = 0, g2 = 0
    for (const d of data) { const r = d[2] - b[0] - b[1] * d[0] - b[2] * d[1]; g0 += r; g1 += r * d[0]; g2 += r * d[1] }
    b[0] += (LR * 2 * g0) / m; b[1] += (LR * 2 * g1) / (m * X); b[2] += multi ? (LR * 2 * g2) / (m * X) : 0
    if (!multi) b[2] = 0
    steps.current++
    if (steps.current % 2 === 0) { curve.current.push([steps.current, sse(b)]); if (curve.current.length > 300) curve.current = curve.current.filter((_, i) => i % 2 === 0) }
  }
  const owed = useRef(0)
  useSimFrame((dt) => { target.current = null; owed.current += dt * STEPS; while (owed.current >= 1) { owed.current -= 1; step() } })
  useAnyFrame((_, dt) => {
    const t = target.current
    if (!t) return
    const k = 1 - Math.exp(-5 * dt)
    for (let i = 0; i < 3; i++) coef.current[i] += (t[i] - coef.current[i]) * k
  })

  const b = coef.current
  const cur = sse(b)
  const r2 = ols.sst > 0 ? 1 - cur / ols.sst : 0
  return (
    <SimLayout
      camera={{ position: multi ? [8, 6, 8] : [0, 2.5, 10], target: [0, 0, 0], maxDistance: 40 }}
      scene={<group>
        <FloorGrid size={2 * X} y={-3.2} />
        <Axes size={X + 0.8} labels={false} opacity={0.6} />
        <MLabel at={[X + 1.1, 0, 0]} small always>x₁</MLabel>
        {multi && <MLabel at={[0, X + 1.1, 0]} small always>x₂</MLabel>}
        <MLabel at={[0, 0, 3.6]} small always>y</MLabel>
        <DataPoints data={data} view={view} />
        <Fit coef={coef} multi={multi} sz={sz} />
        <Residuals coef={coef} data={data} sz={sz} />
      </group>}
      graph={<Graph title='Sum of squared errors during gradient descent' xLabel='steps' yLabel='SSE' height={130}
        series={[{ label: 'SSE', color: '#0284c7', points: curve.current.slice() }]} hlines={[{ y: ols.sse, label: 'least-squares minimum' }]} />}
      controls={<div className='space-y-3'>
        <Segmented label='Model' value={mode} onChange={(v) => { setMode(v); target.current = null; coef.current = [0, 0, 0]; curve.current = [] }} options={[{ value: 'simple', label: 'Line y = b₀ + b₁x' }, { value: 'multiple', label: 'Plane y = b₀ + b₁x₁ + b₂x₂' }]} />
        <Slider spec={spec('b0')} value={p.b0} onChange={(v) => set('b0', v)} />
        <Slider spec={spec('b1')} value={p.b1} onChange={(v) => set('b1', v)} />
        {multi && <Slider spec={spec('b2')} value={p.b2} onChange={(v) => set('b2', v)} />}
        <Slider spec={spec('noise')} value={p.noise} onChange={(v) => set('noise', v)} />
        <Slider spec={spec('n')} value={p.n} onChange={(v) => set('n', v)} />
        <div className='flex flex-wrap gap-1.5'>
          <Btn tone='primary' onClick={() => { target.current = [ols.b0, ols.b1, ols.b2] }}>Fit (least squares)</Btn>
          <Btn onClick={flat}>Start from flat</Btn>
          <Btn onClick={() => setSeed(randomSeed())}><Shuffle className='h-3.5 w-3.5' />Resample</Btn>
        </div>
        <Note>Press Play to run gradient descent: each step moves the coefficients against the gradient of the squared error. Red segments are the residuals yᵢ − ŷᵢ.</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Current fit' value={multi ? `ŷ = ${b[0].toFixed(3)} ${sgn(b[1])}x₁ ${sgn(b[2])}x₂` : `ŷ = ${b[0].toFixed(3)} ${sgn(b[1])}x`} strong />
        <Readout label='Least squares' value={multi ? `${ols.b0.toFixed(3)}, ${ols.b1.toFixed(3)}, ${ols.b2.toFixed(3)}` : `${ols.b0.toFixed(3)}, ${ols.b1.toFixed(3)}`} />
        <Readout label='True β' value={multi ? `${p.b0}, ${p.b1}, ${p.b2}` : `${p.b0}, ${p.b1}`} />
        <Readout label='SSE (current)' value={cur} digits={4} />
        <Readout label='SSE (minimum)' value={ols.sse} digits={4} />
        <Readout label='R² of current fit' value={r2} digits={4} />
        <Readout label='R² / adjusted R² (least squares)' value={`${ols.r2.toFixed(4)} / ${ols.adjR2.toFixed(4)}`} />
        <Readout label='Residual standard error' value={ols.se} digits={4} />
        <Readout label='Descent steps' value={steps.current} digits={6} />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'>
        <li>Gradient descent always ends at the same coefficients as the normal equations: the SSE surface is a convex bowl.</li>
        <li>With more points or less noise the estimates move closer to the true β.</li>
        <li>R² measures the share of the variation of y explained by the fit; it falls as the noise grows even when the coefficients are right.</li>
      </ul>}
    />
  )
}

const sgn = (v: number) => (v < 0 ? `− ${Math.abs(v).toFixed(3)}` : `+ ${v.toFixed(3)}`)

function DataPoints({ data, view }: { data: Vec3[]; view: (v: Vec3) => Vec3 }) {
  const ref = useRef<THREE.InstancedMesh>(null)
  const m = useMemo(() => new THREE.Matrix4(), [])
  const cur = useRef<Float32Array>(new Float32Array(300 * 3))
  const first = useRef(true)
  const tgt = useRef<Vec3[]>([])
  tgt.current = data.map((d) => M(view(d)) as Vec3)
  useFrame((_, dt) => {
    const mesh = ref.current
    if (!mesh) return
    const k = first.current ? 1 : 1 - Math.exp(-6 * Math.min(dt, 0.05))
    first.current = false
    tgt.current.forEach((t, i) => {
      for (let j = 0; j < 3; j++) cur.current[i * 3 + j] += (t[j] - cur.current[i * 3 + j]) * k
      mesh.setMatrixAt(i, m.makeTranslation(cur.current[i * 3], cur.current[i * 3 + 1], cur.current[i * 3 + 2]))
    })
    mesh.count = tgt.current.length
    mesh.instanceMatrix.needsUpdate = true
  })
  return <instancedMesh ref={ref} args={[undefined, undefined, 300]} castShadow frustumCulled={false}><sphereGeometry args={[0.08, 12, 10]} /><meshStandardMaterial color='#0369a1' roughness={0.3} /></instancedMesh>
}

/** The fitted plane (or a thick line) read from the live coefficients each frame. */
function Fit({ coef, multi, sz }: { coef: React.MutableRefObject<Coef>; multi: boolean; sz: number }) {
  const plane = useMemo(() => new THREE.PlaneGeometry(2 * X, 2 * X, 12, 12), [])
  const base = useMemo(() => Float32Array.from(plane.attributes.position.array), [plane])
  const line = useRef<THREE.Mesh>(null)
  useFrame(() => {
    const [b0, b1, b2] = coef.current
    if (multi) {
      const pos = plane.attributes.position as THREE.BufferAttribute
      for (let i = 0; i < pos.count; i++) {
        const x1 = base[i * 3], x2 = base[i * 3 + 1]
        const q = M([x1, x2, (b0 + b1 * x1 + b2 * x2) * sz])
        pos.setXYZ(i, q[0], q[1], q[2])
      }
      pos.needsUpdate = true
      plane.computeVertexNormals()
    } else if (line.current) {
      const a = new THREE.Vector3(...M([-X, 0, (b0 - b1 * X) * sz])), c = new THREE.Vector3(...M([X, 0, (b0 + b1 * X) * sz]))
      line.current.position.copy(a).add(c).multiplyScalar(0.5)
      line.current.scale.set(1, a.distanceTo(c), 1)
      line.current.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), c.sub(a).normalize())
    }
  })
  return multi
    ? <mesh geometry={plane}><meshStandardMaterial color='#22d3ee' transparent opacity={0.45} side={THREE.DoubleSide} depthWrite={false} /></mesh>
    : <mesh ref={line}><cylinderGeometry args={[0.045, 0.045, 1, 12]} /><meshStandardMaterial color='#0891b2' /></mesh>
}

function Residuals({ coef, data, sz }: { coef: React.MutableRefObject<Coef>; data: Vec3[]; sz: number }) {
  const geom = useMemo(() => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(300 * 6), 3)); return g }, [])
  useFrame(() => {
    const [b0, b1, b2] = coef.current
    const pos = geom.attributes.position as THREE.BufferAttribute
    data.forEach((d, i) => {
      const a = M([d[0], d[1], d[2] * sz]), c = M([d[0], d[1], (b0 + b1 * d[0] + b2 * d[1]) * sz])
      pos.setXYZ(2 * i, a[0], a[1], a[2]); pos.setXYZ(2 * i + 1, c[0], c[1], c[2])
    })
    geom.setDrawRange(0, data.length * 2)
    pos.needsUpdate = true
  })
  return <lineSegments geometry={geom} frustumCulled={false}><lineBasicMaterial color='#e11d48' transparent opacity={0.75} /></lineSegments>
}
