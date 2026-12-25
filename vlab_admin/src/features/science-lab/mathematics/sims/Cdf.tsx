/**
 * Experiment 2 (Probability & Statistics): the cumulative distribution function. The density (or pmf) is a 3D
 * ribbon (or bars) in front; the CDF F(x) is drawn on the back wall. Sweeping x fills the area under the density,
 * and the CDF point rises by exactly that area.
 */
import { useMemo, useState } from 'react'
import { Line } from '@react-three/drei'
import { SimLayout } from '../../engine/Shell'
import { Note, Range as RangeInput, Readout, Segmented, Select, Toggle } from '../../engine/ui'
import { useSimFrame } from '../../engine/core'
import { Bars, lin, Marker, PlotFrame, Ribbon, ticksFor } from '../plots3d'
import { DISCRETE, distCdf, distPdf, distRange, type DistName, type DistParams } from '../science/stats'

const DISTS: { value: DistName; label: string }[] = [{ value: 'normal', label: 'Normal' }, { value: 'exponential', label: 'Exponential' }, { value: 'uniform', label: 'Uniform' }, { value: 'binomial', label: 'Binomial' }, { value: 'poisson', label: 'Poisson' }]
const W = 9, PDF_H = 2.6, CDF_H = 3.2, ZF = 0.8, ZB = -1.2

