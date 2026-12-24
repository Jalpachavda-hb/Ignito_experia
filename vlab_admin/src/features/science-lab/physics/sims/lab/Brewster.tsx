/** Brewster's angle: reflected power from a glass surface against angle of incidence, with polariser and analyser. */
import { useMemo, useRef, useState } from 'react'
import { SimLayout } from '../../../engine/Shell'
import { Graph } from '../../../engine/Graph'
import { Btn, Note, Readout, Select, Slider, Toggle } from '../../../engine/ui'
import { useParams, useSimFrame } from '../../../engine/core'
import { Bench, Label, Polyline } from '../../../engine/three'
import { Meter3D, ObsTable, useObservations } from '../../instruments'
import { GLASSES, brewster, type GlassId } from '../../science/laser'

const P0 = 5 // mW
/** Fresnel amplitude coefficients (n₁ = 1). */
function amps(n: number, th: number) {
  const s = Math.sin(th) / n
  const tt = Math.asin(Math.min(1, s)), ci = Math.cos(th), ct = Math.cos(tt)
  return { rs: (ci - n * ct) / (ci + n * ct), rp: (n * ci - ct) / (n * ci + ct), tt }
}

export default function Brewster() {
  const { p, set, spec } = useParams()
  const [glass, setGlass] = useState<GlassId | 'unknown'>('unknown')
  const [unknownN] = useState(() => 1.45 + Math.round(Math.random() * 250) / 1000)
  const [unpol, setUnpol] = useState(false)
  const [useAnalyser, setUseAnalyser] = useState(false)
  const n = glass === 'unknown' ? unknownN : GLASSES[glass].n
  const th = (p.angle * Math.PI) / 180
  const { rs, rp, tt } = amps(n, th)
  const a = (p.analyser * Math.PI) / 180, pol = (p.pol * Math.PI) / 180
  // Reflected field components: p along cos, s along sin. The analyser projects onto its axis (0° = p).
  let Pr: number
  if (unpol) Pr = useAnalyser ? 0.5 * P0 * (rp * rp * Math.cos(a) ** 2 + rs * rs * Math.sin(a) ** 2) : 0.5 * P0 * (rp * rp + rs * rs)
  else { const Ep = rp * Math.cos(pol), Es = rs * Math.sin(pol); Pr = useAnalyser ? P0 * (Ep * Math.cos(a) + Es * Math.sin(a)) ** 2 : P0 * (Ep * Ep + Es * Es) }
  const obs = useObservations<{ angle: number; P: number }>()
  const acc = useRef(0)
  useSimFrame((dt) => {
    acc.current += dt
    if (acc.current < 0.15) return
    acc.current = 0
    const na = p.angle + 1 > 89 ? 0 : p.angle + 1
    set('angle', na)
    const t = (na * Math.PI) / 180, A = amps(n, t)
    const val = unpol ? 0.5 * P0 * (A.rp ** 2 + A.rs ** 2) : P0 * ((A.rp * Math.cos(pol)) ** 2 + (A.rs * Math.sin(pol)) ** 2)
    if (!useAnalyser) obs.add({ angle: na, P: val })
  })
  // Minimum of the recorded curve, refined with a parabola through the three lowest neighbouring points.
  const thB = useMemo(() => {
    const r = obs.rows.slice().sort((x, y) => x.angle - y.angle)
    if (r.length < 3) return null
    let k = 0; for (let i = 1; i < r.length; i++) if (r[i].P < r[k].P) k = i
    if (k === 0 || k === r.length - 1) return null
    const [x1, y1, x2, y2, x3, y3] = [r[k - 1].angle, r[k - 1].P, r[k].angle, r[k].P, r[k + 1].angle, r[k + 1].P]
    const den = (x1 - x2) * (x1 - x3) * (x2 - x3)
    const A = (x3 * (y2 - y1) + x2 * (y1 - y3) + x1 * (y3 - y2)) / den
    const B = (x3 * x3 * (y1 - y2) + x2 * x2 * (y3 - y1) + x1 * x1 * (y2 - y3)) / den
    return A > 0 ? -B / (2 * A) : x2
  }, [obs.rows])
  const L = 0.9
  return (
    <SimLayout
      camera={{ position: [0, 1.8, 1.6], target: [0, 0.3, 0] }}
      scene={<group>
        <Bench width={2.6} depth={2} />
        <mesh position={[0, 0.2, 0]}><cylinderGeometry args={[0.35, 0.35, 0.03, 48]} /><meshStandardMaterial color='#475569' /></mesh>
        <mesh position={[0, 0.3, 0]}><boxGeometry args={[0.02, 0.18, 0.3]} /><meshPhysicalMaterial color='#a5f3fc' transparent opacity={0.6} /></mesh>
        {/* Rays in the horizontal plane: glass surface normal along x. */}
        <Polyline points={[[-Math.cos(th) * L, 0.3, -Math.sin(th) * L], [0, 0.3, 0]]} color='#ef4444' radius={0.006} />
        <Polyline points={[[0, 0.3, 0], [-Math.cos(th) * L, 0.3, Math.sin(th) * L]]} color='#ef4444' radius={0.002 + 0.006 * Math.min(1, Pr / P0 * 4)} opacity={Math.min(1, 0.15 + (Pr / P0) * 6)} />
        <Polyline points={[[0, 0.3, 0], [Math.cos(tt) * 0.5, 0.3, Math.sin(tt) * 0.5]]} color='#f87171' radius={0.004} opacity={0.6} />
        <mesh position={[-Math.cos(th) * (L + 0.1), 0.3, -Math.sin(th) * (L + 0.1)]} rotation={[0, -th + Math.PI / 2, 0]}><boxGeometry args={[0.3, 0.12, 0.12]} /><meshStandardMaterial color='#1f2937' /></mesh>
        <group position={[-Math.cos(th) * (L + 0.05), 0.3, Math.sin(th) * (L + 0.05)]}>
          <mesh><cylinderGeometry args={[0.06, 0.06, 0.08, 20]} /><meshStandardMaterial color='#334155' /></mesh>
          <Meter3D position={[0, 0.25, 0]} label='reflected' value={Pr} unit='mW' digits={4} />
        </group>
        <Label position={[0, 0.55, 0]} small always>θᵢ = {p.angle.toFixed(1)}°</Label>
      </group>}
      graph={<Graph title='Reflected power against angle of incidence' xLabel='θ (°)' yLabel='P (mW)' series={[{ label: 'readings', color: '#dc2626', dots: true, points: obs.rows.slice().sort((x, y) => x.angle - y.angle).map((r) => [r.angle, r.P] as [number, number]) }]} vlines={thB !== null ? [{ x: thB, label: 'θ_B' }] : []} markers={[{ x: p.angle, y: Pr }]} xDomain={[0, 90]} height={160} legend={false} />}
      controls={<div className='space-y-3'>
        <Select label='Sample' value={glass} onChange={(g) => { setGlass(g); obs.clear() }} options={[{ value: 'unknown', label: 'Unknown glass' }, ...(Object.keys(GLASSES) as GlassId[]).map((k) => ({ value: k as GlassId | 'unknown', label: GLASSES[k].name }))]} />
        <Toggle label='Unpolarised source (remove polariser)' checked={unpol} onChange={(v) => { setUnpol(v); obs.clear() }} />
        {!unpol && <Slider spec={spec('pol')} value={p.pol} onChange={(v) => { set('pol', v); obs.clear() }} />}
        <Slider spec={spec('angle')} value={p.angle} onChange={(v) => set('angle', v)} />
        <Toggle label='Analyser in the reflected beam' checked={useAnalyser} onChange={setUseAnalyser} />
        {useAnalyser && <Slider spec={spec('analyser')} value={p.analyser} onChange={(v) => set('analyser', v)} />}
        <Btn tone='primary' onClick={() => obs.add({ angle: p.angle, P: Pr })}>Record reading</Btn>
        <ObsTable columns={[{ key: 'angle', label: 'θ (°)', digits: 1 }, { key: 'P', label: 'P (mW)', digits: 5 }]} rows={obs.rows} onClear={obs.clear} file='brewster' />
        <Note>Press Play to rotate the table in 1° steps and record automatically (analyser removed).</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Reflected power' value={Pr} unit='mW' digits={5} strong />
        <Readout label='R_p · R_s' value={`${(rp * rp * 100).toFixed(3)} % · ${(rs * rs * 100).toFixed(2)} %`} />
        <Readout label='θ_B from readings' value={thB} unit='°' strong />
        <Readout label='n = tan θ_B' value={thB !== null ? Math.tan((thB * Math.PI) / 180) : null} digits={4} strong hint={glass !== 'unknown' ? `Catalogue ${n} → θ_B ${((brewster(1, n) * 180) / Math.PI).toFixed(2)}°` : undefined} />
        <Readout label='Angle between reflected and refracted rays' value={180 - p.angle - (tt * 180) / Math.PI} unit='°' hint='90° at Brewster' />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>With p-polarised light the reflection vanishes at θ_B.</li><li>At θ_B, unpolarised light reflects fully s-polarised: rotate the analyser and the power follows Malus's law to zero.</li></ul>}
    />
  )
}
