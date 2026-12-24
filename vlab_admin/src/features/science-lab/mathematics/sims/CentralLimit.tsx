/**
 * Experiment 5 (Probability & Statistics): the central limit theorem. For each sample, n values fly from the
 * population (back) into the tray (middle); their mean then drops into the histogram of sample means (front),
 * which approaches the normal curve N(μ, σ²/n) whatever the population's shape.
 */
import { useMemo, useRef, useState } from 'react'
import { Line } from '@react-three/drei'
import { SimLayout } from '../../engine/Shell'
import { Graph } from '../../engine/Graph'
import { Note, Readout, Select, Slider } from '../../engine/ui'
import { useOnReset, useParams, useSimFrame, useTicker } from '../../engine/core'
import { Bars, Drops, lin, Marker, PlotFrame, Points3D, ticksFor, type BarSpec, type Drop } from '../plots3d'
import { makeRng, mean, normPdf, randExp, randNormal, sd, type Rng } from '../science/stats'
import { MLabel } from '../scene'

type Pop = 'uniform' | 'exponential' | 'bimodal' | 'die'
const POPS: { value: Pop; label: string }[] = [{ value: 'uniform', label: 'Uniform on [0, 10]' }, { value: 'exponential', label: 'Exponential, mean 2 (skewed)' }, { value: 'bimodal', label: 'Bimodal mixture' }, { value: 'die', label: 'Fair die (1–6)' }]
const POP: Record<Pop, { mu: number; sigma: number; range: [number, number]; draw: (r: Rng) => number; pdf: (x: number) => number; discrete?: boolean }> = {
  uniform: { mu: 5, sigma: 10 / Math.sqrt(12), range: [0, 10], draw: (r) => 10 * r(), pdf: (x) => (x >= 0 && x <= 10 ? 0.1 : 0) },
  exponential: { mu: 2, sigma: 2, range: [0, 12], draw: (r) => randExp(r, 0.5), pdf: (x) => (x < 0 ? 0 : 0.5 * Math.exp(-0.5 * x)) },
  bimodal: { mu: 5, sigma: Math.sqrt(0.64 + 6.25), range: [0, 10], draw: (r) => randNormal(r, r() < 0.5 ? 2.5 : 7.5, 0.8), pdf: (x) => 0.5 * normPdf(x, 2.5, 0.8) + 0.5 * normPdf(x, 7.5, 0.8) },
  die: { mu: 3.5, sigma: Math.sqrt(35 / 12), range: [0, 7], draw: (r) => 1 + Math.floor(6 * r()), pdf: (x) => (Math.abs(x - Math.round(x)) < 0.26 && x >= 0.75 && x <= 6.25 ? 1 / 6 / 0.5 : 0), discrete: true },
}
const W = 9, ZP = -2.2, ZT = 0, ZH = 1.9, BINS = 40, HIST_H = 3, POP_H = 2

type Flight = Drop & { kind: 'value' | 'mean'; value: number }

