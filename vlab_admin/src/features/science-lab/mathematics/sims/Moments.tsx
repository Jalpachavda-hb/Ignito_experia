/**
 * Experiment 3 (Probability & Statistics): moments. A Beta(α, β) density stands on a beam resting on a movable
 * pivot. The net torque about the pivot is ∫(x − p) f(x) dx = μ − p, so the beam balances only at the mean.
 * The ±σ band, skewness and kurtosis are exact; sample moments from random draws converge to them.
 */
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import type * as THREE from 'three'
import { SimLayout } from '../../engine/Shell'
import { Graph } from '../../engine/Graph'
import { Note, Readout, Slider } from '../../engine/ui'
import { useOnReset, useParams, useSimFrame, useTicker } from '../../engine/core'
import { lin, Marker, Ribbon } from '../plots3d'
import { betaPdf, histogram, makeRng, randBeta } from '../science/stats'
import { MLabel } from '../scene'

const W = 8, H = 2.4, BEAM_Y = 1.1

export function betaMoments(a: number, b: number) {
  const s = a + b
  const mean = a / s, variance = (a * b) / (s * s * (s + 1))
  const skew = (2 * (b - a) * Math.sqrt(s + 1)) / ((s + 2) * Math.sqrt(a * b))
  const kurt = (6 * ((a - b) ** 2 * (s + 1) - a * b * (s + 2))) / (a * b * (s + 2) * (s + 3))
  const raw = (k: number) => { let m = 1; for (let r = 0; r < k; r++) m *= (a + r) / (s + r); return m }
  return { mean, variance, sd: Math.sqrt(variance), skew, kurt, raw }
}

