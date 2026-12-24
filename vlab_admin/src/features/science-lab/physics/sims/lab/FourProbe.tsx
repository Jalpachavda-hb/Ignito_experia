/** Four-probe resistivity of a semiconductor slice against temperature; the band gap comes from the intrinsic region. */
import { useMemo, useRef, useState } from 'react'
import { SimLayout } from '../../../engine/Shell'
import { Graph } from '../../../engine/Graph'
import { Btn, Note, Readout, Select, Slider } from '../../../engine/ui'
import { useParams, useSimFrame, useTicker } from '../../../engine/core'
import { Bench, Label } from '../../../engine/three'
import { Meter3D, ObsTable, Thermometer3D, useObservations } from '../../instruments'
import { SEMIS, bandGap, fourProbeRho, fourProbeV, resistivity, type SemiId } from '../../science/solidstate'
import { linfit } from '../../science/heatlab'

const S_PROBE = 2e-3 // m
const KB_EV = 8.617333e-5
const TAU_OVEN = 20

export default function FourProbe() {
  const { p, set, spec } = useParams()
  useTicker(10)
  const [id, setId] = useState<SemiId>('nGe')
  const To = useRef(p.T)
  useSimFrame((dt) => { To.current += (p.T - To.current) * Math.min(1, dt / TAU_OVEN) })
  const Tk = To.current + 273.15
  const I = p.I / 1000, w = p.w / 1000
  const rho = resistivity(id, Tk)
  const V = fourProbeV(rho, I, S_PROBE, w)
  const obs = useObservations<{ T: number; V: number; rho: number; invT: number; lnRho: number }>()
  // Intrinsic region: fit ln ρ vs 1/T over the four hottest readings; slope = E_g/(2k).
  const fit = useMemo(() => {
    const hot = obs.rows.slice().sort((a, b) => b.T - a.T).slice(0, 4)
    return hot.length >= 3 ? linfit(hot.map((r) => [r.invT, r.lnRho] as [number, number])) : null
  }, [obs.rows])
  const Eg = fit ? 2 * KB_EV * fit.m : null
  return (
    <SimLayout
      camera={{ position: [0, 1.0, 1.8], target: [0, 0.35, 0] }}
      scene={<group>
        <Bench width={2.6} depth={1.4} />
        <mesh position={[-0.35, 0.25, 0]}><boxGeometry args={[0.7, 0.4, 0.5]} /><meshStandardMaterial color='#78350f' transparent opacity={0.35} depthWrite={false} /></mesh>
        <mesh position={[-0.35, 0.12, 0]}><boxGeometry args={[0.3, Math.max(0.006, p.w * 0.02), 0.2]} /><meshStandardMaterial color='#57534e' metalness={0.6} roughness={0.4} /></mesh>
        {[-1.5, -0.5, 0.5, 1.5].map((k, i) => <mesh key={k} position={[-0.35 + k * 0.05, 0.25, 0]}><cylinderGeometry args={[0.004, 0.001, 0.25, 8]} /><meshStandardMaterial color={i === 0 || i === 3 ? '#dc2626' : '#2563eb'} metalness={0.8} /></mesh>)}
        <Label position={[-0.35, 0.48, 0]} small always>{SEMIS[id].name} · s = 2 mm</Label>
        <Thermometer3D position={[-0.8, 0.25, 0.1]} T={To.current} min={0} max={220} height={0.6} />
        <mesh position={[0.7, 0.3, 0]}><boxGeometry args={[0.9, 0.45, 0.5]} /><meshStandardMaterial color='#334155' /></mesh>
        <Meter3D position={[0.55, 0.4, 0.26]} label='I (outer probes)' value={p.I} unit='mA' digits={2} />
        <Meter3D position={[0.85, 0.4, 0.26]} label='V (inner probes)' value={V * 1000} unit='mV' digits={3} color='#4ade80' />
      </group>}
      graph={<Graph title='ln ρ against 1/T' xLabel='1000/T (K⁻¹)' yLabel='ln ρ (Ω·m)' series={[{ label: 'readings', color: '#dc2626', dots: true, width: 0, points: obs.rows.map((r) => [r.invT * 1000, r.lnRho] as [number, number]) }, ...(fit ? [{ label: 'intrinsic fit', color: '#2563eb', dashed: true, points: [2.1, 2.6].map((x) => [x, fit.c + (fit.m * x) / 1000] as [number, number]) }] : [])]} height={160} />}
      controls={<div className='space-y-3'>
        <Select label='Sample' value={id} onChange={(v) => { setId(v); obs.clear() }} options={(Object.keys(SEMIS) as SemiId[]).map((k) => ({ value: k, label: SEMIS[k].name }))} />
        <Slider spec={spec('I')} value={p.I} onChange={(v) => set('I', v)} />
        <Slider spec={spec('T')} value={p.T} onChange={(v) => set('T', v)} label='Oven set-point (°C)' />
        <Slider spec={spec('w')} value={p.w} onChange={(v) => { set('w', v); obs.clear() }} />
        <Btn tone='primary' onClick={() => { const r = fourProbeRho(V, I, S_PROBE, w); obs.add({ T: To.current, V: V * 1000, rho: r, invT: 1 / Tk, lnRho: Math.log(r) }) }}>Record (T, V)</Btn>
        <ObsTable columns={[{ key: 'T', label: 'T (°C)', digits: 1 }, { key: 'V', label: 'V (mV)', digits: 3 }, { key: 'rho', label: 'ρ (Ω·m)', digits: 5 }]} rows={obs.rows} onClear={obs.clear} file='four-probe' />
        <Note>Press Play so that the oven can follow its set-point. Record from room temperature up to about 200 °C; the hottest readings give E_g.</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Oven temperature' value={To.current} unit='°C' />
        <Readout label='ρ₀ = 2πs·V/I' value={(2 * Math.PI * S_PROBE * V) / I} unit='Ω·m' />
        <Readout label='Correction G₇(w/s)' value={w / S_PROBE < 0.5 ? (2 * S_PROBE / w) * Math.LN2 : 1} digits={3} />
        <Readout label='Resistivity ρ = ρ₀/G₇' value={fourProbeRho(V, I, S_PROBE, w)} unit='Ω·m' strong />
        <Readout label='Band gap E_g = 2k·slope' value={Eg} unit='eV' strong hint={`Varshni E_g at ${Math.round(Tk)} K: ${bandGap(id, Tk).toFixed(3)} eV`} />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>At low T the doped sample's ρ rises slowly (mobility falls); at high T intrinsic carriers take over and ρ drops steeply.</li><li>Silicon stays extrinsic over this range: its gap is too large.</li></ul>}
    />
  )
}
