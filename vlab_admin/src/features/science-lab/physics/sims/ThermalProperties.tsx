/** Thermal properties: linear expansion and the bimetallic strip, specific heat capacity, calorimetry and temperature scales. */
import { useRef, useState } from 'react'
import { SimLayout } from '../../engine/Shell'
import { Graph } from '../../engine/Graph'
import { Btn, Note, Range, Readout, Segmented, Slider } from '../../engine/ui'
import { Series, useOnReset, useParams, useSim, useSimFrame, useTicker } from '../../engine/core'
import { Label } from '../../engine/three'
import { MATERIALS, SPECIFIC_HEAT, cToF, cToK, linearExpansion, mixTemperature, type MaterialId } from '../science/thermo'

type Mode = 'expansion' | 'heat' | 'calorimetry' | 'scales'
export default function ThermalProperties() {
  const [mode, setMode] = useState<Mode>('expansion')
  const { clock } = useSim()
  const mp = { modes: [{ value: 'expansion', label: 'Thermal expansion' }, { value: 'heat', label: 'Specific heat capacity' }, { value: 'calorimetry', label: 'Calorimetry' }, { value: 'scales', label: 'Temperature scales' }], mode, onMode: (m: string) => { clock.reset(); setMode(m as Mode) } }
  if (mode === 'expansion') return <Expansion {...mp} />
  if (mode === 'heat') return <HeatCapacity {...mp} />
  if (mode === 'calorimetry') return <Calorimetry {...mp} />
  return <Scales {...mp} />
}
type MP = { modes: { value: string; label: string }[]; mode: Mode; onMode: (m: string) => void }
const METALS: MaterialId[] = ['copper', 'aluminium', 'brass', 'iron', 'steel']