export default function CentralLimit() {
  const { p, set, spec } = useParams()
  useTicker(10)
  const [pop, setPop] = useState<Pop>('exponential')
  const P = POP[pop]
  const sx = lin(P.range, [-W / 2, W / 2])
  const rng = useRef(makeRng(31))
  const flights = useRef<Flight[]>([])
  const means = useRef<number[]>([])
  const tray = useRef<number[]>([])
  const owed = useRef(0)
  const total = useRef(0)
  const reset = () => { flights.current = []; means.current = []; tray.current = []; owed.current = 0; total.current++ /* forces the histogram to recount */ }
  useOnReset(reset)
  const binW = (P.range[1] - P.range[0]) / BINS
  const counts = useMemo(() => { const c = new Array(BINS).fill(0); for (const m of means.current) { const i = Math.floor((m - P.range[0]) / binW); if (i >= 0 && i < BINS) c[i]++ } return c }, [total.current, pop]) // eslint-disable-line react-hooks/exhaustive-deps
  const se = P.sigma / Math.sqrt(p.n)
  const peakDensity = normPdf(0, 0, se)
  const hScale = HIST_H / Math.max(peakDensity, 0.15)
  const heightOfBin = (i: number) => (means.current.length ? (counts[i] / (means.current.length * binW)) * hScale : 0)

  useSimFrame((dt) => {
    const animate = p.rate <= 8
    owed.current += dt * p.rate
    while (owed.current >= 1) {
      owed.current -= 1
      const xs = Array.from({ length: p.n }, () => P.draw(rng.current))
      const m = mean(xs)
      if (!animate) { means.current.push(m); total.current++; tray.current = xs; continue }
      // the values fly from the population to the tray, staggered; then the mean drops to the histogram
      xs.forEach((x, i) => flights.current.push({ kind: 'value', value: x, from: [sx(x), POP_H * 0.9, ZP], to: [sx(x), 0.12, ZT], age: -i * Math.min(0.06, 0.4 / p.n), dur: 0.45, color: '#0284c7' }))
      flights.current.push({ kind: 'mean', value: m, from: [sx(m), 1.6, ZT], to: [sx(m), 0.1, ZH], age: -0.55 - Math.min(0.4, p.n * 0.06), dur: 0.5, color: '#e11d48' })
      tray.current = []
    }
    for (const f of flights.current) f.age += dt
    const done = flights.current.filter((f) => f.age >= f.dur)
    for (const f of done) { if (f.kind === 'value') tray.current.push(f.value); else { means.current.push(f.value); total.current++ } }
    if (done.length) flights.current = flights.current.filter((f) => f.age < f.dur)
    if (means.current.length > 50000) means.current.splice(0, means.current.length - 50000)
  })
  // the drawing component sees only flights that have started (staggered ones wait with a negative age)
  const drops = useMemo(() => ({ get current() { return flights.current.filter((f) => f.age >= 0) as Drop[] } }) as React.MutableRefObject<Drop[]>, [])

  const popBars: BarSpec[] = useMemo(() => {
    const out: BarSpec[] = []
    const k = P.discrete ? 6 : 40
    for (let i = 0; i < k; i++) {
      const x = P.discrete ? i + 1 : P.range[0] + (i + 0.5) * ((P.range[1] - P.range[0]) / k)
      out.push({ x: sx(x), z: ZP, h: P.pdf(x) * (POP_H / (P.discrete ? 1 / 3 : Math.max(...Array.from({ length: 80 }, (_, j) => P.pdf(P.range[0] + (j / 79) * (P.range[1] - P.range[0])))))), color: '#94a3b8' })
    }
    return out
  }, [pop]) // eslint-disable-line react-hooks/exhaustive-deps
  const histBars: BarSpec[] = counts.map((_, i) => ({ x: sx(P.range[0] + (i + 0.5) * binW), z: ZH, h: heightOfBin(i), color: '#f59e0b' }))
  const curve = useMemo(() => Array.from({ length: 200 }, (_, i) => { const x = P.range[0] + (i / 199) * (P.range[1] - P.range[0]); return [sx(x), normPdf(x, P.mu, se) * hScale + 0.01, ZH] as [number, number, number] }), [pop, se, hScale]) // eslint-disable-line react-hooks/exhaustive-deps
  const trayPts = useMemo(() => tray.current.map((x, i) => [sx(x), 0.09, ZT + ((i % 5) - 2) * 0.13] as [number, number, number]), [tray.current.length, total.current]) // eslint-disable-line react-hooks/exhaustive-deps
  const N = means.current.length
  const mm = N ? mean(means.current) : NaN, ms = N > 1 ? sd(means.current) : NaN
  // standardised third moment of the means: skewness shrinks like 1/√n
  const skew = N > 2 ? means.current.reduce((s, x) => s + ((x - mm) / ms) ** 3, 0) / N : NaN
  const within1 = N ? means.current.filter((x) => Math.abs(x - P.mu) <= se).length / N : NaN
  return (
    <SimLayout
      camera={{ position: [0, 6.5, 9.5], target: [0, 0.8, 0], maxDistance: 40 }}
      scene={<group>
        <PlotFrame x={P.range} sx={sx} ticks={ticksFor(P.range[0], P.range[1], 8)} depth={5.4} z={0} xLabel='x' />
        <Bars bars={popBars} w={(W / (P.discrete ? 7 : 40)) * (P.discrete ? 0.4 : 0.85)} d={0.7} />
        <MLabel at={[-W / 2 - 0.4, -ZP, POP_H * 0.6]} small always>population</MLabel>
        <mesh position={[0, 0.03, ZT]} receiveShadow><boxGeometry args={[W, 0.06, 0.9]} /><meshStandardMaterial color='#e2e8f0' /></mesh>
        <MLabel at={[-W / 2 - 0.4, -ZT, 0.4]} small always>sample (n = {p.n})</MLabel>
        <Points3D points={trayPts} color='#0284c7' r={0.08} />
        {tray.current.length === p.n && <Marker x={sx(mean(tray.current))} h={0.9} z={ZT} depth={0.9} color='#e11d48' label={`x̄ = ${mean(tray.current).toFixed(2)}`} />}
        <Bars bars={histBars} w={(W / BINS) * 0.85} d={0.9} />
        <Line points={curve} color='#0284c7' lineWidth={3} />
        <MLabel at={[-W / 2 - 0.4, -ZH, 0.4]} small always>sample means</MLabel>
        <Drops drops={drops} r={0.08} />
      </group>}
      graph={<Graph title='Sample means: observed density and the normal approximation N(μ, σ²/n)' xLabel='x̄' yLabel='density' height={140}
        series={[{ label: `${N} sample means`, color: '#f59e0b', points: counts.flatMap((c, i) => { const d = N ? c / (N * binW) : 0; const x0 = P.range[0] + i * binW; return [[x0, d], [x0 + binW, d]] as [number, number][] }) }, { label: 'normal approximation', color: '#0284c7', points: curve.map(([x, y]) => [P.range[0] + ((x + W / 2) / W) * (P.range[1] - P.range[0]), (y - 0.01) / hScale] as [number, number]) }]}
        vlines={[{ x: P.mu, label: 'μ' }]} />}
      controls={<div className='space-y-3'>
        <Select label='Population' value={pop} options={POPS} onChange={(v) => { setPop(v); reset() }} />
        <Slider spec={spec('n')} value={p.n} onChange={(v) => { set('n', v); reset() }} />
        <Slider spec={spec('rate')} value={p.rate} onChange={(v) => set('rate', v)} />
        <Note>Press Play. Up to 8 samples per second every draw is animated; faster rates accumulate instantly. Changing n starts a new histogram.</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Samples (means collected)' value={N} digits={6} strong />
        <Readout label='Population μ, σ' value={`${P.mu.toFixed(3)}, ${P.sigma.toFixed(3)}`} />
        <Readout label='Mean of x̄ (→ μ)' value={mm} digits={4} />
        <Readout label='SD of x̄ (→ σ/√n)' value={ms} digits={4} />
        <Readout label='σ/√n' value={se} digits={4} />
        <Readout label='Skewness of x̄' value={skew} digits={3} />
        <Readout label='Share within μ ± σ/√n (normal: 0.683)' value={within1} digits={3} />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'>
        <li>The spread of the means shrinks like 1/√n: quadrupling n halves the standard error.</li>
        <li>Even for a skewed or bimodal population the means become bell-shaped as n grows; with n = 1 the histogram simply reproduces the population.</li>
      </ul>}
    />
  )
}
