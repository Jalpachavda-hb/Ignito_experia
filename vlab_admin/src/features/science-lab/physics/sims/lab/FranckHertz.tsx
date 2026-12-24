/**
 * Franck–Hertz tube. Each anode-current reading comes from the electron-transport Monte Carlo. The mean free path
 * follows the Hg vapour pressure at the oven temperature. Play sweeps the accelerating voltage, as an X–Y recorder would.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { SimLayout } from '../../../engine/Shell'
import { Graph } from '../../../engine/Graph'
import { Btn, Note, Readout, Segmented, Slider } from '../../../engine/ui'
import { useOnReset, useParams, useSimFrame } from '../../../engine/core'
import { Bench, Label } from '../../../engine/three'
import { Meter3D, Thermometer3D } from '../../instruments'
import { FH_GASES, H_PLANCK, C_LIGHT, Q_E, franckHertzCurrent, type FhGasId } from '../../science/modernlab'

const I_FULL = 40 // nA for full collection
/** Hg saturated vapour pressure (Pa), log₁₀p = 10.122 − 3190/T. */
const hgPressure = (Tc: number) => 10 ** (10.122 - 3190 / (Tc + 273.15))
/** Mean free path as a fraction of the cathode–grid gap: 0.02 at 180 °C, scaled as T/p. */
const lambdaFor = (gas: FhGasId, Tc: number) => gas === 'ne' ? 0.04 : 0.02 * (hgPressure(180) / hgPressure(Tc)) * ((Tc + 273.15) / 453.15)

function smooth(pts: [number, number][], w = 2) { return pts.map((p, i) => { let s = 0, n = 0; for (let j = Math.max(0, i - w); j <= Math.min(pts.length - 1, i + w); j++) { s += pts[j][1]; n++ } return [p[0], s / n] as [number, number] }) }
/** Peaks of the smoothed curve that rise at least 8 % of the full scale above both neighbouring minima. */
function findPeaks(pts: [number, number][]) {
  const s = smooth(pts), out: number[] = []
  const top = Math.max(1e-9, ...s.map((p) => p[1]))
  for (let i = 3; i < s.length - 3; i++) {
    if (!(s[i][1] >= s[i - 1][1] && s[i][1] > s[i + 1][1])) continue
    let lo = s[i][1], j = i; while (j > 0 && s[j - 1][0] > s[i][0] - 6) { j--; lo = Math.min(lo, s[j][1]) }
    let lo2 = s[i][1], k = i; while (k < s.length - 1 && s[k + 1][0] < s[i][0] + 6) { k++; lo2 = Math.min(lo2, s[k][1]) }
    if (s[i][1] - lo > 0.08 * top && s[i][1] - lo2 > 0.08 * top) out.push(s[i][0])
  }
  return out
}