function Expansion(mp: MP) {
  const { p, set, spec } = useParams()
  const [a, setA] = useState<MaterialId>('brass'), [b, setB] = useState<MaterialId>('iron')
  const L0 = 1 // m
  const dA = linearExpansion(L0, MATERIALS[a].alpha, p.deltaT), dB = linearExpansion(L0, MATERIALS[b].alpha, p.deltaT)
  // Bimetallic strip (equal thickness and modulus): curvature κ = 3 Δα ΔT / (2 t), t = total thickness.
  const t = 0.002, len = 0.15
  const kappa = (3 * (MATERIALS[a].alpha - MATERIALS[b].alpha) * p.deltaT) / (2 * t)
  const tipDefl = kappa !== 0 ? (1 - Math.cos(kappa * len)) / kappa : 0
  const SC = 12
  const arc = Array.from({ length: 30 }, (_, i) => { const s = (i / 29) * len; return kappa !== 0 ? [Math.sin(kappa * s) / kappa, (1 - Math.cos(kappa * s)) / kappa] : [s, 0] })
  return (
    <SimLayout
      {...mp}
      camera={{ position: [0.6, 0.8, 4], target: [0.6, 0.3, 0] }}
      scene={<group>
        {[a, b].map((m, i) => { const d = i === 0 ? dA : dB; return <group key={i} position={[0, 1.4 - i * 0.35, 0]}>
          <mesh position={[(L0 + d * 100) * 0.75, 0, 0]}><boxGeometry args={[(L0 + d * 100) * 1.5, 0.12, 0.12]} /><meshStandardMaterial color={MATERIALS[m].colour} metalness={0.6} /></mesh>
          <Label position={[(L0 + d * 100) * 1.5 + 0.4, 0, 0]} small always>{MATERIALS[m].name}: +{(d * 1000).toFixed(2)} mm</Label>
        </group> })}
        <Label position={[0.8, 1.7, 0]} small>expansion drawn ×100</Label>
        <mesh position={[-0.05, 0.2, 0]}><boxGeometry args={[0.1, 0.4, 0.3]} /><meshStandardMaterial color='#334155' /></mesh>
        {arc.slice(1).map(([x, y], i) => { const [x0, y0] = arc[i]; const mx = (x + x0) / 2, my = (y + y0) / 2; const ang = Math.atan2(y - y0, x - x0); return <group key={i} position={[mx * SC, my * SC + 0.2, 0]} rotation={[0, 0, ang]}>
          <mesh position={[0, 0.025, 0]}><boxGeometry args={[Math.hypot(x - x0, y - y0) * SC + 0.005, 0.05, 0.2]} /><meshStandardMaterial color={MATERIALS[b].colour} /></mesh>
          <mesh position={[0, -0.025, 0]}><boxGeometry args={[Math.hypot(x - x0, y - y0) * SC + 0.005, 0.05, 0.2]} /><meshStandardMaterial color={MATERIALS[a].colour} /></mesh>
        </group> })}
        <Label position={[len * SC * 0.5, -0.3, 0]} small always>bimetallic strip ({MATERIALS[a].name} below, {MATERIALS[b].name} above)</Label>
      </group>}
      controls={<div className='space-y-3'>
        <Slider spec={spec('deltaT')} value={p.deltaT} onChange={(v) => set('deltaT', v)} />
        <Segmented label='Metal A' value={a} onChange={setA} options={METALS.map((m) => ({ value: m, label: MATERIALS[m].name }))} />
        <Segmented label='Metal B' value={b} onChange={setB} options={METALS.map((m) => ({ value: m, label: MATERIALS[m].name }))} />
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label={`ΔL ${MATERIALS[a].name} (1 m rod)`} value={dA * 1000} unit='mm' strong />
        <Readout label={`ΔL ${MATERIALS[b].name} (1 m rod)`} value={dB * 1000} unit='mm' strong />
        <Readout label='α A / α B' value={`${(MATERIALS[a].alpha * 1e6).toFixed(1)} / ${(MATERIALS[b].alpha * 1e6).toFixed(1)} × 10⁻⁶ /K`} />
        <Readout label='Strip tip deflection (15 cm, 2 mm thick)' value={tipDefl * 1000} unit='mm' />
        <Readout label='Radius of curvature' value={kappa !== 0 ? 1 / Math.abs(kappa) : null} unit='m' />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>The strip bends toward the metal that expands less, because the other side becomes longer.</li><li>This is how thermostats and fire alarms switch circuits.</li></ul>}
    />
  )
}

