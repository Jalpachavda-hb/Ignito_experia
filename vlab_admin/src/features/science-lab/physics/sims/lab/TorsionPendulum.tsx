/** Torsion pendulum with its disc immersed in a liquid: period from the wire, damping from the liquid's viscosity. */
import { useRef, useState } from 'react'
import { SimLayout } from '../../../engine/Shell'
import { Graph } from '../../../engine/Graph'
import { Btn, Note, Readout, Select, Slider } from '../../../engine/ui'
import { useOnReset, useParams, useSimFrame, useTicker, substeps } from '../../../engine/core'
import { Bench, Label } from '../../../engine/three'
import { ObsTable, useObservations } from '../../instruments'
import { TORSION_LIQUIDS, discDamping, discI, torsionC, type TorsionLiquidId } from '../../science/mechlab'

const RIGIDITY = 79e9 // steel wire, Pa
const DISC_T = 0.01, RHO_STEEL = 7850

export default function TorsionPendulum() {
  const { p, set, spec } = useParams()
  useTicker(20)
  const [liq, setLiq] = useState<TorsionLiquidId>('water')
  const R = p.discR / 100
  const M = RHO_STEEL * Math.PI * R * R * DISC_T
  const I = discI(M, R)
  const C = torsionC(RIGIDITY, p.wireR / 1000, p.wireL / 100)
  const w0 = Math.sqrt(C / I)
  const L = TORSION_LIQUIDS[liq]
  const b = discDamping(R, L.eta, L.rho, w0)
  const s = useRef({ th: (p.theta0 * Math.PI) / 180, w: 0, t: 0 })
  const trace = useRef<[number, number][]>([])
  const peaks = useObservations<{ n: number; t: number; A: number; lnRatio: number }>()
  const release = () => { s.current = { th: (p.theta0 * Math.PI) / 180, w: 0, t: 0 }; trace.current = []; peaks.clear() }
  useOnReset(release)
  useSimFrame((dt) => {
    const st = s.current
    substeps(dt, 0.002, (h) => {
      const wPrev = st.w
      const a = (-C * st.th - b * st.w) / I
      st.w += a * h; st.th += st.w * h; st.t += h
      // A positive turning point: ω changes from + to −.
      if (wPrev > 0 && st.w <= 0 && st.th > 1e-4) {
        const rows = peaks.rows
        const A = (st.th * 180) / Math.PI
        const prev = rows.length ? rows[rows.length - 1].A : null
        peaks.add({ n: rows.length + 1, t: st.t, A, lnRatio: prev ? Math.log(prev / A) : NaN })
      }
    })
    trace.current.push([st.t, (st.th * 180) / Math.PI])
    if (trace.current.length > 1500) trace.current.shift()
  })
  const st = s.current
  const rows = peaks.rows
  const T = rows.length >= 2 ? (rows[rows.length - 1].t - rows[0].t) / (rows.length - 1) : null
  const lams = rows.map((r) => r.lnRatio).filter((x) => Number.isFinite(x))
  const lam = lams.length ? lams.reduce((a, b2) => a + b2, 0) / lams.length : null
  const bObs = lam !== null && T ? (2 * I * lam) / T : null
  const zeta = b / (2 * Math.sqrt(I * C))
  return (
    <SimLayout
      camera={{ position: [0.6, 1.2, 2.0], target: [0, 0.8, 0] }}
      scene={<group>
        <Bench width={2} depth={1.2} />
        <mesh position={[0, 1.95, 0]}><boxGeometry args={[0.6, 0.06, 0.2]} /><meshStandardMaterial color='#334155' /></mesh>
        <mesh position={[0, 1.95 - (p.wireL / 100) / 2, 0]}><cylinderGeometry args={[0.003, 0.003, p.wireL / 100, 8]} /><meshStandardMaterial color='#a1a1aa' metalness={1} /></mesh>
        <group position={[0, 1.95 - p.wireL / 100 - 0.02, 0]} rotation={[0, st.th, 0]}>
          <mesh><cylinderGeometry args={[R * 2, R * 2, 0.02, 48]} /><meshStandardMaterial color='#64748b' metalness={0.8} roughness={0.3} /></mesh>
          <mesh position={[R * 1.8, 0.012, 0]}><boxGeometry args={[0.03, 0.002, 0.008]} /><meshBasicMaterial color='#ef4444' /></mesh>
        </group>
        {liq !== 'air' && <mesh position={[0, 1.95 - p.wireL / 100 - 0.05, 0]}><cylinderGeometry args={[R * 2 + 0.05, R * 2 + 0.05, 0.2, 40]} /><meshPhysicalMaterial color={liq === 'glycerine' || liq === 'castor' ? '#fde68a' : '#bae6fd'} transparent opacity={0.4} depthWrite={false} /></mesh>}
        <Label position={[0.4, 1.95 - p.wireL / 100 + 0.15, 0]} small always>θ = {((st.th * 180) / Math.PI).toFixed(1)}° · {L.name}</Label>
      </group>}
      graph={<Graph title='Twist against time' xLabel='t (s)' yLabel='θ (°)' series={[{ label: 'θ', color: '#2563eb', points: trace.current }, { label: 'amplitudes', color: '#dc2626', dots: true, width: 0, points: rows.map((r) => [r.t, r.A] as [number, number]) }]} height={160} />}
      controls={<div className='space-y-3'>
        <Select label='Liquid around the disc' value={liq} onChange={(v) => { setLiq(v); release() }} options={(Object.keys(TORSION_LIQUIDS) as TorsionLiquidId[]).map((k) => ({ value: k, label: TORSION_LIQUIDS[k].name }))} />
        <Slider spec={spec('theta0')} value={p.theta0} onChange={(v) => set('theta0', v)} />
        <Slider spec={spec('wireR')} value={p.wireR} onChange={(v) => { set('wireR', v); release() }} />
        <Slider spec={spec('wireL')} value={p.wireL} onChange={(v) => { set('wireL', v); release() }} />
        <Slider spec={spec('discR')} value={p.discR} onChange={(v) => { set('discR', v); release() }} />
        <Btn tone='primary' onClick={release}>Twist and release</Btn>
        <ObsTable columns={[{ key: 'n', label: 'n', digits: 0 }, { key: 't', label: 't (s)', digits: 3 }, { key: 'A', label: 'amplitude (°)', digits: 3 }, { key: 'lnRatio', label: 'ln(Aₙ₋₁/Aₙ)', digits: 4 }]} rows={rows} onClear={peaks.clear} file='torsion-pendulum' />
        <Note>Amplitudes on one side are logged automatically at each turning point, as a scale-and-telescope reading would be.</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Disc moment of inertia ½MR²' value={I * 1e4} unit='×10⁻⁴ kg·m²' />
        <Readout label='Wire constant C = πηr⁴/2l' value={C * 1000} unit='mN·m/rad' />
        <Readout label='Period (measured)' value={T} unit='s' strong hint={`Undamped 2π√(I/C) = ${((2 * Math.PI) / w0).toFixed(3)} s`} />
        <Readout label='Log decrement λ (mean)' value={lam} digits={4} strong />
        <Readout label='Damping coefficient b = 2Iλ/T' value={bObs !== null ? bObs * 1e6 : null} unit='µN·m·s' />
        <Readout label='Damping ratio ζ' value={zeta} digits={3} hint={zeta >= 1 ? 'Overdamped: no oscillation' : undefined} />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>The period barely changes between air and water, but the amplitude decays far faster in viscous liquids.</li><li>In glycerine the disc creeps back without oscillating (close to critical damping).</li><li>T ∝ 1/r²: a thicker wire is much stiffer.</li></ul>}
    />
  )
}
