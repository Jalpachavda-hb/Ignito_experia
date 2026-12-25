/**
 * Experiment 6 (Probability & Statistics): descriptive statistics in 3D. Each observation is a block stacked on a
 * number line (a 3D dot plot, coloured by quartile); behind it a 3D box plot. Mean, median, mode, ±1 SD and the
 * 1.5·IQR outlier fences are drawn on the data and update when the data change.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { Line } from '@react-three/drei'
import { SimLayout } from '../../engine/Shell'
import { Btn, Note, Readout, Select } from '../../engine/ui'
import { lin, Marker, PlotFrame, ticksFor } from '../plots3d'
import { describe, makeRng, randGamma, randNormal, randomSeed } from '../science/stats'

type SetId = 'heights' | 'commute' | 'reaction' | 'outlier' | 'custom'
const SETS: { value: SetId; label: string }[] = [{ value: 'heights', label: 'Heights of 40 students (cm)' }, { value: 'commute', label: 'Commute times (min, right-skewed)' }, { value: 'reaction', label: 'Reaction times (ms)' }, { value: 'outlier', label: 'Small set with an outlier' }, { value: 'custom', label: 'Type your own data' }]
const generate = (id: SetId, seed: number): number[] => {
  const r = makeRng(seed)
  if (id === 'heights') return Array.from({ length: 40 }, () => Math.round(randNormal(r, 165, 8)))
  if (id === 'commute') return Array.from({ length: 50 }, () => Math.round(4 + randGamma(r, 2, 0.12)))
  if (id === 'reaction') return Array.from({ length: 60 }, () => Math.round(randNormal(r, 250, 30) / 5) * 5)
  if (id === 'outlier') return [12, 14, 14, 15, 15, 15, 16, 16, 17, 18, 18, 19, 20, 45]
  return []
}
const W = 10, CUBE = 0.28, ZD = 0.6, ZB = -1.4

export default function Descriptive() {
  const [set, setSet] = useState<SetId>('heights')
  const [seed, setSeed] = useState(7)
  const [text, setText] = useState('3, 7, 7, 2, 9, 4, 7, 5, 6, 8, 3, 5')
  const data = useMemo(() => (set === 'custom' ? text.split(/[\s,;]+/).filter((t) => t.trim() !== '').map(Number).filter(Number.isFinite).slice(0, 2000) : generate(set, seed)), [set, seed, text])
  const ok = data.length >= 2
  const d = ok ? describe(data) : null
  const lo = ok ? d!.min - (d!.range || 1) * 0.08 : 0, hi = ok ? d!.max + (d!.range || 1) * 0.08 : 1
  const sx = lin([lo, hi], [-W / 2, W / 2])
  // stacking: values rounded to a resolution giving ≈ 30 columns
  const res = useMemo(() => { if (!ok) return 1; const raw = (hi - lo) / 30; const mag = 10 ** Math.floor(Math.log10(raw)); return [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw }, [lo, hi, ok])
  const cubes = useMemo(() => {
    if (!d) return []
    const stacks = new Map<number, number>()
    return [...data].sort((a, b) => a - b).map((x) => {
      const key = Math.round(x / res) * res, k = stacks.get(key) ?? 0
      stacks.set(key, k + 1)
      const color = d.outliers.includes(x) ? '#dc2626' : x < d.q1 ? '#7dd3fc' : x <= d.q3 ? '#0284c7' : '#a78bfa'
      return { x: sx(key), y: CUBE / 2 + k * CUBE * 1.05, color }
    })
  }, [data, res, d?.q1, d?.q3]) // eslint-disable-line react-hooks/exhaustive-deps
  const fence = d ? [d.q1 - 1.5 * d.iqr, d.q3 + 1.5 * d.iqr] : [0, 0]
  const inFence = d ? data.filter((x) => x >= fence[0] && x <= fence[1]) : []
  const wLo = inFence.length ? Math.min(...inFence) : 0, wHi = inFence.length ? Math.max(...inFence) : 0
  const yTop = Math.max(1, ...cubes.map((c) => c.y)) + 0.6
  return (
    <SimLayout
      animated={false}
      camera={{ position: [0, 5, 10], target: [0, 1, -0.3], maxDistance: 40 }}
      scene={ok && d ? <group>
        <PlotFrame x={[lo, hi]} sx={sx} ticks={ticksFor(lo, hi, 8)} depth={3.4} z={-0.3} xLabel='x' />
        <Cubes key={`${set}-${seed}-${data.length}`} cubes={cubes} />
        {/* ±1 SD band on the floor */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[(sx(d.mean - d.sd) + sx(d.mean + d.sd)) / 2, 0.004, ZD]}><planeGeometry args={[sx(d.mean + d.sd) - sx(d.mean - d.sd), 0.9]} /><meshBasicMaterial color='#a5f3fc' transparent opacity={0.55} /></mesh>
        <Marker x={sx(d.mean)} h={yTop} z={ZD} depth={1.1} color='#e11d48' label={`mean ${d.mean.toFixed(2)}`} />
        <Marker x={sx(d.median)} h={yTop + 0.55} z={ZD} depth={1.1} color='#7c3aed' label={`median ${d.median.toFixed(2)}`} />
        {d.modes.slice(0, 3).map((m) => <Marker key={m} x={sx(m)} h={yTop + 1.1} z={ZD} depth={0.6} radius={0.015} color='#d97706' label={`mode ${m}`} />)}
        {/* box plot */}
        <group position={[0, 0.5, ZB]}>
          <mesh position={[(sx(d.q1) + sx(d.q3)) / 2, 0, 0]} castShadow><boxGeometry args={[Math.max(0.02, sx(d.q3) - sx(d.q1)), 0.7, 0.7]} /><meshStandardMaterial color='#06b6d4' transparent opacity={0.45} /></mesh>
          <mesh position={[sx(d.median), 0, 0]}><boxGeometry args={[0.05, 0.72, 0.72]} /><meshStandardMaterial color='#7c3aed' /></mesh>
          <Line points={[[sx(wLo), 0, 0], [sx(d.q1), 0, 0]]} color='#0f172a' lineWidth={2} />
          <Line points={[[sx(d.q3), 0, 0], [sx(wHi), 0, 0]]} color='#0f172a' lineWidth={2} />
          <Line points={[[sx(wLo), -0.25, 0], [sx(wLo), 0.25, 0]]} color='#0f172a' lineWidth={2} />
          <Line points={[[sx(wHi), -0.25, 0], [sx(wHi), 0.25, 0]]} color='#0f172a' lineWidth={2} />
          {d.outliers.map((o, i) => <mesh key={i} position={[sx(o), 0, 0]}><sphereGeometry args={[0.09, 16, 12]} /><meshStandardMaterial color='#dc2626' /></mesh>)}
        </group>
      </group> : <group />}
      controls={<div className='space-y-3'>
        <Select label='Data set' value={set} options={SETS} onChange={setSet} />
        {set === 'custom'
          ? <label className='block space-y-1 text-xs'><span className='font-medium text-slate-700'>Numbers (separated by commas or spaces)</span>
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} className='w-full rounded-md border border-slate-200 p-2 font-mono text-xs focus:border-sky-500 focus:outline-none' /></label>
          : set !== 'outlier' && <Btn onClick={() => setSeed(randomSeed())}>Generate a new sample</Btn>}
        {!ok && <Note tone='warn'>Enter at least two numbers.</Note>}
        <Note>Blocks are coloured by quartile: light blue below Q₁, blue between Q₁ and Q₃, violet above Q₃, red outside the 1.5·IQR fences.</Note>
      </div>}
      readouts={d ? <div className='space-y-1.5'>
        <Readout label='n' value={d.n} digits={6} />
        <Readout label='Mean x̄' value={d.mean} digits={4} strong />
        <Readout label='Median' value={d.median} digits={4} />
        <Readout label='Mode(s)' value={d.modes.length ? d.modes.join(', ') : 'none (all values distinct)'} />
        <Readout label='Min, max, range' value={`${d.min}, ${d.max}, ${+d.range.toFixed(4)}`} />
        <Readout label='Q₁, Q₃, IQR' value={`${+d.q1.toFixed(3)}, ${+d.q3.toFixed(3)}, ${+d.iqr.toFixed(3)}`} />
        <Readout label='Sample variance s²' value={d.variance} digits={4} />
        <Readout label='Sample SD s' value={d.sd} digits={4} />
        <Readout label='Mean absolute deviation' value={d.meanDeviation} digits={4} />
        <Readout label='Coefficient of variation' value={Number.isFinite(d.cv) ? `${(100 * d.cv).toFixed(1)} %` : '—'} />
        <Readout label='Skewness, excess kurtosis' value={`${d.skewness.toFixed(3)}, ${d.kurtosis.toFixed(3)}`} />
        <Readout label='Outliers (1.5·IQR rule)' value={d.outliers.length ? d.outliers.join(', ') : 'none'} />
      </div> : undefined}
      observations={d ? <ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'>
        <li>{Math.abs(d.mean - d.median) < 0.05 * (d.sd || 1) ? 'Mean ≈ median: the data are roughly symmetric.' : d.mean > d.median ? 'Mean > median: a long right tail (positive skew) pulls the mean up.' : 'Mean < median: a long left tail (negative skew).'}</li>
        {d.outliers.length > 0 && <li>The outlier moves the mean and SD a lot but the median and IQR hardly at all: they are resistant measures.</li>}
      </ul> : undefined}
    />
  )
}