export default function FranckHertz() {
  const { p, set, spec } = useParams()
  const [gas, setGas] = useState<FhGasId>('hg')
  const g = FH_GASES[gas]
  const lam = lambdaFor(gas, p.oven)
  const current = (Va: number) => I_FULL * franckHertzCurrent(Va, { gas, lambdaFrac: lam, Vr: p.Vr, n: 700 })
  const I = useMemo(() => current(p.Va), [p.Va, gas, lam, p.Vr]) // eslint-disable-line react-hooks/exhaustive-deps
  const [curve, setCurve] = useState<[number, number][]>([])
  const clearCurve = () => setCurve([])
  useEffect(clearCurve, [gas, p.oven, p.Vr])
  useOnReset(clearCurve)
  // Sweep: 2 V per second of simulated time; one Monte Carlo reading every 0.25 V.
  const acc = useRef(0)
  useSimFrame((dt) => {
    acc.current += dt * 2
    if (acc.current < 0.25) return
    acc.current = 0
    const Va = p.Va + 0.25 >= spec('Va').max ? 0 : +(p.Va + 0.25).toFixed(2)
    set('Va', Va)
    setCurve((c) => (Va === 0 ? [] : [...c.filter((q) => q[0] < Va), [Va, current(Va)]]))
  })
  const peaks = useMemo(() => findPeaks(curve), [curve])
  const spacing = peaks.length >= 2 ? (peaks[peaks.length - 1] - peaks[0]) / (peaks.length - 1) : null
  const Veff = Math.max(0, p.Va - 2)
  const layers = gas === 'ne' ? Math.floor(Veff / g.Eexc) : 0
  return (
    <SimLayout
      camera={{ position: [0, 1.1, 2.5], target: [0, 0.6, 0] }}
      scene={<group>
        <Bench width={3.4} depth={1.4} />
        {/* Oven (Hg) or bare tube (Ne) */}
        {gas === 'hg' && <mesh position={[-0.6, 0.55, 0]}><boxGeometry args={[0.9, 0.9, 0.6]} /><meshStandardMaterial color='#78350f' transparent opacity={0.35} depthWrite={false} /></mesh>}
        <mesh position={[-0.6, 0.55, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.12, 0.12, 0.7, 28]} /><meshPhysicalMaterial color='#e2e8f0' transparent opacity={0.3} depthWrite={false} /></mesh>
        <mesh position={[-0.9, 0.55, 0]}><boxGeometry args={[0.02, 0.16, 0.16]} /><meshStandardMaterial color='#f97316' emissive='#f97316' emissiveIntensity={0.8} /></mesh>
        <mesh position={[-0.35, 0.55, 0]}><boxGeometry args={[0.01, 0.2, 0.2]} /><meshStandardMaterial color='#94a3b8' wireframe /></mesh>
        <mesh position={[-0.28, 0.55, 0]}><boxGeometry args={[0.02, 0.2, 0.2]} /><meshStandardMaterial color='#475569' /></mesh>
        {/* Neon: an orange glow layer forms where electrons first reach the excitation energy, then again at 2E, 3E … */}
        {Array.from({ length: layers }, (_, i) => { const x = -0.9 + 0.55 * (((i + 1) * g.Eexc) / Math.max(Veff, 1e-6)); return <mesh key={i} position={[x - 0.02, 0.55, 0]}><boxGeometry args={[0.04, 0.2, 0.2]} /><meshBasicMaterial color='#fb923c' transparent opacity={0.55} /></mesh> })}
        <Label position={[-0.6, 0.85, 0]} small always>{gas === 'hg' ? 'Hg tube in oven' : 'Ne tube'} · cathode → grid → anode</Label>
        {gas === 'hg' && <Thermometer3D position={[-1.2, 0.2, 0.2]} T={p.oven} min={100} max={250} height={0.8} />}
        <mesh position={[0.8, 0.3, 0]}><boxGeometry args={[0.9, 0.45, 0.5]} /><meshStandardMaterial color='#334155' /></mesh>
        <Meter3D position={[0.65, 0.4, 0.26]} label='U_a' value={p.Va} unit='V' digits={1} />
        <Meter3D position={[0.98, 0.4, 0.26]} label='I_A' value={I} unit='nA' digits={2} color='#4ade80' />
      </group>}
      graph={<Graph title='Anode current against accelerating voltage' xLabel='U_a (V)' yLabel='I_A (nA)' series={[{ label: 'recorded', color: '#2563eb', points: curve }]} vlines={peaks.map((x, i) => ({ x, label: `P${i + 1}` }))} markers={[{ x: p.Va, y: I }]} xDomain={[0, spec('Va').max]} height={170} legend={false} />}
      controls={<div className='space-y-3'>
        <Segmented label='Gas' value={gas} onChange={(x) => { setGas(x); set('Va', 0) }} options={[{ value: 'hg', label: 'Mercury' }, { value: 'ne', label: 'Neon' }]} />
        <Slider spec={spec('Va')} value={p.Va} onChange={(v) => set('Va', v)} />
        <Slider spec={spec('Vr')} value={p.Vr} onChange={(v) => set('Vr', v)} />
        <Slider spec={spec('oven')} value={p.oven} onChange={(v) => set('oven', v)} disabled={gas === 'ne'} />
        <Btn onClick={() => setCurve((c) => [...c.filter((q) => Math.abs(q[0] - p.Va) > 1e-6), [p.Va, I] as [number, number]].sort((a, b) => a[0] - b[0]))}>Add this reading</Btn>
        <Note>Press Play to sweep U_a at 2 V/s. Every point is a fresh Monte Carlo run of 700 electrons.</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Mean free path / gap' value={lam} digits={4} hint={gas === 'hg' ? `Hg pressure ${hgPressure(p.oven).toFixed(0)} Pa` : undefined} />
        <Readout label='Anode current' value={I} unit='nA' />
        <Readout label='Peaks found' value={peaks.length} digits={0} />
        <Readout label='Mean peak spacing ΔU' value={spacing} unit='V' strong />
        <Readout label='Excitation energy E = eΔU' value={spacing} unit='eV' strong hint={`Atomic value ${g.Eexc} eV`} />
        <Readout label='Emitted photon λ = hc/E' value={spacing !== null ? (H_PLANCK * C_LIGHT) / (spacing * Q_E) * 1e9 : null} unit='nm' />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>The first peak sits about 2 V above E/e because of the contact potential; the spacing is unaffected.</li><li>A hotter oven raises the vapour pressure: more collisions, deeper minima and a lower current.</li><li>In neon, glowing layers appear one by one as U_a passes each multiple of the excitation energy.</li></ul>}
    />
  )
}