export default function Moments() {
  const { p, set, spec } = useParams()
  useTicker(10)
  const rng = useRef(makeRng(5))
  const data = useRef<number[]>([])
  const acc = useRef({ n: 0, s1: 0, s2: 0, s3: 0, s4: 0 })
  useOnReset(() => { data.current = []; acc.current = { n: 0, s1: 0, s2: 0, s3: 0, s4: 0 } })
  useSimFrame((dt) => {
    const k = Math.max(1, Math.round(dt * 300))
    for (let i = 0; i < k; i++) {
      const x = randBeta(rng.current, p.alpha, p.beta)
      data.current.push(x); if (data.current.length > 20000) data.current.shift()
      const A = acc.current; A.n++; A.s1 += x; A.s2 += x * x; A.s3 += x ** 3; A.s4 += x ** 4
    }
  })
  const m = betaMoments(p.alpha, p.beta)
  const xs = useMemo(() => Array.from({ length: 201 }, (_, i) => 0.0025 + (i / 200) * 0.995), [])
  const ys = xs.map((x) => betaPdf(x, p.alpha, p.beta))
  const top = Math.max(...ys.filter(Number.isFinite)) || 1
  const sx = lin([0, 1], [-W / 2, W / 2]), sy = (v: number) => Math.min(H * 1.2, (v / top) * H)
  const torque = m.mean - p.pivot
  // sample moments (central, from raw sums)
  const A = acc.current
  const sm = A.n ? A.s1 / A.n : NaN
  const sv = A.n ? A.s2 / A.n - sm * sm : NaN
  const sk = A.n ? (A.s3 / A.n - 3 * sm * (A.s2 / A.n) + 2 * sm ** 3) / sv ** 1.5 : NaN
  const ku = A.n ? (A.s4 / A.n - 4 * sm * (A.s3 / A.n) + 6 * sm * sm * (A.s2 / A.n) - 3 * sm ** 4) / (sv * sv) - 3 : NaN
  const hist = histogram(data.current, 0, 1, 40)
  const n = data.current.length
  return (
    <SimLayout
      camera={{ position: [0, 3.6, 9.5], target: [0, 1.4, 0], maxDistance: 40 }}
      scene={<group>
        <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[14, 6]} /><meshStandardMaterial color='#ffffff' /></mesh>
        {/* fulcrum */}
        <group position={[sx(p.pivot), 0, 0]}>
          <mesh position={[0, BEAM_Y / 2 - 0.05, 0]} castShadow><coneGeometry args={[0.45, BEAM_Y - 0.1, 3]} /><meshStandardMaterial color='#475569' metalness={0.3} roughness={0.5} /></mesh>
        </group>
        <Seesaw pivotX={sx(p.pivot)} torque={torque}>
          <mesh position={[0, BEAM_Y, 0]} castShadow><boxGeometry args={[W + 0.4, 0.08, 1.2]} /><meshStandardMaterial color='#e2e8f0' roughness={0.6} /></mesh>
          <group position={[0, BEAM_Y + 0.04, 0]}>
            {/* ±σ band */}
            <mesh position={[(sx(m.mean - m.sd) + sx(m.mean + m.sd)) / 2, 0.006, 0]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[sx(m.mean + m.sd) - sx(m.mean - m.sd), 1.1]} /><meshBasicMaterial color='#a5f3fc' transparent opacity={0.6} /></mesh>
            <Ribbon xs={xs} ys={ys} sx={sx} sy={sy} depth={0.7} color='#38bdf8' fill={(x) => (Math.abs(x - m.mean) <= m.sd ? '#0284c7' : null)} />
            <Marker x={sx(m.mean)} h={sy(betaPdf(m.mean, p.alpha, p.beta)) + 0.5} color='#e11d48' label={`μ = ${m.mean.toFixed(3)}`} depth={1.1} />
          </group>
        </Seesaw>
        <MLabel at={[sx(p.pivot), -0.9, 0.1]} color='#475569' always>pivot p = {p.pivot.toFixed(3)}</MLabel>
      </group>}
      graph={<Graph title='Histogram of the samples (density scale) and the exact Beta density' xLabel='x' yLabel='density' height={140}
        series={[{ label: 'samples', color: '#f59e0b', points: hist.flatMap((c, i) => { const d = n ? c / (n * 0.025) : 0; return [[i * 0.025, d], [(i + 1) * 0.025, d]] as [number, number][] }) }, { label: 'exact', color: '#0284c7', points: xs.map((x, i) => [x, ys[i]] as [number, number]) }]} />}
      controls={<div className='space-y-3'>
        <Slider spec={spec('alpha')} value={p.alpha} onChange={(v) => set('alpha', v)} />
        <Slider spec={spec('beta')} value={p.beta} onChange={(v) => set('beta', v)} />
        <Slider spec={spec('pivot')} value={p.pivot} onChange={(v) => set('pivot', v)} />
        <button type='button' className='text-xs font-medium text-sky-700 underline' onClick={() => set('pivot', Math.round(m.mean * 1000) / 1000)}>Put the pivot at the mean</button>
        <Note>The beam tilts toward the side with more "probability moment". Press Play to draw samples and compare sample moments with the exact ones.</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Torque about pivot μ − p' value={torque} digits={4} strong />
        <Readout label='Mean μ = α/(α + β)' value={m.mean} digits={4} />
        <Readout label='Variance σ²' value={m.variance} digits={4} />
        <Readout label='SD σ' value={m.sd} digits={4} />
        <Readout label='Skewness γ₁' value={m.skew} digits={4} />
        <Readout label='Excess kurtosis γ₂' value={m.kurt} digits={4} />
        <Readout label='E[X²], E[X³]' value={`${m.raw(2).toFixed(4)}, ${m.raw(3).toFixed(4)}`} />
        <div className='mt-2 border-t border-slate-100 pt-2 text-[10px] font-semibold tracking-wide text-slate-500 uppercase'>From {A.n} samples</div>
        <Readout label='x̄, s²' value={A.n ? `${sm.toFixed(4)}, ${sv.toFixed(4)}` : '—'} />
        <Readout label='Sample skewness, kurtosis' value={A.n > 2 ? `${sk.toFixed(3)}, ${ku.toFixed(3)}` : '—'} />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'>
        <li>{Math.abs(torque) < 0.002 ? 'Balanced: the pivot is at the mean, the centre of mass of the distribution.' : `The beam tips ${torque > 0 ? 'right' : 'left'}: more probability-weighted distance lies on that side of the pivot.`}</li>
        <li>{Math.abs(m.skew) < 0.05 ? 'α = β gives a symmetric density: skewness 0.' : m.skew > 0 ? 'Positive skew: a long right tail pulls the mean to the right of the mode.' : 'Negative skew: a long left tail.'}</li>
      </ul>}
    />
  )
}

/** Rotates its children about (pivotX, BEAM_Y) like a damped balance responding to the torque. */
function Seesaw({ pivotX, torque, children }: { pivotX: number; torque: number; children: React.ReactNode }) {
  const g = useRef<THREE.Group>(null)
  const s = useRef({ a: 0, w: 0 })
  useFrame((_, dt) => {
    const h = Math.min(dt, 0.05)
    const target = -Math.max(-0.32, Math.min(0.32, torque * 2.2))
    // damped spring toward the equilibrium tilt
    s.current.w += (12 * (target - s.current.a) - 4.5 * s.current.w) * h
    s.current.a += s.current.w * h
    if (g.current) g.current.rotation.z = s.current.a
  })
  return (
    <group position={[pivotX, BEAM_Y, 0]}>
      <group ref={g}><group position={[-pivotX, -BEAM_Y, 0]}>{children}</group></group>
    </group>
  )
}