/** Instanced data blocks; each drops into its stack with a small delay (in sorted order) when the data change. */
function Cubes({ cubes }: { cubes: { x: number; y: number; color: string }[] }) {
  const ref = useRef<THREE.InstancedMesh>(null)
  const t = useRef(0)
  const m = useMemo(() => new THREE.Matrix4(), [])
  const c = useMemo(() => new THREE.Color(), [])
  useEffect(() => {
    const mesh = ref.current
    if (!mesh) return
    cubes.forEach((q, i) => mesh.setColorAt(i, c.set(q.color)))
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  }, [cubes, c])
  useFrame((_, dt) => {
    const mesh = ref.current
    if (!mesh) return
    t.current += Math.min(dt, 0.05)
    const step = Math.min(0.05, 1.6 / Math.max(1, cubes.length))
    cubes.forEach((q, i) => {
      const k = Math.max(0, Math.min(1, (t.current - i * step) / 0.35))
      const y = q.y + (1 - k * k) * 4
      mesh.setMatrixAt(i, m.makeScale(CUBE, CUBE, CUBE).setPosition(q.x, k > 0 ? y : -10, ZD))
    })
    mesh.count = cubes.length
    mesh.instanceMatrix.needsUpdate = true
  })
  return <instancedMesh ref={ref} args={[undefined, undefined, 2000]} castShadow frustumCulled={false}><boxGeometry args={[1, 1, 1]} /><meshStandardMaterial color='#ffffff' roughness={0.45} /></instancedMesh>
}
