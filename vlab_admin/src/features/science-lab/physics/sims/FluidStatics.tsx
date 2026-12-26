/** Fluid statics: pressure with depth, buoyancy (Archimedes), the hydraulic lift (Pascal) and atmospheric pressure with altitude. */
import { useRef, useState } from 'react'
import { SimLayout } from '../../engine/Shell'
import { Graph } from '../../engine/Graph'
import { Btn, Note, Readout, Segmented, Slider } from '../../engine/ui'
import { substeps, useOnReset, useParams, useSim, useSimFrame, useTicker } from '../../engine/core'
import { Arrow, Label } from '../../engine/three'
import { FLUIDS, P_ATM, barometric, buoyancy, hydraulic, hydrostatic, isa, type FluidId } from '../science/fluids'

type Mode = 'pressure' | 'buoyancy' | 'hydraulic' | 'atmosphere'
const FL = (Object.keys(FLUIDS) as FluidId[]).filter((f) => f !== 'glycerol')
export default function FluidStatics() {
  const [mode, setMode] = useState<Mode>('buoyancy')
  const { clock } = useSim()
  const mp = { modes: [{ value: 'pressure', label: 'Pressure and depth' }, { value: 'buoyancy', label: 'Buoyancy' }, { value: 'hydraulic', label: 'Hydraulic lift' }, { value: 'atmosphere', label: 'Atmosphere' }], mode, onMode: (m: string) => { clock.reset(); setMode(m as Mode) } }
  if (mode === 'pressure') return <Pressure {...mp} />
  if (mode === 'buoyancy') return <Buoyancy {...mp} />
  if (mode === 'hydraulic') return <Hydraulic {...mp} />
  return <Atmosphere {...mp} />
}
type MP = { modes: { value: string; label: string }[]; mode: Mode; onMode: (m: string) => void }

function Tank({ fluid, depth = 3, width = 2 }: { fluid: FluidId; depth?: number; width?: number }) {
  return <group>
    <mesh position={[0, depth / 2, 0]}><boxGeometry args={[width, depth + 0.4, 1.2]} /><meshPhysicalMaterial color='#e0f2fe' transparent opacity={0.15} /></mesh>
    <mesh position={[0, depth / 2, 0]}><boxGeometry args={[width - 0.05, depth, 1.15]} /><meshStandardMaterial color={FLUIDS[fluid].colour} transparent opacity={0.4} depthWrite={false} /></mesh>
  </group>
}

function Pressure(mp: MP) {
  const { p, set, spec } = useParams()
  const [fluid, setFluid] = useState<FluidId>('water')
  const P = hydrostatic(FLUIDS[fluid].rho, 9.81, p.depth)
  const gauge = P - P_ATM
  const curve: [number, number][] = Array.from({ length: 31 }, (_, i) => [i * 0.1, hydrostatic(FLUIDS[fluid].rho, 9.81, i * 0.1) / 1000])
  return (
    <SimLayout
      {...mp}
      camera={{ position: [2.5, 1.8, 4.5], target: [0, 1.5, 0] }}
      scene={<group>
        <Tank fluid={fluid} />
        <group position={[0, 3 - p.depth, 0]}>
          <mesh><sphereGeometry args={[0.08, 16, 12]} /><meshStandardMaterial color='#0f172a' /></mesh>
          {[[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0]].map((d, i) => <Arrow key={i} from={[d[0] * 0.5, d[1] * 0.5, 0]} vec={[-d[0] * gauge, -d[1] * gauge, 0]} scale={0.00002} maxLength={0.4} color='#2563eb' />)}
          <Label position={[0.9, 0, 0]} measure always>{(P / 1000).toFixed(2)} kPa</Label>
        </group>
        <mesh position={[1.4, 3.2 - (gauge / (FLUIDS.water.rho * 9.81)) / 2, 0]}><boxGeometry args={[0.04, Math.max(0.01, gauge / (FLUIDS.water.rho * 9.81)), 0.04]} /><meshStandardMaterial color='#2563eb' /></mesh>
        <Label position={[1.4, 3.5, 0]} small>U-tube Δh (water)</Label>
      </group>}
      graph={<Graph title='Pressure against depth' xLabel='depth (m)' yLabel='P (kPa)' series={[{ label: 'P', color: '#2563eb', points: curve }]} markers={[{ x: p.depth, y: P / 1000 }]} height={150} legend={false} />}
      controls={<div className='space-y-3'>
        <Segmented label='Liquid' value={fluid} onChange={setFluid} options={FL.map((f) => ({ value: f, label: FLUIDS[f].name }))} />
        <Slider spec={spec('depth')} value={p.depth} onChange={(v) => set('depth', v)} />
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Absolute pressure P₀ + ρgh' value={P / 1000} unit='kPa' strong />
        <Readout label='Gauge pressure ρgh' value={gauge / 1000} unit='kPa' />
        <Readout label='Density ρ' value={FLUIDS[fluid].rho} unit='kg/m³' />
        <Readout label='Water manometer reading' value={(gauge / (FLUIDS.water.rho * 9.81)) * 100} unit='cm' />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>Pressure increases linearly with depth and acts equally in all directions at a point.</li><li>It does not depend on the shape of the container, only on depth and density.</li></ul>}
    />
  )
}

