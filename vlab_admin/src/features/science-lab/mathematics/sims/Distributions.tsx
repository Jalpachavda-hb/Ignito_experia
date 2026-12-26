/**
 * Experiment 4 (Probability & Statistics): the standard distributions as 3D families. The surface (or bar field)
 * shows f(x; θ) for a whole range of one parameter θ (depth axis); the current θ is the highlighted slice, which
 * glides across the family as the slider moves. Samples from the current distribution build a histogram.
 */
import { useMemo, useRef, useState } from 'react'
import { SimLayout } from '../../engine/Shell'
import { Graph } from '../../engine/Graph'
import { Note, Readout, Select, Slider } from '../../engine/ui'
import { useOnReset, useParams, useSimFrame, useTicker } from '../../engine/core'
import { Bars, lin, PlotFrame, Surface, ticksFor, type BarSpec } from '../plots3d'
import { describe, DISCRETE, distMoments, distPdf, distSample, histogram, makeRng, type DistName, type DistParams } from '../science/stats'
import { MLabel } from '../scene'

const DISTS: { value: DistName; label: string }[] = [{ value: 'normal', label: 'Normal N(μ, σ²)' }, { value: 'binomial', label: 'Binomial B(n, p)' }, { value: 'poisson', label: 'Poisson P(λ)' }, { value: 'uniform', label: 'Uniform U(a, b)' }, { value: 'exponential', label: 'Exponential Exp(λ)' }]
const W = 9, D = 6, H = 3
/** The family parameter shown along the depth axis, its range, and the x window. */
const FAMILY: Record<DistName, { key: keyof DistParams; label: string; range: (q: DistParams) => [number, number]; x: (q: DistParams) => [number, number] }> = {
  normal: { key: 'sigma', label: 'σ', range: () => [0.3, 3], x: () => [-7, 7] },
  binomial: { key: 'p', label: 'p', range: () => [0.05, 0.95], x: (q) => [0, q.n] },
  poisson: { key: 'lambda', label: 'λ', range: () => [0.5, 20], x: () => [0, 32] },
  // b runs from a + 1 (density 1) to a + 10 (density 0.1), so the plateau heights stay comparable
  uniform: { key: 'b', label: 'b', range: (q) => [q.a + 1, q.a + 10], x: (q) => [q.a - 2, q.a + 11] },
  exponential: { key: 'rate', label: 'λ', range: () => [0.2, 4], x: () => [0, 6] },
}

