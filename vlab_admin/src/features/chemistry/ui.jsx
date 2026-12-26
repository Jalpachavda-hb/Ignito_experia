import { useEffect, useState } from 'react'
import { AlertTriangle, Loader2 } from 'lucide-react'
import { CartesianGrid, Line, ResponsiveContainer, Scatter, ComposedChart, Tooltip, XAxis, YAxis, ReferenceLine } from 'recharts'
import { linearFit } from '@chemistry/engine/KineticsEngine.js'
import { cn } from '@/lib/utils'

export const Loading = ({ children = 'Loading…' }) => (
  <p role='status' className='flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground'><Loader2 className='h-4 w-4 animate-spin' />{children}</p>
)
export const Failed = ({ children, onRetry }) => (
  <div role='alert' className='mx-auto my-8 flex max-w-md flex-col items-center gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-center text-sm text-red-900'>
    <span className='flex items-center gap-2'><AlertTriangle className='h-4 w-4 shrink-0' />{children}</span>
    {onRetry && <button type='button' onClick={onRetry} className='rounded-md border border-red-300 bg-white px-3 py-1.5 font-medium'>Try again</button>}
  </div>
)

/** Loads data once per key and exposes { data, error, reload }. */
export function useLoad(fn, key = '') {
  const [state, setState] = useState({ data: null, error: null })
  const [round, setRound] = useState(0)
  useEffect(() => {
    let live = true
    setState({ data: null, error: null })
    fn().then((data) => live && setState({ data, error: null }), (e) => live && setState({ data: null, error: e.message || 'This could not be loaded.' }))
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, round])
  return { ...state, reload: () => setRound((n) => n + 1) }
}

/** Drag type of a chemical from the shelf list to the 3D bench. */
export const CHEMICAL_MIME = 'application/x-chemistry-chemical'
export const field = 'h-9 w-full rounded-md border border-input bg-white px-2.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring'
export const fieldAuto = field.replace('w-full', 'w-auto')
export const Field = ({ label, children, className }) => <label className={cn('block space-y-1 text-sm', className)}><span className='font-medium'>{label}</span>{children}</label>
export const Panel = ({ title, children, action, className }) => (
  <section className={cn('rounded-lg border bg-white p-4', className)}>
    {title && <div className='mb-2 flex items-center justify-between gap-2'><h3 className='font-semibold'>{title}</h3>{action}</div>}
    {children}
  </section>
)
export const Page = ({ title, intro, children, action, wide }) => (
  <div className={cn('mx-auto w-full space-y-5 p-4 sm:p-6', wide ? 'max-w-[1800px]' : 'max-w-7xl')}>
    <header className='flex flex-wrap items-end justify-between gap-3'><div><h1 className='text-2xl font-bold'>{title}</h1>{intro && <p className='mt-1 max-w-3xl text-sm text-muted-foreground'>{intro}</p>}</div>{action}</header>
    {children}
  </div>
)
export const Facts = ({ rows }) => (
  <dl className='grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm'>
    {rows.filter(([, v]) => v !== null && v !== undefined && v !== '').map(([k, v]) => <div key={k} className='contents'><dt className='text-muted-foreground'>{k}</dt><dd className='text-right font-medium'>{v}</dd></div>)}
  </dl>
)

const ACCURACY = {
  calculated: ['Calculated', 'Computed from published constants.'],
  approximate: ['Approximate', 'An educational model: trends are right, exact values are simplified.'],
  qualitative: ['Qualitative', 'Shows what is seen; amounts are indicative only.'],
}
export const Accuracy = ({ level }) => {
  const [label, help] = ACCURACY[level] || ACCURACY.approximate
  return <span title={help} className='inline-block rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-900'>{label}</span>
}

const SUP = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹', '-': '⁻' }
export const superscript = (n) => String(n).replace(/./g, (c) => SUP[c] || c)
export const configuration = (text) => text.replace(/([spdf])(\d+)/g, (_, l, n) => `${l}${superscript(n)}`)
const SUB = '₀₁₂₃₄₅₆₇₈₉'
/** CuSO4·5H2O -> CuSO₄·5H₂O */
export const formula = (text) => String(text || '').replace(/(?<=[A-Za-z)\]])\d+/g, (n) => [...n].map((d) => SUB[d]).join(''))
/** The tint of a liquid as seen against white. */
export const tint = (color, opacity) => `color-mix(in srgb, ${color} ${Math.round(opacity * 100)}%, white)`
/** Two decimals, without a negative zero. */
export const ph = (x) => (Math.round(x * 100) / 100 + 0).toFixed(2)
/** Significant figures with a readable power of ten. */
export function num(x, digits = 3) {
  if (x == null || !Number.isFinite(Number(x))) return '–'
  const n = Number(x)
  if (n !== 0 && (Math.abs(n) < 1e-3 || Math.abs(n) >= 1e5)) {
    const e = Math.floor(Math.log10(Math.abs(n)))
    return `${(n / 10 ** e).toFixed(digits - 1)} × 10${superscript(e)}`
  }
  return String(Number(n.toPrecision(digits)))
}
export const clock = (s) => `${s >= 3600 ? `${Math.floor(s / 3600)}:` : ''}${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`
export const dateTime = (d) => (d ? new Date(d).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '–')

