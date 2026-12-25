/**
 * Experiment 8 (Probability & Statistics): hypothesis testing for a mean. The null distribution of the test
 * statistic is a 3D ribbon with the critical region (α) in red; Run test drives the statistic onto the axis and
 * shades the p-value region. Behind it, the distribution under a true mean μ₁ shows β and the power.
 */
import { useEffect, useMemo, useState } from 'react'
import { Play } from 'lucide-react'
import { SimLayout } from '../../engine/Shell'
import { Btn, Note, Readout, Segmented, Slider, Toggle } from '../../engine/ui'
import { useParams } from '../../engine/core'
import { lin, Marker, PlotFrame, Ribbon, ticksFor } from '../plots3d'
import { meanTest, normPdf, tPdf, zPower, type Tail } from '../science/stats'
import { MLabel } from '../scene'

const W = 9, R: [number, number] = [-5, 5], H = 2.6

export default function Hypothesis() {
  const { p, set, spec } = useParams()
  const [tail, setTail] = useState<Tail>('two')
  const [kind, setKind] = useState<'z' | 't'>('z')
  const [showAlt, setShowAlt] = useState(true)
  const [revealed, setRevealed] = useState(false)
  const n = Math.round(p.n)
  const res = meanTest(p.xbar, p.mu0, p.s, n, p.alpha, tail, kind === 'z')
  // any change hides the result until the test is run again
  useEffect(() => { setRevealed(false) }, [p.xbar, p.mu0, p.s, n, p.alpha, tail, kind])
  useEffect(() => { const id = setTimeout(() => setRevealed(true), 600); return () => clearTimeout(id) }, [])
  const pdf = (x: number) => (kind === 'z' ? normPdf(x) : tPdf(x, res.df))
  const sx = lin(R, [-W / 2, W / 2]), sy = (v: number) => (v / 0.4) * H
  const xs = useMemo(() => Array.from({ length: 321 }, (_, i) => R[0] + (i / 320) * (R[1] - R[0])), [])
  const ys = xs.map(pdf)
  const crit = res.crit
  const inCrit = (x: number) => (tail === 'two' ? x <= crit[0] || x >= crit[1] : tail === 'left' ? x <= crit[0] : x >= crit[0])
  const moreExtreme = (x: number) => (tail === 'two' ? Math.abs(x) >= Math.abs(res.stat) : tail === 'left' ? x <= res.stat : x >= res.stat)
  const fill = (x: number) => (revealed && moreExtreme(x) ? (inCrit(x) ? '#b91c1c' : '#f59e0b') : inCrit(x) ? '#fca5a5' : null)
  // the statistic's distribution if the true mean were μ₁ (σ treated as known): N(δ, 1)
  const delta = (p.mu1 - p.mu0) / (p.s / Math.sqrt(n))
  const altYs = xs.map((x) => normPdf(x, delta, 1))
  const altFill = (x: number) => (inCrit(x) ? '#22c55e' : '#c4b5fd')
  const power = zPower(p.mu0, p.mu1, p.s, n, p.alpha, tail)
  const statShown = Math.max(R[0], Math.min(R[1], res.stat))
  return (
    <SimLayout
      animated={false}
      camera={{ position: [0, 5, 9.5], target: [0, 1, -0.5], maxDistance: 40 }}
      scene={<group>
        <PlotFrame x={R} sx={sx} ticks={ticksFor(R[0], R[1], 10)} depth={showAlt ? 3.6 : 1.8} z={showAlt ? -0.8 : 0} xLabel={kind === 'z' ? 'z' : 't'} />
        <Ribbon xs={xs} ys={ys} sx={sx} sy={sy} z={0.3} depth={0.8} color='#bae6fd' fill={fill} />
        <MLabel at={[R[0] * 0.9 + 0.2, -0.3, 1.3]} color='#0369a1' always>H₀: μ = {p.mu0}</MLabel>
        {crit.map((c, i) => <Marker key={i} x={sx(c)} h={sy(pdf(c)) + 0.9} z={0.3} depth={0.9} radius={0.015} color='#dc2626' label={`${kind}* = ${c.toFixed(3)}`} />)}
        <Marker x={revealed ? sx(statShown) : sx(0)} h={revealed ? H + 0.6 : 0.01} z={0.3} depth={1} color='#0f172a' label={revealed ? `${kind} = ${res.stat.toFixed(3)}` : undefined} />
        {showAlt && <>
          <Ribbon xs={xs} ys={altYs} sx={sx} sy={sy} z={-1.6} depth={0.8} color='#c4b5fd' fill={altFill} opacity={0.85} />
          <MLabel at={[sx(Math.max(R[0] + 0.5, Math.min(R[1] - 0.5, delta))), 1.6, H + 0.4]} color='#6d28d9' always>if μ = {p.mu1}</MLabel>
        </>}
      </group>}
      controls={<div className='space-y-3'>
        <Segmented label='Alternative H₁' value={tail} onChange={setTail} options={[{ value: 'two', label: 'μ ≠ μ₀' }, { value: 'left', label: 'μ < μ₀' }, { value: 'right', label: 'μ > μ₀' }]} />
        <Segmented label='Test' value={kind} onChange={setKind} options={[{ value: 'z', label: 'z (σ known)' }, { value: 't', label: 't (σ estimated by s)' }]} />
        <Slider spec={spec('mu0')} value={p.mu0} onChange={(v) => set('mu0', v)} />
        <Slider spec={spec('xbar')} value={p.xbar} onChange={(v) => set('xbar', v)} />
        <Slider spec={spec('s')} value={p.s} onChange={(v) => set('s', v)} label={kind === 'z' ? 'Population SD σ' : 'Sample SD s'} />
        <Slider spec={spec('n')} value={p.n} onChange={(v) => set('n', Math.round(v))} />
        <Slider spec={spec('alpha')} value={p.alpha} onChange={(v) => set('alpha', v)} />
        <Btn tone='primary' onClick={() => { setRevealed(false); setTimeout(() => setRevealed(true), 60) }}><Play className='h-3.5 w-3.5' />Run test</Btn>
        <Toggle label='Show the distribution under μ₁ (power)' checked={showAlt} onChange={setShowAlt} />
        {showAlt && <Slider spec={spec('mu1')} value={p.mu1} onChange={(v) => set('mu1', v)} />}
        <Note>Light red: critical region (area α). After Run test, orange/dark red: the p-value region — results at least as extreme as the one observed.</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label={`Test statistic ${kind}`} value={res.stat} digits={4} strong />
        <Readout label='Standard error' value={res.se} digits={4} />
        <Readout label='Critical value(s)' value={crit.map((c) => c.toFixed(4)).join(', ')} />
        <Readout label='p-value' value={res.p} digits={4} strong />
        <Readout label='Decision at α' value={res.reject ? `Reject H₀ (p < ${p.alpha})` : `Do not reject H₀ (p ≥ ${p.alpha})`} />
        {kind === 't' && <Readout label='Degrees of freedom' value={res.df} digits={4} />}
        {showAlt && <><Readout label='Power 1 − β (z approximation)' value={power} digits={4} /><Readout label='β = P(type II error)' value={1 - power} digits={4} /></>}
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'>
        <li>Rejecting H₀ ⇔ the statistic falls in the critical region ⇔ p &lt; α. α is the probability of a type I error.</li>
        <li>A larger n shrinks the standard error: the same difference x̄ − μ₀ gives a larger statistic and the power rises.</li>
        {tail !== 'two' && <li>A one-sided test puts all of α in one tail: easier to reject in that direction, impossible in the other.</li>}
      </ul>}
    />
  )
}
