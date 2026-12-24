/**
 * Experiment 7 (Probability & Statistics): estimation and confidence intervals. Samples of size n are drawn from
 * N(μ, σ²); each interval x̄ ± z·σ/√n (or ± t·s/√n) becomes a rod in a 3D forest — green when it covers μ, red when
 * it misses. The long-run coverage approaches the confidence level.
 */
import { useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { SimLayout } from '../../engine/Shell'
import { Graph } from '../../engine/Graph'
import { Btn, Note, Readout, Segmented, Slider } from '../../engine/ui'
import { useOnReset, useParams, useSimFrame, useTicker } from '../../engine/core'
import { lin, PlotFrame, Ribbon, ticksFor } from '../plots3d'
import { makeRng, mean, meanCI, normPdf, randNormal, sd } from '../science/stats'
import { MLabel } from '../scene'

type Interval = { id: number; lo: number; hi: number; xbar: number; hit: boolean }
const W = 9, SHOW = 100, GAP = 0.085, RATE = 3

export default function Estimation() {
  const { p, set, spec } = useParams()
  useTicker(10)
  const [known, setKnown] = useState<'z' | 't'>('z')
  const rng = useRef(makeRng(77))
  const list = useRef<Interval[]>([])
  const stats = useRef({ total: 0, hits: 0, width: 0, curve: [] as [number, number][] })
  const owed = useRef(0)
  const reset = () => { list.current = []; stats.current = { total: 0, hits: 0, width: 0, curve: [] }; owed.current = 0 }
  useOnReset(reset)
  const level = p.level / 100
  const draw = () => {
    const xs = Array.from({ length: p.n }, () => randNormal(rng.current, p.mu, p.sigma))
    const xbar = mean(xs), s = sd(xs)
    const ci = meanCI(xbar, known === 'z' ? p.sigma : s, p.n, level, known === 'z')
    const hit = ci.lo <= p.mu && p.mu <= ci.hi
    const S = stats.current
    S.total++; if (hit) S.hits++; S.width += ci.hi - ci.lo
    if (S.total % Math.max(1, Math.floor(S.total / 200)) === 0) { S.curve.push([S.total, S.hits / S.total]); if (S.curve.length > 400) S.curve = S.curve.filter((_, i) => i % 2 === 0) }
    list.current.unshift({ id: S.total, lo: ci.lo, hi: ci.hi, xbar, hit })
    if (list.current.length > SHOW) list.current.length = SHOW
  }
  useSimFrame((dt) => { owed.current += dt * RATE; while (owed.current >= 1) { owed.current -= 1; draw() } })
  const se = p.sigma / Math.sqrt(p.n)
  const range: [number, number] = [p.mu - 4.5 * se - 0.5 * p.sigma, p.mu + 4.5 * se + 0.5 * p.sigma]
  const sx = lin(range, [-W / 2, W / 2])
  const xs = useMemo(() => Array.from({ length: 160 }, (_, i) => range[0] + (i / 159) * (range[1] - range[0])), [range[0], range[1]]) // eslint-disable-line react-hooks/exhaustive-deps
  const ys = xs.map((x) => normPdf(x, p.mu, se))
  const peak = normPdf(0, 0, se)
  const ci0 = meanCI(p.mu, p.sigma, p.n, level, true)
  const S = stats.current
  return (
    <SimLayout
      camera={{ position: [3.5, 5, 8.5], target: [0, 0.4, -3], maxDistance: 40 }}
      scene={<group>
        <PlotFrame x={range} sx={sx} ticks={ticksFor(range[0], range[1], 8)} depth={SHOW * GAP + 2} z={-(SHOW * GAP) / 2 + 0.6} xLabel='x̄' />
        {/* sampling distribution of x̄ in front, shaded over the central confidence region */}
        <Ribbon xs={xs} ys={ys} sx={sx} sy={(v) => (v / peak) * 1.4} z={1.2} depth={0.5} color='#bae6fd' fill={(x) => (Math.abs(x - p.mu) <= ci0.half ? '#38bdf8' : null)} />
        {/* the true mean: a vertical glass plane through the forest */}
        <mesh position={[sx(p.mu), 0.6, -(SHOW * GAP) / 2 + 0.6]}><boxGeometry args={[0.02, 1.2, SHOW * GAP + 1.8]} /><meshStandardMaterial color='#0f172a' transparent opacity={0.25} /></mesh>
        <MLabel at={[sx(p.mu), -1.9, 1.5]} color='#0f172a' always>μ = {p.mu}</MLabel>
        <Forest list={list} sx={sx} />
      </group>}
      graph={<Graph title='Running coverage' xLabel='intervals drawn' yLabel='share covering μ' height={130} yDomain={[Math.min(level - 0.2, 0.5), 1]}
        series={[{ label: 'coverage', color: '#16a34a', points: S.curve.slice() }]} hlines={[{ y: level, label: `${p.level}%` }]} />}
      controls={<div className='space-y-3'>
        <Slider spec={spec('mu')} value={p.mu} onChange={(v) => set('mu', v)} />
        <Slider spec={spec('sigma')} value={p.sigma} onChange={(v) => set('sigma', v)} />
        <Slider spec={spec('n')} value={p.n} onChange={(v) => set('n', v)} />
        <Slider spec={spec('level')} value={p.level} onChange={(v) => set('level', v)} />
        <Segmented label='Interval type' value={known} onChange={(v) => { setKnown(v); reset() }} options={[{ value: 'z', label: 'σ known (z)' }, { value: 't', label: 'σ unknown (t, uses s)' }]} />
        <div className='flex gap-1.5'><Btn onClick={draw}>Draw one sample</Btn><Btn onClick={() => { for (let i = 0; i < 100; i++) draw() }}>Draw 100</Btn><Btn tone='danger' onClick={reset}>Clear</Btn></div>
        <Note>Press Play to draw {RATE} samples per second. Each rod is one interval; the newest is at the front.</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Intervals drawn' value={S.total} digits={7} />
        <Readout label='Coverage (share containing μ)' value={S.total ? `${((100 * S.hits) / S.total).toFixed(1)} %` : '—'} strong />
        <Readout label='Nominal level' value={`${p.level} %`} />
        <Readout label='Critical value' value={known === 'z' ? ci0.crit : meanCI(0, 1, p.n, level, false).crit} digits={4} />
        <Readout label='Standard error σ/√n' value={se} digits={4} />
        <Readout label='Average width' value={S.total ? S.width / S.total : NaN} digits={4} />
        <Readout label='z-interval width 2z·σ/√n' value={2 * ci0.half} digits={4} />
        {list.current[0] && <Readout label='Latest interval' value={`[${list.current[0].lo.toFixed(2)}, ${list.current[0].hi.toFixed(2)}]`} />}
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'>
        <li>The level describes the procedure, not one interval: about {p.level}% of intervals cover μ, and any single one either does or does not.</li>
        <li>Width ∝ 1/√n: four times the sample size halves the interval. A higher level widens it.</li>
        {known === 't' && <li>With s instead of σ the widths vary from sample to sample, and t critical values (larger than z for small n) keep the coverage right.</li>}
      </ul>}
    />
  )
}

/** The most recent intervals as instanced rods (newest at the front); rods glide back as new ones arrive. */
function Forest({ list, sx }: { list: React.MutableRefObject<Interval[]>; sx: (v: number) => number }) {
  const rods = useRef<THREE.InstancedMesh>(null)
  const dots = useRef<THREE.InstancedMesh>(null)
  const zs = useRef(new Map<number, number>())
  const tmp = useMemo(() => ({ m: new THREE.Matrix4(), c: new THREE.Color() }), [])
  const sxRef = useRef(sx)
  sxRef.current = sx
  useFrame((_, dt) => {
    const r = rods.current, d = dots.current
    if (!r || !d) return
    const k = 1 - Math.exp(-10 * Math.min(dt, 0.05))
    const L = list.current
    const seen = new Set<number>()
    L.forEach((iv, i) => {
      seen.add(iv.id)
      const target = -i * GAP
      const z = zs.current.has(iv.id) ? zs.current.get(iv.id)! + (target - zs.current.get(iv.id)!) * k : 1.6
      zs.current.set(iv.id, z)
      const x0 = sxRef.current(iv.lo), x1 = sxRef.current(iv.hi)
      // rods rise out of the floor as they arrive
      const y = 0.25 + Math.max(0, z - target) * 0.8
      r.setMatrixAt(i, tmp.m.makeScale(Math.max(0.01, x1 - x0), 0.05, 0.05).setPosition((x0 + x1) / 2, y, z))
      r.setColorAt(i, tmp.c.set(iv.hit ? '#16a34a' : '#dc2626'))
      d.setMatrixAt(i, tmp.m.makeScale(1, 1, 1).setPosition(sxRef.current(iv.xbar), y, z))
    })
    for (const id of zs.current.keys()) if (!seen.has(id)) zs.current.delete(id)
    r.count = L.length; d.count = L.length
    r.instanceMatrix.needsUpdate = true; d.instanceMatrix.needsUpdate = true
    if (r.instanceColor) r.instanceColor.needsUpdate = true
  })
  return <>
    <instancedMesh ref={rods} args={[undefined, undefined, SHOW]} castShadow frustumCulled={false}><boxGeometry args={[1, 1, 1]} /><meshStandardMaterial color='#ffffff' roughness={0.4} /></instancedMesh>
    <instancedMesh ref={dots} args={[undefined, undefined, SHOW]} frustumCulled={false}><sphereGeometry args={[0.05, 12, 8]} /><meshStandardMaterial color='#0f172a' /></instancedMesh>
  </>
}
