/** 2D Lewis structures (SVG): bonding pairs as lines, lone pairs as dots, formal charges. */
import type { LewisInfo, Ligand } from '../science/vsepr'
import { ligandLonePairs } from '../science/vsepr'
import type { Structure } from '../science/molecules'

const R = 44
const toRad = (d: number) => (d * Math.PI) / 180
const LIG_ANGLES: Record<number, number[]> = { 1: [0], 2: [180, 0], 3: [90, 210, 330], 4: [90, 180, 270, 0], 5: [90, 162, 234, 306, 18], 6: [90, 150, 210, 270, 330, 30] }

function BondLines({ x1, y1, x2, y2, order, trim = 12 }: { x1: number; y1: number; x2: number; y2: number; order: number; trim?: number }) {
  const dx = x2 - x1, dy = y2 - y1, l = Math.hypot(dx, dy) || 1
  const ux = dx / l, uy = dy / l, px = -uy, py = ux
  const n = order >= 2.5 ? 3 : order >= 1.5 ? 2 : 1
  const offs = n === 1 ? [0] : n === 2 ? [-2.6, 2.6] : [-4, 0, 4]
  return <>{offs.map((o, i) => <line key={i} x1={x1 + ux * trim + px * o} y1={y1 + uy * trim + py * o} x2={x2 - ux * trim + px * o} y2={y2 - uy * trim + py * o} stroke='#0f172a' strokeWidth={1.6} strokeDasharray={order === 1.5 && i === 1 ? '3 2' : undefined} />)}</>
}

function Pair({ x, y, ang, d = 13 }: { x: number; y: number; ang: number; d?: number }) {
  const cx = x + Math.cos(toRad(ang)) * d, cy = y - Math.sin(toRad(ang)) * d
  const px = -Math.sin(toRad(ang)) * 3, py = -Math.cos(toRad(ang)) * 3
  return <><circle cx={cx + px} cy={cy + py} r={1.7} fill='#7c3aed' /><circle cx={cx - px} cy={cy - py} r={1.7} fill='#7c3aed' /></>
}

const fc = (v: number) => (v === 0 ? '' : v > 0 ? (v === 1 ? '+' : `${v}+`) : v === -1 ? '−' : `${-v}−`)

/** Lewis structure of a single-centre molecule or ion. */
export function LewisDiagram({ central, ligands, lone, charge, info }: { central: string; ligands: Ligand[]; lone: number; charge: number; info: LewisInfo }) {
  const n = ligands.length
  const angles = LIG_ANGLES[n] ?? []
  // Central lone pairs go to the compass directions furthest from any bond.
  const free = [0, 45, 90, 135, 180, 225, 270, 315].map((a) => ({ a, gap: Math.min(...angles.map((b) => Math.abs(((a - b + 540) % 360) - 180)), 360) })).sort((x, y) => y.gap - x.gap)
  const lpAngles: number[] = []
  for (const f of free) { if (lpAngles.length >= lone) break; if (lpAngles.every((a) => Math.abs(((a - f.a + 540) % 360) - 180) >= 60)) lpAngles.push(f.a) }
  const size = 150
  return (
    <figure className='rounded-lg border border-slate-200 bg-white/95 p-2 shadow-sm'>
      <figcaption className='mb-1 text-[10px] font-semibold tracking-wide text-slate-500 uppercase'>Lewis structure</figcaption>
      <svg viewBox={`${-size / 2} ${-size / 2} ${size} ${size}`} width={size} height={size} role='img' aria-label='Lewis structure'>
        {charge !== 0 && <>
          <path d={`M${-size / 2 + 8} ${-size / 2 + 6} h-4 v${size - 12} h4`} fill='none' stroke='#0f172a' />
          <path d={`M${size / 2 - 14} ${-size / 2 + 6} h4 v${size - 12} h-4`} fill='none' stroke='#0f172a' />
          <text x={size / 2 - 9} y={-size / 2 + 12} fontSize={10} fill='#0f172a'>{fc(charge)}</text>
        </>}
        {ligands.map((l, i) => {
          const a = angles[i], x = Math.cos(toRad(a)) * R, y = -Math.sin(toRad(a)) * R
          const lps = ligandLonePairs(l)
          const outward = [a, a + 90, a - 90, a + 180].slice(0, lps)
          return (
            <g key={i}>
              <BondLines x1={0} y1={0} x2={x} y2={y} order={l.order} />
              <text x={x} y={y + 4} textAnchor='middle' fontSize={12} fontWeight={600} fill='#0f172a'>{l.el}</text>
              {outward.map((oa, k) => <Pair key={k} x={x} y={y} ang={oa} />)}
              {info.ligandFC[i] !== 0 && <text x={x + 9} y={y - 7} fontSize={8} fill='#be123c'>{fc(info.ligandFC[i])}</text>}
            </g>
          )
        })}
        <text x={0} y={4} textAnchor='middle' fontSize={13} fontWeight={700} fill='#0f766e'>{central}</text>
        {lpAngles.map((a, k) => <Pair key={k} x={0} y={0} ang={a} />)}
        {info.centralFC !== 0 && <text x={9} y={-8} fontSize={8} fill='#be123c'>{fc(info.centralFC)}</text>}
      </svg>
      <div className='text-[10px] text-slate-500'>{info.totalValence} valence electrons</div>
    </figure>
  )
}