function Buoyancy(mp: MP) {
  const { p, set, spec } = useParams()
  useTicker(15)
  const [fluid, setFluid] = useState<FluidId>('water')
  const rhoF = FLUIDS[fluid].rho
  const V = p.volume / 1000
  const side = Math.cbrt(V) // m
  const S = 2.2 // scene units per metre for the object box
  const s = useRef({ y: 0.6, v: 0 }) // y = height of the block's bottom above the surface (m)
  useOnReset(() => { s.current = { y: 0.6, v: 0 } })
  useSimFrame((dt) => substeps(dt, 0.002, (h) => {
    const x = s.current
    const sub = Math.max(0, Math.min(side, -x.y)) // submerged depth
    const m = p.objDensity * V
    const Fb = rhoF * side * side * sub * 9.81
    const drag = 6 * x.v * Math.abs(x.v) * rhoF * side * side * (sub > 0 ? 1 : 0.001) + 4 * Math.sqrt(m) * x.v * (sub > 0 ? 1 : 0)
    const a = (Fb - m * 9.81 - drag) / m
    x.v += a * h; x.y += x.v * h
    if (x.y < -1.4) { x.y = -1.4; x.v = 0 } // tank floor
  }))
  const b = buoyancy(p.objDensity, V, rhoF, 9.81)
  const x = s.current
  const sub = Math.max(0, Math.min(side, -x.y))
  return (
    <SimLayout
      {...mp}
      camera={{ position: [2.2, 2, 4.5], target: [0, 1.5, 0] }}
      scene={<group>
        <Tank fluid={fluid} />
        <mesh position={[0, 3 + (x.y + side / 2) * S, 0]} castShadow><boxGeometry args={[side * S, side * S, side * S]} /><meshStandardMaterial color={p.objDensity > 2000 ? '#71717a' : p.objDensity > rhoF ? '#a16207' : '#facc15'} /></mesh>
        <Arrow from={[side * S / 2 + 0.2, 3 + (x.y + side / 2) * S, 0]} vec={[0, rhoF * side * side * sub * 9.81, 0]} scale={0.02} maxLength={1.2} color='#2563eb' label='Fb' />
        <Arrow from={[-side * S / 2 - 0.2, 3 + (x.y + side / 2) * S, 0]} vec={[0, -p.objDensity * V * 9.81, 0]} scale={0.02} maxLength={1.2} color='#dc2626' label='W' />
      </group>}
      controls={<div className='space-y-3'>
        <Segmented label='Liquid' value={fluid} onChange={setFluid} options={FL.map((f) => ({ value: f, label: FLUIDS[f].name }))} />
        <Slider spec={spec('objDensity')} value={p.objDensity} onChange={(v) => set('objDensity', v)} />
        <Slider spec={spec('volume')} value={p.volume} onChange={(v) => set('volume', v)} />
        <div className='grid grid-cols-3 gap-1'>{[['Wood', 600], ['Ice', 917], ['Aluminium', 2700], ['Iron', 7874], ['Lead', 11340], ['Cork', 240]].map(([n, d]) => <Btn key={n as string} onClick={() => set('objDensity', d as number)}>{n}</Btn>)}</div>
        <Note>Press Play to drop the block into the liquid; press Reset to lift it out again.</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Weight mg' value={b.W} unit='N' />
        <Readout label='Buoyant force now ρ_f V_sub g' value={rhoF * side * side * sub * 9.81} unit='N' strong />
        <Readout label='Floats?' value={b.floats ? 'Yes' : 'No: it sinks'} strong />
        <Readout label='Fraction submerged when floating' value={b.floats ? b.frac * 100 : 100} unit='%' />
        <Readout label='Apparent weight when fully submerged' value={Math.max(0, b.apparent)} unit='N' />
        <Readout label='Displaced liquid (at rest)' value={(b.floats ? b.frac : 1) * p.volume} unit='L' />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>The upthrust equals the weight of the liquid displaced (Archimedes).</li><li>An object floats when its density is less than the liquid's; then V_sub/V = ρ_object/ρ_liquid.</li><li>Ice floats with about 92 % of its volume under water.</li></ul>}
    />
  )
}

function Hydraulic(mp: MP) {
  const { p, set, spec } = useParams()
  const h = hydraulic(p.f1, p.a1, p.a2)
  const [push, setPush] = useState(0) // small piston travel (cm)
  const lift = push * h.travelRatio
  return (
    <SimLayout
      {...mp}
      camera={{ position: [0, 1.5, 5], target: [0, 1, 0] }}
      scene={<group>
        <mesh position={[0, 0.2, 0]}><boxGeometry args={[3.4, 0.3, 0.6]} /><meshStandardMaterial color='#7dd3fc' transparent opacity={0.6} /></mesh>
        <mesh position={[-1.4, 0.9 - push / 40, 0]}><cylinderGeometry args={[Math.sqrt(p.a1) * 0.05, Math.sqrt(p.a1) * 0.05, 1.2, 24]} /><meshStandardMaterial color='#7dd3fc' transparent opacity={0.5} /></mesh>
        <mesh position={[1.1, 0.9 + lift / 40, 0]}><cylinderGeometry args={[Math.sqrt(p.a2) * 0.05, Math.sqrt(p.a2) * 0.05, 1.2, 32]} /><meshStandardMaterial color='#7dd3fc' transparent opacity={0.5} /></mesh>
        <mesh position={[1.1, 1.6 + lift / 40, 0]}><boxGeometry args={[1, 0.4, 0.6]} /><meshStandardMaterial color='#dc2626' /></mesh>
        <Arrow from={[-1.4, 2.2 - push / 40, 0]} vec={[0, -p.f1, 0]} scale={0.004} maxLength={0.8} color='#2563eb' label={`F₁ = ${p.f1} N`} />
        <Label position={[1.1, 2.2 + lift / 40, 0]} always>F₂ = {h.F2.toFixed(0)} N</Label>
      </group>}
      controls={<div className='space-y-3'>
        <Slider spec={spec('f1')} value={p.f1} onChange={(v) => set('f1', v)} />
        <Slider spec={spec('a1')} value={p.a1} onChange={(v) => set('a1', v)} />
        <Slider spec={spec('a2')} value={p.a2} onChange={(v) => set('a2', v)} />
        <Slider spec={{ key: 'push', label: 'Push the small piston down', unit: 'cm', default: 0, min: 0, max: 20, step: 0.5 }} value={push} onChange={setPush} />
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Pressure transmitted P = F₁/A₁' value={h.P * 10} unit='kPa' />
        <Readout label='Output force F₂ = P·A₂' value={h.F2} unit='N' strong />
        <Readout label='Force multiplication A₂/A₁' value={p.a2 / p.a1} />
        <Readout label='Large piston rises' value={lift} unit='cm' />
        <Readout label='Work in = work out' value={`${((p.f1 * push) / 100).toFixed(2)} J = ${((h.F2 * lift) / 100).toFixed(2)} J`} />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>Pascal's law: pressure applied to an enclosed liquid is transmitted equally throughout it.</li><li>The large piston gets a large force but moves only a small distance; energy is conserved.</li></ul>}
    />
  )
}

function Atmosphere(mp: MP) {
  const { p, set, spec } = useParams()
  const P = barometric(p.altitude), Pisa = isa(p.altitude)
  const hg = (Pisa / (FLUIDS.mercury.rho * 9.81)) * 1000
  const curve: [number, number][] = Array.from({ length: 46 }, (_, i) => [i * 200, isa(i * 200) / 1000])
  const iso: [number, number][] = Array.from({ length: 46 }, (_, i) => [i * 200, barometric(i * 200) / 1000])
  return (
    <SimLayout
      {...mp}
      camera={{ position: [0, 1, 3.4], target: [0, 0.9, 0] }}
      scene={<group>
        <mesh position={[0, 0.1, 0]}><cylinderGeometry args={[0.4, 0.4, 0.2, 32]} /><meshStandardMaterial color='#a1a1aa' metalness={0.8} /></mesh>
        <mesh position={[0, 1.05, 0]}><cylinderGeometry args={[0.05, 0.05, 1.8, 16]} /><meshPhysicalMaterial color='#e0f2fe' transparent opacity={0.35} /></mesh>
        <mesh position={[0, 0.2 + (hg / 1000) * 1.1, 0]}><cylinderGeometry args={[0.04, 0.04, (hg / 1000) * 2.2, 16]} /><meshStandardMaterial color='#a1a1aa' metalness={0.9} /></mesh>
        <Label position={[0.4, 0.2 + (hg / 1000) * 2.2, 0]} always>{hg.toFixed(0)} mm Hg</Label>
      </group>}
      graph={<Graph title='Air pressure against altitude' xLabel='altitude (m)' yLabel='P (kPa)' series={[{ label: 'Standard atmosphere', color: '#2563eb', points: curve }, { label: 'Isothermal model', color: '#94a3b8', points: iso, dashed: true }]} markers={[{ x: p.altitude, y: Pisa / 1000 }]} height={160} />}
      controls={<div className='space-y-3'><Slider spec={spec('altitude')} value={p.altitude} onChange={(v) => set('altitude', v)} /><div className='grid grid-cols-3 gap-1'>{[['Sea level', 0], ['Shimla', 2276], ['Everest', 8849]].map(([n, h]) => <Btn key={n as string} onClick={() => set('altitude', Math.min(9000, h as number))}>{n}</Btn>)}</div></div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Pressure (standard atmosphere)' value={Pisa / 1000} unit='kPa' strong />
        <Readout label='Pressure (isothermal model)' value={P / 1000} unit='kPa' />
        <Readout label='Barometer height' value={hg} unit='mm Hg' />
        <Readout label='Fraction of sea-level pressure' value={(Pisa / P_ATM) * 100} unit='%' />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>Air pressure falls with height because less air lies above; at about 5.5 km it is half the sea-level value.</li><li>A mercury barometer at sea level stands at 760 mm.</li></ul>}
    />
  )
}
