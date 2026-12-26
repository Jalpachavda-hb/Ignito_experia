/** Lightweight SVG line chart for live scientific graphs (thousands of points, re-rendered at ~10 Hz). */
import { useId, useMemo } from 'react'
import { fmt } from './core'

export type GraphSeries = { label: string; color: string; points: [number, number][]; dashed?: boolean; width?: number; dots?: boolean }
export type GraphMarker = { x: number; y: number; label?: string; color?: string }

function niceTicks(min: number, max: number, count = 5): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return []
  if (max === min) { max = min + 1 }
  const span = max - min
  const step0 = span / count
  const mag = 10 ** Math.floor(Math.log10(step0))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= count) ?? 10 * mag
  const out: number[] = []
  for (let v = Math.ceil(min / step) * step; v <= max + step * 1e-9; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : v)
  return out
}

export function Graph({ series, xLabel, yLabel, xDomain, yDomain, markers = [], vlines = [], hlines = [], height = 180, title, legend = true }: {
  series: GraphSeries[]; xLabel: string; yLabel: string; xDomain?: [number, number]; yDomain?: [number, number]
  markers?: GraphMarker[]; vlines?: { x: number; label?: string; color?: string }[]; hlines?: { y: number; label?: string; color?: string }[]
  height?: number; title?: string; legend?: boolean
}) {
  const cid = useId().replace(/:/g, '')
  const W = 520, H = height, L = 52, R = 12, T = title ? 22 : 10, B = 34
  const [x0, x1, y0, y1] = useMemo(() => {
    let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity
    for (const s of series) for (const [x, y] of s.points) {
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue
      if (x < a) a = x; if (x > b) b = x; if (y < c) c = y; if (y > d) d = y
    }
    for (const m of markers) { a = Math.min(a, m.x); b = Math.max(b, m.x); c = Math.min(c, m.y); d = Math.max(d, m.y) }
    if (!Number.isFinite(a)) { a = 0; b = 1; c = 0; d = 1 }
    if (xDomain) { a = xDomain[0]; b = xDomain[1] }
    if (yDomain) { c = yDomain[0]; d = yDomain[1] } else { const pad = (d - c) * 0.08 || Math.abs(d) * 0.1 || 1; c -= pad; d += pad }
    if (b === a) b = a + 1
    return [a, b, c, d]
  }, [series, markers, xDomain, yDomain])
  const sx = (x: number) => L + ((x - x0) / (x1 - x0)) * (W - L - R)
  const sy = (y: number) => T + (1 - (y - y0) / (y1 - y0)) * (H - T - B)
  const xt = niceTicks(x0, x1, 6), yt = niceTicks(y0, y1, 4)
  const clampY = (y: number) => Math.max(T - 2, Math.min(H - B + 2, sy(y)))
  return (
    <figure className='w-full'>
      <svg viewBox={`0 0 ${W} ${H}`} className='h-auto w-full select-none' role='img' aria-label={title || `${yLabel} against ${xLabel}`}>
        {title && <text x={L} y={14} className='fill-slate-700 text-[11px] font-semibold'>{title}</text>}
        <rect x={L} y={T} width={W - L - R} height={H - T - B} fill='#fff' stroke='#e2e8f0' />
        {xt.map((v) => <g key={`x${v}`}><line x1={sx(v)} x2={sx(v)} y1={T} y2={H - B} stroke='#f1f5f9' /><text x={sx(v)} y={H - B + 12} textAnchor='middle' className='fill-slate-500 text-[9px]'>{fmt(v, 3)}</text></g>)}
        {yt.map((v) => <g key={`y${v}`}><line x1={L} x2={W - R} y1={sy(v)} y2={sy(v)} stroke='#f1f5f9' /><text x={L - 4} y={sy(v) + 3} textAnchor='end' className='fill-slate-500 text-[9px]'>{fmt(v, 3)}</text></g>)}
        {y0 < 0 && y1 > 0 && <line x1={L} x2={W - R} y1={sy(0)} y2={sy(0)} stroke='#94a3b8' strokeWidth={0.8} />}
        <text x={(L + W - R) / 2} y={H - 4} textAnchor='middle' className='fill-slate-600 text-[10px]'>{xLabel}</text>
        <text transform={`translate(11 ${(T + H - B) / 2}) rotate(-90)`} textAnchor='middle' className='fill-slate-600 text-[10px]'>{yLabel}</text>
        <clipPath id={`g${cid}`}><rect x={L} y={T} width={W - L - R} height={H - T - B} /></clipPath>
        <g clipPath={`url(#g${cid})`}>
          {hlines.map((h, i) => <line key={`h${i}`} x1={L} x2={W - R} y1={sy(h.y)} y2={sy(h.y)} stroke={h.color || '#94a3b8'} strokeDasharray='4 3' />)}
          {vlines.map((v, i) => <line key={`v${i}`} x1={sx(v.x)} x2={sx(v.x)} y1={T} y2={H - B} stroke={v.color || '#94a3b8'} strokeDasharray='4 3' />)}
          {series.map((s, i) => s.points.length > 0 && (s.dots
            ? s.points.map(([x, y], j) => <circle key={`${i}-${j}`} cx={sx(x)} cy={clampY(y)} r={3} fill={s.color} />)
            : <polyline key={i} fill='none' stroke={s.color} strokeWidth={s.width ?? 1.8} strokeDasharray={s.dashed ? '5 4' : undefined} strokeLinejoin='round'
              points={s.points.filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y)).map(([x, y]) => `${sx(x).toFixed(1)},${clampY(y).toFixed(1)}`).join(' ')} />))}
          {markers.map((m, i) => <g key={`m${i}`}><circle cx={sx(m.x)} cy={sy(m.y)} r={4} fill={m.color || '#0f766e'} stroke='#fff' strokeWidth={1.5} />{m.label && <text x={sx(m.x) + 6} y={sy(m.y) - 6} className='fill-slate-700 text-[9px] font-medium'>{m.label}</text>}</g>)}
        </g>
        {hlines.map((h, i) => h.label && <text key={`hl${i}`} x={W - R - 2} y={sy(h.y) - 3} textAnchor='end' className='fill-slate-500 text-[9px]'>{h.label}</text>)}
        {vlines.map((v, i) => v.label && <text key={`vl${i}`} x={sx(v.x) + 3} y={T + 10} className='fill-slate-500 text-[9px]'>{v.label}</text>)}
      </svg>
      {legend && series.length > 1 && (
        <figcaption className='flex flex-wrap gap-x-3 gap-y-1 px-1 text-[10px] text-slate-600'>
          {series.map((s) => <span key={s.label} className='flex items-center gap-1'><span className='inline-block h-0.5 w-3' style={{ background: s.color }} />{s.label}</span>)}
        </figcaption>
      )}
    </figure>
  )
}