function HeatCapacity(mp: MP) {
  const { p, set, spec } = useParams()
  useTicker(10)
  const [mat, setMat] = useState<string>('aluminium')
  const c = SPECIFIC_HEAT[mat]
  const s = useRef({ T: 20, E: 0, t: 0 })
  const ser = useRef(new Series(800))
  useOnReset(() => { s.current = { T: 20, E: 0, t: 0 }; ser.current.clear() })
  useSimFrame((dt) => { const x = s.current; const h = dt * 10; x.E += p.power * h; x.T += (p.power * h) / ((p.mass / 1000) * c); x.t += h; ser.current.push(x.t, x.T) })
  const x = s.current
  const slope = p.power / ((p.mass / 1000) * c)
  return (
    <SimLayout
      {...mp}
      camera={{ position: [1, 1, 2.5], target: [0, 0.3, 0] }}
      scene={<group>
        <mesh position={[0, 0.3, 0]}><cylinderGeometry args={[0.35, 0.35, 0.6, 32]} /><meshStandardMaterial color={mat === 'water' ? '#7dd3fc' : (MATERIALS as Record<string, { colour: string }>)[mat]?.colour ?? '#a1a1aa'} transparent={mat === 'water'} opacity={mat === 'water' ? 0.6 : 1} metalness={mat === 'water' ? 0 : 0.6} /></mesh>
        <mesh position={[0.12, 0.6, 0]}><cylinderGeometry args={[0.04, 0.04, 0.7, 12]} /><meshStandardMaterial color='#334155' /></mesh>
        <mesh position={[-0.12, 0.65, 0]}><cylinderGeometry args={[0.015, 0.015, 0.8, 8]} /><meshPhysicalMaterial color='#e0f2fe' transparent opacity={0.5} /></mesh>
        <Label position={[0, 1.1, 0]} always>{x.T.toFixed(1)} °C · {(x.E / 1000).toFixed(2)} kJ supplied</Label>
      </group>}
      graph={<Graph title='Temperature against energy supplied' xLabel='t (s)' yLabel='T (°C)' series={[{ label: 'T', color: '#dc2626', points: ser.current.points.slice() }]} height={150} legend={false} />}
      controls={<div className='space-y-3'>
        <Segmented label='Block' value={mat} onChange={setMat} options={['water', 'aluminium', 'copper', 'iron', 'glass'].map((m) => ({ value: m, label: m === 'water' ? 'Water' : MATERIALS[m as MaterialId].name }))} />
        <Slider spec={spec('mass')} value={p.mass} onChange={(v) => set('mass', v)} />
        <Slider spec={spec('power')} value={p.power} onChange={(v) => set('power', v)} />
        <Note>An immersion heater supplies E = P·t (time ×10). The slope of the graph is P/(mc).</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Specific heat capacity c' value={c} unit='J/(kg·K)' strong />
        <Readout label='Heating rate dT/dt = P/(mc)' value={slope} unit='K/s' />
        <Readout label='Energy supplied' value={x.E} unit='J' />
        <Readout label='c from the experiment E / (mΔT)' value={x.T > 20.01 ? x.E / ((p.mass / 1000) * (x.T - 20)) : null} unit='J/(kg·K)' />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>Water has a very high specific heat capacity, so it warms slowly and stores a lot of energy.</li></ul>}
    />
  )
}

function Calorimetry(mp: MP) {
  const { p, set, spec } = useParams()
  useTicker(10)
  const [metal, setMetal] = useState<MaterialId>('copper')
  const Ccal = 40 // J/K (calorimeter and stirrer)
  const Tw = 20
  const Tf = mixTemperature([{ m: p.mass / 1000, c: MATERIALS[metal].c, T: p.metalT }, { m: p.waterMass / 1000, c: 4186, T: Tw }, { m: 1, c: Ccal, T: Tw }])
  const dropped = useRef(false)
  const s = useRef({ Tm: p.metalT, Tw, t: 0 })
  const ser = useRef(new Series(600))
  useOnReset(() => { dropped.current = false; s.current = { Tm: p.metalT, Tw, t: 0 }; ser.current.clear() })
  useSimFrame((dt) => {
    if (!dropped.current) return
    const x = s.current, Cm = (p.mass / 1000) * MATERIALS[metal].c, Cw = (p.waterMass / 1000) * 4186 + Ccal
    const q = 3 * (x.Tm - x.Tw) * dt
    x.Tm -= q / Cm; x.Tw += q / Cw; x.t += dt; ser.current.push(x.t, x.Tw)
  })
  const { clock } = useSim()
  const x = s.current
  return (
    <SimLayout
      {...mp}
      camera={{ position: [0.8, 1.2, 2.6], target: [0, 0.4, 0] }}
      scene={<group>
        <mesh position={[0, 0.4, 0]}><cylinderGeometry args={[0.45, 0.45, 0.8, 32, 1, true]} /><meshStandardMaterial color='#cbd5e1' metalness={0.7} side={2} /></mesh>
        <mesh position={[0, 0.3, 0]}><cylinderGeometry args={[0.43, 0.43, 0.55, 32]} /><meshStandardMaterial color='#7dd3fc' transparent opacity={0.5} /></mesh>
        <mesh position={[0, dropped.current ? 0.15 : 1.3, 0]}><boxGeometry args={[0.2, 0.2, 0.2]} /><meshStandardMaterial color={MATERIALS[metal].colour} emissive='#f97316' emissiveIntensity={Math.max(0, (x.Tm - 60) / 300)} metalness={0.6} /></mesh>
        <Label position={[0.6, 0.9, 0]} always>water {x.Tw.toFixed(2)} °C</Label>
        <Label position={[0, 1.6, 0]} always>metal {x.Tm.toFixed(1)} °C</Label>
      </group>}
      graph={<Graph title='Water temperature' xLabel='t (s)' yLabel='T (°C)' series={[{ label: 'T', color: '#2563eb', points: ser.current.points.slice() }]} hlines={[{ y: Tf, label: 'Tf predicted' }]} height={140} legend={false} />}
      controls={<div className='space-y-3'>
        <Segmented label='Metal' value={metal} onChange={setMetal} options={METALS.map((m) => ({ value: m, label: MATERIALS[m].name }))} />
        <Slider spec={spec('mass')} value={p.mass} onChange={(v) => set('mass', v)} label='Metal mass' />
        <Slider spec={spec('metalT')} value={p.metalT} onChange={(v) => { set('metalT', v); if (!dropped.current) s.current.Tm = v }} />
        <Slider spec={spec('waterMass')} value={p.waterMass} onChange={(v) => set('waterMass', v)} />
        <Btn tone='primary' disabled={dropped.current} onClick={() => { dropped.current = true; s.current.Tm = p.metalT; if (!clock.playing) clock.play() }}>Drop the hot metal into the water</Btn>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Predicted final temperature' value={Tf} unit='°C' strong />
        <Readout label='Heat lost by metal mc(Tm − Tf)' value={(p.mass / 1000) * MATERIALS[metal].c * (p.metalT - Tf)} unit='J' />
        <Readout label='Heat gained by water + calorimeter' value={((p.waterMass / 1000) * 4186 + Ccal) * (Tf - Tw)} unit='J' />
        <Readout label='Calorimeter heat capacity' value={Ccal} unit='J/K' />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>The hot metal cools and the water warms until they reach the same final temperature; the heat lost equals the heat gained.</li></ul>}
    />
  )
}