/** Lewis-style projection of a multi-centre structure onto its best-fit plane. */
export function LewisProjection({ s, lonePairs }: { s: Structure; lonePairs: number[] }) {
  // Principal axes by power iteration on the covariance matrix.
  const pts = s.atoms.map((a) => a.pos)
  const c = pts.reduce<number[]>((acc, p) => acc.map((v, i) => v + p[i] / pts.length), [0, 0, 0])
  const X = pts.map((p) => p.map((v, i) => v - c[i]))
  const cov = [0, 1, 2].map((i) => [0, 1, 2].map((j) => X.reduce((a, p) => a + p[i] * p[j], 0)))
  const power = (m: number[][], deflate?: number[]) => {
    let v = [0.6, 0.5, 0.62]
    for (let k = 0; k < 60; k++) {
      let w = [0, 1, 2].map((i) => m[i][0] * v[0] + m[i][1] * v[1] + m[i][2] * v[2])
      if (deflate) { const d = w[0] * deflate[0] + w[1] * deflate[1] + w[2] * deflate[2]; w = w.map((x, i) => x - d * deflate[i]) }
      const l = Math.hypot(...w) || 1; v = w.map((x) => x / l)
    }
    return v
  }
  const e1 = power(cov), e2 = power(cov, e1)
  const P = X.map((p) => [p[0] * e1[0] + p[1] * e1[1] + p[2] * e1[2], p[0] * e2[0] + p[1] * e2[1] + p[2] * e2[2]])
  const span = Math.max(1, ...P.map((p) => Math.max(Math.abs(p[0]), Math.abs(p[1]))))
  const k = 62 / span, size = 160
  const xy = P.map(([x, y]) => [x * k, -y * k])
  return (
    <figure className='rounded-lg border border-slate-200 bg-white/95 p-2 shadow-sm'>
      <figcaption className='mb-1 text-[10px] font-semibold tracking-wide text-slate-500 uppercase'>Lewis structure (projected)</figcaption>
      <svg viewBox={`${-size / 2} ${-size / 2} ${size} ${size}`} width={size} height={size} role='img' aria-label='Lewis structure'>
        {s.bonds.map((b, i) => <BondLines key={i} x1={xy[b.a][0]} y1={xy[b.a][1]} x2={xy[b.b][0]} y2={xy[b.b][1]} order={b.order} trim={8} />)}
        {s.atoms.map((a, i) => {
          const nb = s.bonds.filter((b) => b.a === i || b.b === i).map((b) => (b.a === i ? b.b : b.a))
          const avg = nb.reduce((acc, j) => [acc[0] + xy[j][0] - xy[i][0], acc[1] + xy[j][1] - xy[i][1]], [0, 0])
          const away = (Math.atan2(avg[1], -avg[0]) * 180) / Math.PI
          const lpA = [away, away + 70, away - 70, away + 140].slice(0, lonePairs[i])
          return <g key={i}><text x={xy[i][0]} y={xy[i][1] + 4} textAnchor='middle' fontSize={11} fontWeight={600} fill='#0f172a'>{a.el}</text>{lpA.map((ang, j) => <Pair key={j} x={xy[i][0]} y={xy[i][1]} ang={ang} d={10} />)}</g>
        })}
      </svg>
    </figure>
  )
}
