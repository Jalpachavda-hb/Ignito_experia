/** Fluid dynamics: continuity and Bernoulli in a Venturi tube, viscous fall (Stokes) and capillary rise (surface tension). */
import { useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { SimLayout } from '../../engine/Shell'
import { Graph } from '../../engine/Graph'
import { Note, Readout, Segmented, Slider } from '../../engine/ui'
import { Series, substeps, useOnReset, useParams, useSim, useSimFrame, useTicker } from '../../engine/core'
import { Label } from '../../engine/three'
import { hash } from '../scene'
import { FLUIDS, capillaryRise, stokes, venturi, type FluidId } from '../science/fluids'

type Mode = 'venturi' | 'viscosity' | 'capillary'
export default function FluidDynamics() {
  const [mode, setMode] = useState<Mode>('venturi')
  const { clock } = useSim()
  const mp = { modes: [{ value: 'venturi', label: 'Continuity and Bernoulli' }, { value: 'viscosity', label: 'Viscosity (falling ball)' }, { value: 'capillary', label: 'Surface tension' }], mode, onMode: (m: string) => { clock.reset(); setMode(m as Mode) } }
  if (mode === 'venturi') return <Venturi {...mp} />
  if (mode === 'viscosity') return <Viscosity {...mp} />
  return <Capillary {...mp} />
}
type MP = { modes: { value: string; label: string }[]; mode: Mode; onMode: (m: string) => void }

function Venturi(mp: MP) {
  const { p, set, spec } = useParams()
  const v = venturi(p.v1, p.ratio)
  const r1 = 0.45, r2 = r1 / Math.sqrt(p.ratio)
  const radius = (x: number) => { const t = Math.max(0, Math.min(1, (Math.abs(x) - 0.4) / 0.8)); return r2 + (r1 - r2) * THREE.MathUtils.smoothstep(t, 0, 1) }
  const prof = useMemo(() => { const pts: THREE.Vector2[] = []; for (let i = 0; i <= 60; i++) { const x = -2 + (4 * i) / 60; pts.push(new THREE.Vector2(radius(x), x)) } return pts }, [r2]) // eslint-disable-line react-hooks/exhaustive-deps
  const dots = useRef<THREE.InstancedMesh>(null)
  const m4 = useMemo(() => new THREE.Matrix4(), [])
  const P = useRef(Array.from({ length: 150 }, (_, i) => ({ x: -2 + hash(i, 1) * 4, f: hash(i, 2) * 0.9, a: hash(i, 3) * Math.PI * 2 })))
  const { clock } = useSim()
  useFrame((_, dt) => {
    if (!dots.current) return
    const d = clock.playing ? Math.min(dt, 0.05) * clock.speed : 0
    P.current.forEach((q, i) => {
      const r = radius(q.x)
      q.x += d * p.v1 * (r1 * r1) / (r * r) * 0.5 // speed ∝ 1/A (continuity)
      if (q.x > 2) q.x = -2
      m4.makeTranslation(q.x, Math.cos(q.a) * q.f * r, Math.sin(q.a) * q.f * r)
      dots.current!.setMatrixAt(i, m4)
    })
    dots.current.instanceMatrix.needsUpdate = true
  })
  const h1 = 0.6, h2 = h1 - Math.min(0.55, v.dh * 0.5)
  return (
    <SimLayout
      {...mp}
      camera={{ position: [0, 1.2, 4.5], target: [0, 0.3, 0] }}
      scene={<group>
        <mesh rotation={[0, 0, -Math.PI / 2]}><latheGeometry args={[prof, 40]} /><meshPhysicalMaterial color='#e0f2fe' transparent opacity={0.25} side={THREE.DoubleSide} /></mesh>
        <instancedMesh ref={dots} args={[undefined, undefined, 150]}><sphereGeometry args={[0.025, 6, 5]} /><meshStandardMaterial color='#2563eb' /></instancedMesh>
        {[[-1.6, r1, h1], [0, r2, h2]].map(([x, r, hh], i) => <group key={i} position={[x, r, 0]}>
          <mesh position={[0, 0.6, 0]}><cylinderGeometry args={[0.04, 0.04, 1.2, 12, 1, true]} /><meshPhysicalMaterial color='#e0f2fe' transparent opacity={0.4} side={THREE.DoubleSide} /></mesh>
          <mesh position={[0, hh / 2, 0]}><cylinderGeometry args={[0.035, 0.035, Math.max(0.01, hh), 12]} /><meshStandardMaterial color='#7dd3fc' /></mesh>
        </group>)}
        <Label position={[-1.6, r1 + 1.3, 0]} small always>wide section</Label>
        <Label position={[0, r2 + 1.3, 0]} small always>throat</Label>
      </group>}
      controls={<div className='space-y-3'>
        <Slider spec={spec('v1')} value={p.v1} onChange={(x) => set('v1', x)} />
        <Slider spec={spec('ratio')} value={p.ratio} onChange={(x) => set('ratio', x)} />
        <Note>The water columns are manometers: their heights show the static pressure.</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Speed in the throat v₂ = v₁A₁/A₂' value={v.v2} unit='m/s' strong />
        <Readout label='Volume flow rate A₁v₁ (5 cm diameter)' value={Math.PI * 0.025 ** 2 * p.v1 * 1000} unit='L/s' />
        <Readout label='Pressure drop ½ρ(v₂² − v₁²)' value={v.dP / 1000} unit='kPa' strong />
        <Readout label='Manometer height difference' value={v.dh * 100} unit='cm' />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>Where the pipe narrows, the water speeds up (continuity) and its pressure falls (Bernoulli).</li><li>The same principle explains aerofoil lift, atomisers and the Venturi meter.</li></ul>}
    />
  )
}

function Viscosity(mp: MP) {
  const { p, set, spec } = useParams()
  useTicker(15)
  const [fluid, setFluid] = useState<FluidId>('glycerol')
  const [ball, setBall] = useState<'steel' | 'glass'>('steel')
  const rhoS = ball === 'steel' ? 7850 : 2500
  const r = p.ballRadius / 1000
  const st = stokes(r, rhoS, fluid)
  const f = FLUIDS[fluid]
  const s = useRef({ y: 0, v: 0, t: 0 })
  const ser = useRef(new Series(800))
  useOnReset(() => { s.current = { y: 0, v: 0, t: 0 }; ser.current.clear() })
  useSimFrame((dt) => substeps(dt, 1e-4, (h) => {
    const x = s.current
    if (x.y > 1) return
    const m = (4 / 3) * Math.PI * r ** 3 * rhoS
    const W = m * 9.81, B = (4 / 3) * Math.PI * r ** 3 * f.rho * 9.81
    // Drag: Stokes term plus a quadratic term (C_d ≈ 0.4) so that high Reynolds numbers stay physical.
    const drag = 6 * Math.PI * f.eta * r * x.v + 0.5 * f.rho * 0.4 * Math.PI * r * r * x.v * Math.abs(x.v)
    x.v += ((W - B - drag) / m) * h; x.y += x.v * h; x.t += h
    if (Math.round(x.t / h) % 50 === 0) ser.current.push(x.t, x.v * 100)
  }))
  const x = s.current
  return (
    <SimLayout
      {...mp}
      camera={{ position: [0.6, 0.8, 2.6], target: [0, 0.6, 0] }}
      scene={<group>
        <mesh position={[0, 0.6, 0]}><cylinderGeometry args={[0.2, 0.2, 1.25, 32, 1, true]} /><meshPhysicalMaterial color='#e0f2fe' transparent opacity={0.25} side={THREE.DoubleSide} /></mesh>
        <mesh position={[0, 0.58, 0]}><cylinderGeometry args={[0.19, 0.19, 1.18, 32]} /><meshStandardMaterial color={f.colour} transparent opacity={0.45} depthWrite={false} /></mesh>
        <mesh position={[0, 1.15 - Math.min(1, x.y) * 1.12, 0]}><sphereGeometry args={[Math.max(0.012, r * 10), 16, 12]} /><meshStandardMaterial color={ball === 'steel' ? '#9ca3af' : '#e0f2fe'} metalness={ball === 'steel' ? 0.9 : 0} /></mesh>
        {[0.25, 0.5, 0.75].map((m) => <Label key={m} position={[0.3, 1.15 - m * 1.12, 0]} small>{m * 100} cm</Label>)}
      </group>}
      graph={<Graph title='Speed of the falling ball' xLabel='t (s)' yLabel='v (cm/s)' series={[{ label: 'v', color: '#dc2626', points: ser.current.points.slice() }]} hlines={[{ y: st.vt * 100, label: 'Stokes terminal' }]} height={150} legend={false} />}
      controls={<div className='space-y-3'>
        <Segmented label='Liquid' value={fluid} onChange={setFluid} options={(['glycerol', 'oil', 'water'] as FluidId[]).map((q) => ({ value: q, label: FLUIDS[q].name }))} />
        <Segmented label='Ball' value={ball} onChange={setBall} options={[{ value: 'steel', label: 'Steel' }, { value: 'glass', label: 'Glass' }]} />
        <Slider spec={spec('ballRadius')} value={p.ballRadius} onChange={(v) => set('ballRadius', v)} />
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Speed' value={x.v * 100} unit='cm/s' strong />
        <Readout label='Stokes terminal velocity' value={st.vt * 100} unit='cm/s' />
        <Readout label='Reynolds number at v_t' value={st.Re} hint={st.valid ? "Re < 1: Stokes' law valid" : "Re > 1: Stokes' law over-predicts"} />
        <Readout label='Viscosity η' value={f.eta} unit='Pa·s' />
        <Readout label='Distance fallen' value={Math.min(1, x.y) * 100} unit='cm' />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>The ball speeds up until weight = upthrust + viscous drag, then falls at constant terminal velocity.</li><li>Terminal velocity ∝ r²: doubling the radius makes it four times faster (in the Stokes regime).</li></ul>}
    />
  )
}

function Capillary(mp: MP) {
  const { p, set, spec } = useParams()
  const [liquid, setLiquid] = useState<'water' | 'mercury'>('water')
  const theta = liquid === 'water' ? 0 : 140
  const f = FLUIDS[liquid]
  const radii = [p.tubeRadius, p.tubeRadius * 2, p.tubeRadius * 4]
  const hs = radii.map((r) => capillaryRise(f.gamma, theta, f.rho, r / 1000))
  return (
    <SimLayout
      {...mp}
      camera={{ position: [0, 0.6, 2.4], target: [0, 0.4, 0] }}
      scene={<group>
        <mesh position={[0, 0.1, 0]}><boxGeometry args={[1.6, 0.2, 0.6]} /><meshStandardMaterial color={f.colour} transparent opacity={0.6} /></mesh>
        {radii.map((r, i) => { const h = hs[i] * 10; return <group key={i} position={[(i - 1) * 0.45, 0, 0]}>
          <mesh position={[0, 0.6, 0]}><cylinderGeometry args={[0.02 + r * 0.02, 0.02 + r * 0.02, 1, 16, 1, true]} /><meshPhysicalMaterial color='#e0f2fe' transparent opacity={0.4} side={THREE.DoubleSide} /></mesh>
          <mesh position={[0, 0.2 + h / 2, 0]}><cylinderGeometry args={[0.018 + r * 0.02, 0.018 + r * 0.02, Math.max(0.005, Math.abs(h)), 16]} /><meshStandardMaterial color={f.colour} /></mesh>
          <Label position={[0, 1.2, 0]} small always>r = {r.toFixed(2)} mm: {(hs[i] * 1000).toFixed(1)} mm</Label>
        </group> })}
      </group>}
      controls={<div className='space-y-3'>
        <Segmented label='Liquid' value={liquid} onChange={setLiquid} options={[{ value: 'water', label: 'Water (wets glass)' }, { value: 'mercury', label: 'Mercury (does not wet)' }]} />
        <Slider spec={spec('tubeRadius')} value={p.tubeRadius} onChange={(v) => set('tubeRadius', v)} label='Narrowest tube radius' />
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Surface tension γ' value={f.gamma} unit='N/m' />
        <Readout label='Contact angle' value={theta} unit='°' />
        {radii.map((r, i) => <Readout key={i} label={`Height in r = ${r.toFixed(2)} mm tube`} value={hs[i] * 1000} unit='mm' strong={i === 0} />)}
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>Water rises higher in narrower tubes (h ∝ 1/r); mercury is depressed below the outside level.</li><li>Capillarity helps water rise in soil, paper and plant stems.</li></ul>}
    />
  )
}
