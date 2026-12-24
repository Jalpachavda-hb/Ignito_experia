/** Van de Graaff generator: belt charging of the dome, humidity leakage, corona limit and spark breakdown of the gap. */
import { useMemo, useRef } from 'react'
// Frames are relayed through the simulation clock: this component is rendered outside the <Canvas>.
import { useAnyFrame as useFrame } from '../../../engine/core'
import * as THREE from 'three'
import { SimLayout } from '../../../engine/Shell'
import { Graph } from '../../../engine/Graph'
import { Readout, Slider } from '../../../engine/ui'
import { Series, substeps, useOnReset, useParams, useSim, useSimFrame, useTicker } from '../../../engine/core'
import { Label, Polyline } from '../../../engine/three'
import { Meter3D } from '../../instruments'
import { coronaVoltage, sparkVoltage, sphereC } from '../../science/emlab'

/** Leakage resistance of the column and air falls steeply with humidity (empirical: 10¹⁴ Ω at 10 % RH, ×e⁻¹ per 12 % RH). */
const leakR = (rh: number) => 1e14 * Math.exp(-(rh - 10) / 12)

export default function VanDeGraaff() {
  const { p, set, spec } = useParams()
  useTicker(12)
  const { clock } = useSim()
  const R = p.radius / 100, gap = p.gap / 100
  const C = sphereC(R)
  const Vspark = sparkVoltage(gap), Vcor = coronaVoltage(R)
  const st = useRef({ Q: 0, t: 0, flash: 0, sparks: [] as number[], Vmax: 0 })
  const ser = useRef(new Series(1500))
  useOnReset(() => { st.current = { Q: 0, t: 0, flash: 0, sparks: [], Vmax: 0 }; ser.current.clear() })
  useSimFrame((dt) => {
    const s = st.current
    substeps(dt, 1e-3, (h) => {
      const V = s.Q / C
      const Icor = V > Vcor ? 2e-15 * (V - Vcor) ** 2 : 0 // corona current grows quadratically above onset (Townsend)
      s.Q += (p.beltCurrent * 1e-6 - V / leakR(p.humidity) - Icor) * h
      s.t += h
      if (s.Q / C >= Vspark) { s.sparks.push(s.t); s.Q = 0.05 * s.Q; s.flash = 0.12 }
    })
    s.Vmax = Math.max(s.Vmax, s.Q / C)
    ser.current.push(s.t, s.Q / C / 1000)
  })
  const s = st.current
  const V = s.Q / C
  const intervals = s.sparks.slice(1).map((t, i) => t - s.sparks[i])
  const meanInterval = intervals.length ? intervals.reduce((a, b) => a + b, 0) / intervals.length : null
  const Vlim = Math.min(Vspark, Vcor + Math.sqrt((p.beltCurrent * 1e-6) / 2e-15))
  // Belt motion and spark visual.
  const belt = useRef<THREE.Group>(null)
  const flash = useRef<THREE.Group>(null)
  useFrame((_, dt) => {
    if (belt.current && clock.playing) belt.current.children.forEach((c) => { c.position.y = ((c.position.y - 0.25 + dt * 1.5) % 1.5) + 0.25 })
    s.flash = Math.max(0, s.flash - dt)
    if (flash.current) flash.current.visible = s.flash > 0
  })
  const domeY = 2.0, sphereX = R * 3 + gap * 3 + 0.25
  const spark = useMemo(() => { const pts: [number, number, number][] = []; for (let i = 0; i <= 10; i++) { const f = i / 10; pts.push([R * 3 + f * gap * 3, domeY + (i % 2 ? 0.05 : -0.05) * (i > 0 && i < 10 ? 1 : 0), 0]) } return pts }, [R, gap])
  const streamer = Math.min(1, V / Math.max(1, Vlim)) * (Math.PI / 2.2)
  return (
    <SimLayout
      camera={{ position: [1.2, 1.8, 3.6], target: [0.4, 1.4, 0] }}
      dark
      scene={<group>
        <mesh position={[0, 0.1, 0]}><boxGeometry args={[0.6, 0.2, 0.6]} /><meshStandardMaterial color='#334155' /></mesh>
        <mesh position={[0, 1.0, 0]}><cylinderGeometry args={[0.1, 0.1, 1.7, 24, 1, true]} /><meshPhysicalMaterial color='#e0f2fe' transparent opacity={0.25} side={2} /></mesh>
        <group ref={belt}>{Array.from({ length: 8 }, (_, i) => <mesh key={i} position={[0.02, 0.25 + (i * 1.5) / 8, 0.06]}><boxGeometry args={[0.1, 0.06, 0.005]} /><meshStandardMaterial color='#1f2937' /></mesh>)}</group>
        <mesh position={[0, domeY, 0]}><sphereGeometry args={[R * 3, 40, 30]} /><meshStandardMaterial color='#cbd5e1' metalness={0.95} roughness={0.15} emissive='#60a5fa' emissiveIntensity={V > Vcor ? 0.25 : 0} /></mesh>
        {[0, 1, 2, 3, 4].map((i) => <group key={i} position={[0, domeY + R * 3, 0]} rotation={[0, (i * 2 * Math.PI) / 5, 0]}><mesh rotation={[0, 0, -streamer]} position={[Math.sin(streamer) * 0.15, Math.cos(streamer) * 0.15, 0]}><boxGeometry args={[0.02, 0.3, 0.002]} /><meshStandardMaterial color='#fde68a' side={2} /></mesh></group>)}
        <mesh position={[sphereX, domeY, 0]}><sphereGeometry args={[0.18, 24, 18]} /><meshStandardMaterial color='#cbd5e1' metalness={0.9} roughness={0.2} /></mesh>
        <mesh position={[sphereX + 0.1, domeY - 0.9, 0]}><cylinderGeometry args={[0.015, 0.015, 1.8, 8]} /><meshStandardMaterial color='#475569' /></mesh>
        <Label position={[sphereX, domeY + 0.35, 0]} small always color='#0f172a'>grounded sphere, gap {p.gap} cm</Label>
        <group ref={flash} visible={false}><Polyline points={spark} color='#e0f2fe' radius={0.012} /><pointLight position={[R * 3 + gap * 1.5, domeY, 0]} color='#bfdbfe' intensity={8} distance={4} /></group>
        <Meter3D position={[-1.1, 0.5, 0.4]} label='Electrostatic voltmeter' value={V / 1000} unit='kV' digits={1} />
      </group>}
      graph={<Graph title='Dome potential' xLabel='t (s)' yLabel='V (kV)' series={[{ label: 'V', color: '#2563eb', points: ser.current.points.slice() }]} hlines={[{ y: Vspark / 1000, label: 'gap breakdown' }, ...(Vcor < Vspark ? [{ y: Vcor / 1000, label: 'corona onset' }] : [])]} height={160} legend={false} />}
      controls={<div className='space-y-3'>
        <Slider spec={spec('beltCurrent')} value={p.beltCurrent} onChange={(v) => set('beltCurrent', v)} />
        <Slider spec={spec('radius')} value={p.radius} onChange={(v) => set('radius', v)} />
        <Slider spec={spec('gap')} value={p.gap} onChange={(v) => set('gap', v)} />
        <Slider spec={spec('humidity')} value={p.humidity} onChange={(v) => set('humidity', v)} />
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Dome potential' value={V / 1000} unit='kV' strong />
        <Readout label='Charge on dome' value={s.Q * 1e6} unit='µC' />
        <Readout label='Capacitance 4πε₀R' value={C * 1e12} unit='pF' />
        <Readout label='Surface field V/R' value={V / R / 1e6} unit='MV/m' />
        <Readout label='Gap breakdown voltage' value={Vspark / 1000} unit='kV' />
        <Readout label='Corona onset' value={Vcor / 1000} unit='kV' />
        <Readout label='Sparks counted' value={s.sparks.length} />
        <Readout label='Mean time between sparks' value={meanInterval} unit='s' strong />
        <Readout label='Expected C·V_spark/I (no leakage)' value={(C * Vspark) / (p.beltCurrent * 1e-6)} unit='s' />
        <Readout label='Leakage resistance' value={leakR(p.humidity).toExponential(2)} unit='Ω' />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>A larger dome stores more charge at a given voltage (C ∝ R) and holds a higher voltage before corona.</li><li>A wider gap needs a higher voltage to spark, so the sparks are rarer but bigger.</li><li>In humid air the charge leaks away, so the maximum voltage falls.</li></ul>}
    />
  )
}