function Scales(mp: MP) {
  const [C, setC] = useState(37)
  return (
    <SimLayout
      {...mp}
      camera={{ position: [0, 0.8, 3], target: [0, 0.8, 0] }}
      scene={<group>
        {[{ x: -0.8, label: '°C', v: C }, { x: 0, label: 'K', v: cToK(C) }, { x: 0.8, label: '°F', v: cToF(C) }].map((s) => <group key={s.label} position={[s.x, 0, 0]}>
          <mesh position={[0, 0.8, 0]}><cylinderGeometry args={[0.05, 0.05, 1.6, 12]} /><meshPhysicalMaterial color='#e0f2fe' transparent opacity={0.4} /></mesh>
          <mesh position={[0, (0.1 + ((C + 50) / 200) * 1.4) / 2, 0]}><cylinderGeometry args={[0.03, 0.03, 0.1 + ((C + 50) / 200) * 1.4, 10]} /><meshStandardMaterial color='#dc2626' /></mesh>
          <mesh position={[0, 0, 0]}><sphereGeometry args={[0.09, 16, 12]} /><meshStandardMaterial color='#dc2626' /></mesh>
          <Label position={[0, 1.8, 0]} always>{s.v.toFixed(2)} {s.label}</Label>
        </group>)}
      </group>}
      controls={<div className='space-y-3'><Range label='Temperature (°C)' value={C} min={-50} max={150} step={0.5} onChange={setC} /><Note>Fixed points: water freezes at 0 °C = 273.15 K = 32 °F and boils at 100 °C = 373.15 K = 212 °F.</Note></div>}
      readouts={<div className='space-y-1.5'><Readout label='Kelvin T(K) = T(°C) + 273.15' value={cToK(C)} unit='K' strong /><Readout label='Fahrenheit 1.8 T(°C) + 32' value={cToF(C)} unit='°F' strong /></div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>A change of 1 K equals a change of 1 °C; a change of 1 °F is only 5/9 of that.</li><li>0 K (−273.15 °C) is absolute zero.</li></ul>}
    />
  )
}