export default function Distributions() {
  const { p, set, spec } = useParams()
  const [dist, setDist] = useState<DistName>('normal')
  useTicker(8)
  const q: DistParams = { mu: p.mu, sigma: p.sigma, n: p.n, p: p.p, lambda: p.lambda, a: p.a, b: Math.max(p.b, p.a + 0.2), rate: p.rate }
  const fam = { ...FAMILY[dist], range: FAMILY[dist].range(q) }
  const xr = fam.x(q)
  const discrete = DISCRETE[dist]
  const cur = Math.max(fam.range[0], Math.min(fam.range[1], q[fam.key]))
  const sx = lin(xr, [-W / 2, W / 2])
  const zOf = (theta: number) => D / 2 - ((theta - fam.range[0]) / (fam.range[1] - fam.range[0])) * D

  // samples
  const rng = useRef(makeRng(9))
  const data = useRef<number[]>([])
  const reset = () => { data.current = [] }
  useOnReset(reset)
  useSimFrame((dt) => { const k = Math.max(1, Math.round(dt * 200)); for (let i = 0; i < k; i++) data.current.push(distSample(dist, q, rng.current)); if (data.current.length > 20000) data.current.splice(0, data.current.length - 20000) })

  // global height normalisation over the visible family
  const top = useMemo(() => {
    let m = 0
    for (let j = 0; j <= 24; j++) {
      const th = fam.range[0] + (j / 24) * (fam.range[1] - fam.range[0])
      const qq = { ...q, [fam.key]: th }
      for (let i = 0; i <= 120; i++) { const x = xr[0] + (i / 120) * (xr[1] - xr[0]); const v = distPdf(dist, discrete ? Math.round(x) : x, qq); if (Number.isFinite(v)) m = Math.max(m, v) }
    }
    return m || 1
  }, [dist, q.mu, q.n, q.a, xr[0], xr[1]]) // eslint-disable-line react-hooks/exhaustive-deps
  const hScale = H / top

  // discrete families: a field of bars (rows = parameter values); current row in amber
  const bars: BarSpec[] = useMemo(() => {
    if (!discrete) return []
    const rows = dist === 'binomial' ? 19 : 20
    const out: BarSpec[] = []
    const kMax = Math.min(xr[1], dist === 'binomial' ? q.n : 32)
    for (let j = 0; j < rows; j++) {
      const th = fam.range[0] + (j / (rows - 1)) * (fam.range[1] - fam.range[0])
      for (let k = 0; k <= kMax; k++) out.push({ x: sx(k), z: zOf(th), h: distPdf(dist, k, { ...q, [fam.key]: th }) * hScale, color: '#bae6fd' })
    }
    for (let k = 0; k <= kMax; k++) out.push({ x: sx(k), z: zOf(cur) + 0.001, h: distPdf(dist, k, q) * hScale, color: '#f59e0b', d: 0.22 })
    return out
  }, [dist, q.n, q.p, q.lambda, hScale]) // eslint-disable-line react-hooks/exhaustive-deps

  const mom = distMoments(dist, q)
  const ds = data.current.length > 1 ? describe(data.current.slice(-5000)) : null
  // histogram vs exact
  const bins = discrete ? Math.min(60, xr[1] - xr[0] + 1) : 50
  const lo = discrete ? xr[0] - 0.5 : xr[0], hi = discrete ? xr[0] + bins - 0.5 : xr[1]
  const hist = histogram(data.current, lo, hi, bins), bw = (hi - lo) / bins, n = data.current.length
  const exact = discrete ? Array.from({ length: bins }, (_, i) => [lo + (i + 0.5) * bw, distPdf(dist, xr[0] + i, q)] as [number, number]) : Array.from({ length: 200 }, (_, i) => { const x = xr[0] + (i / 199) * (xr[1] - xr[0]); return [x, distPdf(dist, x, q)] as [number, number] })
  const histPts = hist.flatMap((c, i) => { const d = n ? c / (n * bw) * (discrete ? bw : 1) : 0; return [[lo + i * bw, d], [lo + (i + 1) * bw, d]] as [number, number][] })
  return (
    <SimLayout
      camera={{ position: [7, 6.5, 9], target: [0, 1, 0], maxDistance: 40 }}
      scene={<group>
        <PlotFrame x={xr} sx={sx} ticks={ticksFor(xr[0], xr[1], 8)} depth={D} xLabel='x' />
        {discrete ? <Bars bars={bars} w={Math.min(0.32, (W / (xr[1] - xr[0] + 1)) * 0.7)} d={0.16} max={1500} /> : (
          <Surface key={dist} f={(x, th) => distPdf(dist, x, { ...q, [fam.key]: th })} u={xr} v={fam.range} w={W} d={D} n={72} scale={hScale} maxH={H}
            deps={[dist, q.mu, q.a, hScale, cur]} opacity={0.9} highlight={(_, th) => (Math.abs(th - cur) <= (fam.range[1] - fam.range[0]) / 72 ? '#f59e0b' : null)} />
        )}
        <MLabel at={[W / 2 + 0.6, -zOf(cur) * 1, 0.2]} color='#b45309' always>{fam.label} = {cur.toFixed(2)}</MLabel>
        <MLabel at={[-W / 2 - 0.7, -D / 2, 0]} small>{fam.label} = {+fam.range[0].toFixed(2)}</MLabel>
        <MLabel at={[-W / 2 - 0.7, D / 2, 0]} small>{fam.label} = {+fam.range[1].toFixed(2)}</MLabel>
      </group>}
      graph={<Graph title='Samples from the current distribution and the exact pmf/pdf' xLabel='x' yLabel={discrete ? 'probability' : 'density'} height={140}
        series={[{ label: `samples (${n})`, color: '#f59e0b', points: histPts }, { label: 'exact', color: '#0284c7', points: exact, dots: discrete }]} />}
      controls={<div className='space-y-3'>
        <Select label='Distribution' value={dist} options={DISTS} onChange={(d) => { setDist(d); reset() }} />
        {dist === 'normal' && <><Slider spec={spec('mu')} value={p.mu} onChange={(v) => set('mu', v)} /><Slider spec={spec('sigma')} value={p.sigma} onChange={(v) => set('sigma', v)} /></>}
        {dist === 'binomial' && <><Slider spec={spec('n')} value={p.n} onChange={(v) => set('n', v)} /><Slider spec={spec('p')} value={p.p} onChange={(v) => set('p', v)} /></>}
        {dist === 'poisson' && <Slider spec={spec('lambda')} value={p.lambda} onChange={(v) => set('lambda', v)} />}
        {dist === 'uniform' && <><Slider spec={spec('a')} value={p.a} onChange={(v) => set('a', v)} /><Slider spec={spec('b')} value={p.b} onChange={(v) => set('b', v)} /></>}
        {dist === 'exponential' && <Slider spec={spec('rate')} value={p.rate} onChange={(v) => set('rate', v)} />}
        <Note>The depth axis runs through values of {fam.label}; the orange slice is the current distribution. Press Play to draw samples.</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Mean (exact)' value={mom.mean} digits={4} strong />
        <Readout label='Variance (exact)' value={mom.variance} digits={4} />
        <Readout label='Skewness, excess kurtosis' value={`${mom.skewness.toFixed(3)}, ${mom.kurtosis.toFixed(3)}`} />
        {ds && <><Readout label='Sample mean' value={ds.mean} digits={4} /><Readout label='Sample variance' value={ds.variance} digits={4} /></>}
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'>
        {dist === 'normal' && <li>σ spreads the bell and lowers its peak 1/(σ√2π); μ only shifts it. The area stays 1.</li>}
        {dist === 'binomial' && <li>B(n, p) is symmetric at p = 0.5 and skewed otherwise; for large n it approaches the normal shape (np ± √(np(1−p))).</li>}
        {dist === 'poisson' && <li>Mean and variance are both λ; as λ grows the distribution becomes more symmetric and normal-like.</li>}
        {dist === 'uniform' && <li>The density is the constant 1/(b − a) on [a, b]: a wider interval means a lower plateau.</li>}
        {dist === 'exponential' && <li>Memoryless: P(X &gt; s + t | X &gt; s) = P(X &gt; t). A higher rate λ concentrates the mass near 0.</li>}
      </ul>}
    />
  )
}