export default function Cdf() {
  const [dist, setDist] = useState<DistName>('normal')
  const [q, setQ] = useState<DistParams>({ mu: 0, sigma: 1, n: 12, p: 0.4, lambda: 3.5, a: -1, b: 3, rate: 0.8 })
  const range = distRange(dist, q)
  const [x, setX] = useState(0.5)
  const [ab, setAb] = useState<[number, number]>([-1, 1])
  const [showAb, setShowAb] = useState(true)
  const [dir, setDir] = useState<'up' | 'down'>('up')
  const discrete = DISCRETE[dist]
  const clampX = Math.max(range[0], Math.min(range[1], x))
  useSimFrame((dt) => setX((v) => { const nv = (v < range[0] || v >= range[1] ? range[0] : v) + dt * (range[1] - range[0]) / 7; return Math.min(range[1], nv) }))
  const sx = lin(range, [-W / 2, W / 2])
  const xs = useMemo(() => (discrete ? Array.from({ length: range[1] - range[0] + 1 }, (_, k) => range[0] + k) : Array.from({ length: 241 }, (_, i) => range[0] + (i / 240) * (range[1] - range[0]))), [range[0], range[1], discrete]) // eslint-disable-line react-hooks/exhaustive-deps
  const ys = xs.map((v) => distPdf(dist, v, q))
  const top = Math.max(...ys) || 1
  const sy = (v: number) => (v / top) * PDF_H
  const F = (v: number) => distCdf(dist, v, q)
  const [a, b] = ab
  const fill = (v: number) => (showAb && v > a && v <= b ? '#f59e0b' : v <= clampX ? '#0284c7' : null)
  // CDF curve on the back wall (step function for discrete variables)
  const cdfPts = useMemo(() => {
    const pts: [number, number, number][] = []
    const N = 300
    for (let i = 0; i <= N; i++) {
      const v = range[0] + (i / N) * (range[1] - range[0])
      if (discrete && i > 0) { const prev = range[0] + ((i - 1) / N) * (range[1] - range[0]); if (Math.floor(prev) !== Math.floor(v)) pts.push([sx(Math.floor(v)), F(Math.floor(v) - 1e-9) * CDF_H, ZB]) }
      pts.push([sx(v), F(v) * CDF_H, ZB])
    }
    return pts
  }, [dist, q, range[0], range[1]]) // eslint-disable-line react-hooks/exhaustive-deps
  const swept = cdfPts.filter((pt) => pt[0] <= sx(clampX) + 1e-9)
  const Fx = F(clampX)
  const Pab = F(b) - F(a)
  const bars = discrete ? xs.map((v) => ({ x: sx(v), z: ZF - 0.4, h: sy(distPdf(dist, v, q)), color: fill(v) ?? '#7dd3fc' })) : []
  const param = (k: keyof DistParams, label: string, min: number, max: number, step: number) => <RangeInput key={k} label={label} value={q[k]} min={min} max={max} step={step} onChange={(v) => setQ((o) => ({ ...o, [k]: v }))} />
  return (
    <SimLayout
      camera={{ position: [0.5, 4.5, 10], target: [0, 1.3, -0.3], maxDistance: 40 }}
      scene={<group>
        <PlotFrame x={range} sx={sx} ticks={ticksFor(range[0], range[1], 8)} y={[0, 1]} sy={(v) => v * CDF_H} yTicks={[0, 0.25, 0.5, 0.75, 1]} depth={2.6} z={-0.2} xLabel='x' yLabel='F(x)' />
        {discrete ? <Bars bars={bars} w={Math.min(0.5, (W / xs.length) * 0.7)} d={0.8} /> : <Ribbon xs={xs} ys={ys} sx={sx} sy={sy} z={ZF - 0.4} depth={0.8} fill={fill} color='#bae6fd' />}
        <Line points={cdfPts} color='#94a3b8' lineWidth={1.5} />
        {swept.length > 1 && <Line points={swept} color='#0284c7' lineWidth={4} />}
        <Marker x={sx(clampX)} h={Fx * CDF_H} color='#0284c7' z={ZB} depth={0.2} label={`F(${clampX.toFixed(2)}) = ${Fx.toFixed(4)}`} />
        <Line points={[[sx(clampX), 0, ZF], [sx(clampX), 0, ZB]]} color='#0284c7' lineWidth={1.5} dashed dashSize={0.1} gapSize={0.07} />
      </group>}
      controls={<div className='space-y-3'>
        <Select label='Distribution' value={dist} options={DISTS} onChange={(d) => { setDist(d); const r = distRange(d, q); setX(r[0] + (r[1] - r[0]) * 0.55); setAb([r[0] + (r[1] - r[0]) * 0.35, r[0] + (r[1] - r[0]) * 0.6]) }} />
        {dist === 'normal' && <>{param('mu', 'Mean μ', -3, 3, 0.05)}{param('sigma', 'SD σ', 0.3, 3, 0.05)}</>}
        {dist === 'exponential' && param('rate', 'Rate λ', 0.2, 4, 0.05)}
        {dist === 'uniform' && <>{param('a', 'a', -5, 4, 0.1)}{param('b', 'b', q.a + 0.2, 10, 0.1)}</>}
        {dist === 'binomial' && <>{param('n', 'n', 1, 40, 1)}{param('p', 'p', 0.01, 0.99, 0.01)}</>}
        {dist === 'poisson' && param('lambda', 'λ', 0.2, 20, 0.1)}
        <RangeInput label='x' value={clampX} min={range[0]} max={range[1]} step={discrete ? 1 : 0.01} onChange={setX} />
        <Toggle label='Show P(a < X ≤ b)' checked={showAb} onChange={setShowAb} />
        {showAb && <>
          <RangeInput label='a' value={a} min={range[0]} max={range[1]} step={discrete ? 1 : 0.01} onChange={(v) => setAb([Math.min(v, b), b])} />
          <RangeInput label='b' value={b} min={range[0]} max={range[1]} step={discrete ? 1 : 0.01} onChange={(v) => setAb([a, Math.max(v, a)])} />
        </>}
        <Segmented label='Quantile lookup' value={dir} onChange={setDir} options={[{ value: 'up', label: 'x → F(x)' }, { value: 'down', label: 'p → x' }]} />
        {dir === 'down' && <QuantileInput F={F} range={range} discrete={discrete} onX={setX} />}
        <Note>Press Play to sweep x from left to right: the blue area under the density always equals the height of the CDF.</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label={`F(${clampX.toFixed(2)}) = P(X ≤ x)`} value={Fx} digits={5} strong />
        <Readout label='P(X > x) = 1 − F(x)' value={1 - Fx} digits={5} />
        {showAb && <Readout label={`P(${a.toFixed(2)} < X ≤ ${b.toFixed(2)}) = F(b) − F(a)`} value={Pab} digits={5} />}
        {discrete && <Readout label={`P(X = ${Math.round(clampX)}) = jump of F`} value={distPdf(dist, Math.round(clampX), q)} digits={5} />}
        {!discrete && <Readout label='f(x) = F′(x)' value={distPdf(dist, clampX, q)} digits={5} />}
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'>
        <li>F rises from 0 to 1 and never decreases; it is steepest where the density is highest.</li>
        {discrete ? <li>For a discrete variable F is a step function: it jumps by P(X = k) at each value k and is flat in between.</li> : <li>For a continuous variable P(X = x) = 0 and F is continuous; the density is its derivative.</li>}
      </ul>}
    />
  )
}

function QuantileInput({ F, range, discrete, onX }: { F: (x: number) => number; range: [number, number]; discrete: boolean; onX: (x: number) => void }) {
  const [p, setP] = useState(0.9)
  // smallest x with F(x) ≥ p, by bisection (or scan for discrete)
  const find = (pp: number) => {
    if (discrete) { for (let k = range[0]; k <= range[1]; k++) if (F(k) >= pp - 1e-12) return k; return range[1] }
    let lo = range[0] - (range[1] - range[0]), hi = range[1] + (range[1] - range[0])
    for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (F(m) < pp) lo = m; else hi = m }
    return hi
  }
  return <div className='space-y-1'>
    <RangeInput label='Probability p' value={p} min={0.001} max={0.999} step={0.001} onChange={(v) => { setP(v); onX(Math.max(range[0], Math.min(range[1], find(v)))) }} />
    <Readout label={`Quantile x_p (F(x) ≥ ${p})`} value={find(p)} digits={5} />
  </div>
}
