/**
 * Experiment 1 (Probability & Statistics): random variables in 3D.
 *  • discrete: the joint pmf of two fair dice as 3D bars; random throws fall onto the grid and build the observed frequencies.
 *  • continuous: the bivariate normal density surface; random samples fall onto the surface and leave a scatter on the floor.
 */
import { useMemo, useRef, useState } from 'react'
import { SimLayout } from '../../engine/Shell'
import { Graph } from '../../engine/Graph'
import { Note, Readout, Slider } from '../../engine/ui'
import { useOnReset, useParams, useSimFrame, useTicker } from '../../engine/core'
import { Bars, Drops, Points3D, Surface, type BarSpec, type Drop } from '../plots3d'
import { bivariateNormalPdf, makeRng, mean, pearson, randNormal, sd } from '../science/stats'
import { MLabel } from '../scene'

type Mode = 'discrete' | 'continuous'
const CELL = 0.9, HSCALE = 60 // bar height per unit probability

export default function RandomVariables() {
  const { p, set, spec } = useParams()
  const [mode, setMode] = useState<Mode>('discrete')
  useTicker(10)
  const rng = useRef(makeRng(2024))
  const drops = useRef<Drop[]>([])
  const counts = useRef<number[]>(new Array(36).fill(0))
  const samples = useRef<{ x: number[]; y: number[] }>({ x: [], y: [] })
  const owed = useRef(0)
  const added = useRef(0)
  const reset = () => { drops.current = []; counts.current = new Array(36).fill(0); samples.current = { x: [], y: [] }; owed.current = 0 }
  useOnReset(reset)
  const change = (m: Mode) => { reset(); setMode(m) }
  // continuous model: the surface lives on [−3.5, 3.5]² mapped to 7 × 7 world units
  const S = 1, f = (x: number, y: number) => bivariateNormalPdf(x, y, p.sx, p.sy, p.rho)
  const peak = 1 / (2 * Math.PI * p.sx * p.sy * Math.sqrt(1 - p.rho ** 2))
  const zScale = 2.6 / Math.max(peak, 0.15)

  useSimFrame((dt) => {
    owed.current += dt * p.rate
    while (owed.current >= 1) {
      owed.current -= 1
      if (mode === 'discrete') {
        const a = 1 + Math.floor(rng.current() * 6), b = 1 + Math.floor(rng.current() * 6)
        const x = (a - 3.5) * CELL, z = (b - 3.5) * CELL
        drops.current.push({ from: [x, 4.5, z], to: [x, 0.05 + (counts.current[(a - 1) * 6 + b - 1] / Math.max(1, totalDiscrete() + 1)) * HSCALE, z], age: 0, dur: 0.5, color: '#f59e0b' })
        ;(drops.current[drops.current.length - 1] as Drop & { cell?: number }).cell = (a - 1) * 6 + b - 1
      } else {
        // correlated normal pair: Y = ρ σy Z₁ + σy √(1 − ρ²) Z₂
        const z1 = randNormal(rng.current), z2 = randNormal(rng.current)
        const x = p.sx * z1, y = p.sy * (p.rho * z1 + Math.sqrt(1 - p.rho ** 2) * z2)
        const h = f(x, y) * zScale
        drops.current.push({ from: [x * S, 4.2, -y * S], to: [x * S, h, -y * S], age: 0, dur: 0.55, color: '#f59e0b' })
        ;(drops.current[drops.current.length - 1] as Drop & { xy?: [number, number] }).xy = [x, y]
      }
    }
    for (const d of drops.current) d.age += dt
    const landed = drops.current.filter((d) => d.age >= d.dur)
    if (landed.length) {
      for (const d of landed as (Drop & { cell?: number; xy?: [number, number] })[]) {
        if (d.cell !== undefined) counts.current[d.cell]++
        if (d.xy) { added.current++; samples.current.x.push(d.xy[0]); samples.current.y.push(d.xy[1]); if (samples.current.x.length > 4000) { samples.current.x.shift(); samples.current.y.shift() } }
      }
      drops.current = drops.current.filter((d) => d.age < d.dur)
    }
  })
  const totalDiscrete = () => counts.current.reduce((a, b) => a + b, 0)
  const N = mode === 'discrete' ? totalDiscrete() : samples.current.x.length

  const theory: BarSpec[] = useMemo(() => Array.from({ length: 36 }, (_, i) => ({ x: (Math.floor(i / 6) - 2.5) * CELL - 0.17, z: ((i % 6) - 2.5) * CELL, h: HSCALE / 36, color: '#0284c7' })), [])
  const observed: BarSpec[] = counts.current.map((c, i) => ({ x: (Math.floor(i / 6) - 2.5) * CELL + 0.17, z: ((i % 6) - 2.5) * CELL, h: N ? (c / N) * HSCALE : 0, color: '#f59e0b' }))
  // distribution of the sum S = X + Y
  const sumTheory = Array.from({ length: 11 }, (_, k) => [k + 2, (6 - Math.abs(k + 2 - 7)) / 36] as [number, number])
  const sumObs = Array.from({ length: 11 }, (_, k) => { let c = 0; counts.current.forEach((n, i) => { if (Math.floor(i / 6) + (i % 6) + 2 === k + 2) c += n }); return [k + 2, N ? c / N : 0] as [number, number] })
  const pts = useMemo(() => samples.current.x.map((x, i) => [x * S, 0.02, -samples.current.y[i] * S] as [number, number, number]), [added.current, samples.current.x.length]) // eslint-disable-line react-hooks/exhaustive-deps
  const pQuadrant = 0.25 + Math.asin(p.rho) / (2 * Math.PI)
  const obsQuadrant = N && mode === 'continuous' ? samples.current.x.filter((x, i) => x <= 0 && samples.current.y[i] <= 0).length / N : NaN
  return (
    <SimLayout
      modes={[{ value: 'discrete', label: 'Discrete: two dice' }, { value: 'continuous', label: 'Continuous: bivariate normal' }]} mode={mode} onMode={(m) => change(m as Mode)}
      camera={{ position: [6.5, 6.5, 7.5], target: [0, 0.8, 0], maxDistance: 40 }}
      scene={mode === 'discrete' ? <group>
        <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow position={[0, -0.01, 0]}><planeGeometry args={[6.4, 6.4]} /><meshStandardMaterial color='#ffffff' /></mesh>
        <Bars bars={theory} w={0.3} d={0.6} opacity={0.85} />
        <Bars bars={observed} w={0.3} d={0.6} />
        <Drops drops={drops} />
        {[1, 2, 3, 4, 5, 6].map((k) => <group key={k}>
          <MLabel at={[(k - 3.5) * CELL, 3.4, 0]} small>X = {k}</MLabel>
          <MLabel at={[-3.4, -((k - 3.5) * CELL), 0]} small>Y = {k}</MLabel>
        </group>)}
      </group> : <group>
        <Surface f={f} u={[-3.5, 3.5]} v={[-3.5, 3.5]} w={7} d={7} n={60} scale={zScale} deps={[p.sx, p.sy, p.rho]} opacity={0.85} />
        <Points3D points={pts} color='#0f172a' r={0.03} />
        <Drops drops={drops} r={0.06} />
        <MLabel at={[3.9, 0, 0]} small>x</MLabel><MLabel at={[0, 3.9, 0]} small>y</MLabel>
      </group>}
      graph={mode === 'discrete' ? <Graph title='Distribution of the sum S = X + Y' xLabel='s' yLabel='P(S = s)' height={130}
        series={[{ label: 'theory', color: '#0284c7', points: sumTheory, dots: true }, { label: 'observed', color: '#f59e0b', points: sumObs, dots: true }]} /> : undefined}
      controls={<div className='space-y-3'>
        <Slider spec={spec('rate')} value={p.rate} onChange={(v) => set('rate', v)} />
        {mode === 'continuous' && <>
          <Slider spec={spec('sx')} value={p.sx} onChange={(v) => set('sx', v)} />
          <Slider spec={spec('sy')} value={p.sy} onChange={(v) => set('sy', v)} />
          <Slider spec={spec('rho')} value={p.rho} onChange={(v) => set('rho', v)} />
        </>}
        <Note>{mode === 'discrete' ? 'Blue bars: the exact probability 1/36 of each outcome (x, y). Orange bars: observed relative frequencies. Press Play to throw.' : 'The surface height is the density f(x, y); a probability is the volume under it. Press Play: samples fall onto the surface and their positions collect on the floor.'}</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Samples' value={N} digits={6} strong />
        {mode === 'discrete' ? <>
          <Readout label='E[S] (theory 7)' value={N ? sumObs.reduce((s, [k, q]) => s + k * q, 0) : NaN} />
          <Readout label='P(X = Y) observed (theory 1/6)' value={N ? [0, 7, 14, 21, 28, 35].reduce((s, i) => s + counts.current[i], 0) / N : NaN} digits={4} />
          <Readout label='Largest |observed − 1/36|' value={N ? Math.max(...counts.current.map((c) => Math.abs(c / N - 1 / 36))) : NaN} digits={3} />
        </> : <>
          <Readout label='Sample mean of X, Y' value={N ? `${mean(samples.current.x).toFixed(3)}, ${mean(samples.current.y).toFixed(3)}` : '—'} />
          <Readout label='Sample SD of X, Y' value={N > 1 ? `${sd(samples.current.x).toFixed(3)}, ${sd(samples.current.y).toFixed(3)}` : '—'} />
          <Readout label={`Sample correlation (ρ = ${p.rho})`} value={N > 2 ? pearson(samples.current.x, samples.current.y) : NaN} digits={3} />
          <Readout label='P(X ≤ 0, Y ≤ 0) exact' value={pQuadrant} digits={4} />
          <Readout label='P(X ≤ 0, Y ≤ 0) observed' value={obsQuadrant} digits={4} />
          <Readout label='Peak density' value={peak} digits={4} />
        </>}
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'>
        <li>As the number of samples grows, observed relative frequencies approach the probabilities (law of large numbers); the error shrinks like 1/√n.</li>
        {mode === 'continuous' && <li>P(X ≤ 0, Y ≤ 0) = 1/4 + arcsin(ρ)/(2π): positive correlation piles probability into the matching quadrants.</li>}
      </ul>}
    />
  )
}