// Validated categorical order (blue, orange, aqua); more series fall back to small, labelled groups.
const SERIES = ['#257de0', '#f47230', '#00b894']
const INK = '#55647a'

function ChartTip({ active, payload, xLabel, yLabel }) {
  const p = active && payload?.find((x) => x.payload?.y != null)?.payload
  if (!p) return null
  return <div className='rounded-md border bg-white px-2.5 py-1.5 text-xs shadow'>{p.label && <div className='font-medium'>{p.label}</div>}<div>{xLabel}: {num(p.x, 4)}</div><div>{yLabel}: {num(p.y, 4)}</div></div>
}

/** One y-axis; points as recorded, joined by a line, or with the least-squares line for fits. */
export function Graph({ points, xLabel, yLabel, fit = null, line = !fit, dots = true, series = null, marker = null, height = 240, name = yLabel }) {
  if (!points?.length) return <p className='rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground'>The graph appears as you record readings.</p>
  const groups = series ? [...new Set(points.map((p) => p[series]))].slice(0, 3) : [null]
  const data = [...points].sort((a, b) => a.x - b.x)
  const xs = data.map((p) => p.x)
  const lin = fit === 'line' && !series && data.length > 1 ? linearFit(data.map((p) => [p.x, p.y])) : null
  const fitLine = lin && Number.isFinite(lin.slope) ? [xs[0], xs[xs.length - 1]].map((x) => ({ x, fit: lin.intercept + lin.slope * x })) : null
  const tick = { fontSize: 11, fill: INK }
  return (
    <figure className='space-y-1'>
      {groups.length > 1 && <div className='flex flex-wrap gap-3 text-xs'>{groups.map((g, i) => <span key={g} className='flex items-center gap-1.5'><span className='h-2.5 w-2.5 rounded-full' style={{ background: SERIES[i] }} />{g}</span>)}</div>}
      <div style={{ height }} role='img' aria-label={`${name} against ${xLabel}, ${data.length} points`}>
        <ResponsiveContainer width='100%' height='100%'>
          <ComposedChart margin={{ top: 8, right: 14, bottom: 20, left: 4 }}>
            <CartesianGrid stroke='#e4eaf1' vertical={false} />
            <XAxis type='number' dataKey='x' domain={['auto', 'auto']} tick={tick} stroke='#b9c5d2' tickFormatter={(v) => num(v, 3)} label={{ value: xLabel, position: 'insideBottom', offset: -10, fontSize: 12, fill: INK }} allowDuplicatedCategory={false} />
            <YAxis type='number' domain={['auto', 'auto']} tick={tick} stroke='#b9c5d2' width={56} tickFormatter={(v) => num(v, 3)} label={{ value: yLabel, angle: -90, position: 'insideLeft', fontSize: 12, fill: INK, style: { textAnchor: 'middle' } }} />
            <Tooltip content={<ChartTip xLabel={xLabel} yLabel={yLabel} />} cursor={{ stroke: '#9fb0c3', strokeDasharray: '3 3' }} />
            {marker && <ReferenceLine x={marker.x} stroke='#14202e' strokeDasharray='4 3' label={{ value: marker.label, position: 'insideTopLeft', fontSize: 11, fill: '#14202e' }} />}
            {fitLine && <Line data={fitLine} dataKey='fit' stroke='#55647a' strokeWidth={2} strokeDasharray='6 4' dot={false} activeDot={false} isAnimationActive={false} />}
            {groups.map((g, i) => {
              const rows = g == null ? data : data.filter((p) => p[series] === g)
              return line
                ? <Line key={g ?? 'all'} data={rows} dataKey='y' stroke={SERIES[i]} strokeWidth={2} dot={dots && rows.length < 80 ? { r: 4, fill: SERIES[i], stroke: '#fff', strokeWidth: 1.5 } : false} isAnimationActive={false} />
                : <Scatter key={g ?? 'all'} data={rows} dataKey='y' fill={SERIES[i]} stroke='#fff' strokeWidth={1.5} isAnimationActive={false} />
            })}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      {lin && data.length > 2 && <figcaption className='text-sm text-muted-foreground'>Best straight line: slope {num(lin.slope, 4)}, intercept {num(lin.intercept, 4)}, R² = {lin.r2.toFixed(4)}</figcaption>}
    </figure>
  )
}
/** Draws the graph an experiment defines from its recorded points. */
export const ExperimentGraph = ({ graph, height }) =>
  graph && <Graph points={graph.points} xLabel={graph.xLabel} yLabel={graph.yLabel} fit={graph.fit} series={graph.series} height={height} name={graph.title} marker={graph.equivalence ? { x: graph.equivalence.ml, label: `Equivalence ${graph.equivalence.ml.toFixed(2)} mL` } : null} />

let webgl = null
export function hasWebGL() {
  if (webgl == null) {
    try { const c = document.createElement('canvas'); webgl = Boolean(c.getContext('webgl2') || c.getContext('webgl')) } catch { webgl = false }
  }
  return webgl
}
