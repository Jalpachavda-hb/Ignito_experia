/** Kundt's tube: the rod's fundamental drives the gas column; powder collects at displacement nodes when the column resonates. */
import { useEffect, useMemo, useRef, useState } from 'react'
// Frames are relayed through the simulation clock: this component is rendered outside the <Canvas>.
import { useAnyFrame as useFrame } from '../../../engine/core'
import * as THREE from 'three'
import { SimLayout } from '../../../engine/Shell'
import { Graph } from '../../../engine/Graph'
import { Readout, Select, Slider } from '../../../engine/ui'
import { useOnReset, useParams, useSim, useTicker } from '../../../engine/core'
import { Label } from '../../../engine/three'
import { GASES, RODS, columnResponse, gasSound, rodFreq, rodSound, type GasId, type RodId } from '../../science/waveslab'

const BINS = 240, TUBE = 1.2 // metres
export default function KundtTube() {
  const { p, set, spec } = useParams()
  useTicker(10)
  const { clock } = useSim()
  const [rod, setRod] = useState<RodId>('brass')
  const [gas, setGas] = useState<GasId>('air')
  const f = rodFreq(rod, p.rodL)
  const vg = gasSound(gas, p.T)
  const lam = vg / f
  const k = (2 * Math.PI) / lam
  const d = p.piston / 100
  const resp = columnResponse(d, k, 0.6)
  const respMax = columnResponse(lam / 2, k, 0.6)
  const strength = resp / respMax
  // Lycopodium powder as 720 grains with continuous positions (fraction of the column, 0 = rod end, 1 = piston).
  const NG = 720
  const grains = useRef(Float64Array.from({ length: NG }, (_, i) => (i + 0.5) / NG))
  const clear = () => { grains.current = Float64Array.from({ length: NG }, (_, i) => (i + 0.5) / NG) }
  useEffect(clear, [rod, gas, p.rodL, p.piston, p.T]) // eslint-disable-line react-hooks/exhaustive-deps
  useOnReset(clear)
  // Acoustic streaming drives grains down the gradient of the displacement amplitude² ∝ sin²(ku), where u = distance from
  // the rigid piston (a displacement node). The drift speed scales with the square of the column amplitude.
  useFrame((_, dt) => {
    if (!clock.playing) return
    const g = grains.current
    const h = Math.min(dt, 0.05) * clock.speed
    const vmax = (0.03 * Math.max(0, strength * strength - 0.25)) / 0.75 // m/s at full resonance; below the threshold, friction holds the powder
    if (vmax < 1e-6) return
    for (let i = 0; i < NG; i++) {
      const u = d * (1 - g[i])
      const du = -vmax * Math.sin(2 * k * u) * h // toward the nearest node u = nλ/2
      g[i] = Math.min(1, Math.max(0, g[i] - du / d))
    }
  })
  const pw = new Float32Array(BINS)
  for (const x of grains.current) pw[Math.min(BINS - 1, Math.floor(x * BINS))] += BINS / NG // 1 = undisturbed layer
  // Heaps are read from the simulated powder profile: local maxima at least 4× the undisturbed layer.
  const heaps: number[] = []
  for (let i = 1; i < BINS - 1; i++) if (pw[i] >= 4 && pw[i] >= pw[i - 1] && pw[i] > pw[i + 1]) heaps.push(((i + 0.5) / BINS) * d)
  const spacing = heaps.length >= 2 ? Math.abs(heaps[0] - heaps[heaps.length - 1]) / (heaps.length - 1) : null
  const S = 2.6 / TUBE
  const curve: [number, number][] = useMemo(() => Array.from({ length: 300 }, (_, i) => { const dd = 0.2 + (i / 299) * 1.0; return [dd * 100, columnResponse(dd, k, 0.6) / respMax] }), [k, respMax])
  return (
    <SimLayout
      camera={{ position: [0, 0.9, 2.4], target: [0.1, 0.5, 0] }}
      scene={<group>
        <mesh position={[0.1, 0.5, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.07, 0.07, TUBE * S, 32, 1, true]} /><meshPhysicalMaterial color='#e0f2fe' transparent opacity={0.25} side={2} depthWrite={false} /></mesh>
        {/* Rod entering from the left, clamped at its middle. */}
        <mesh position={[-1.2 - (p.rodL * 0.6) / 2, 0.5, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.012, 0.012, p.rodL * 0.6, 12]} /><meshStandardMaterial color={rod === 'glass' ? '#cbd5e1' : rod === 'brass' ? '#ca8a04' : '#94a3b8'} metalness={0.8} /></mesh>
        <mesh position={[-1.2 - p.rodL * 0.3, 0.42, 0]}><boxGeometry args={[0.05, 0.16, 0.12]} /><meshStandardMaterial color='#334155' /></mesh>
        <mesh position={[-1.18, 0.5, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.06, 0.06, 0.01, 24]} /><meshStandardMaterial color='#a1a1aa' /></mesh>
        <mesh position={[-1.18 + d * S, 0.5, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.066, 0.066, 0.03, 24]} /><meshStandardMaterial color='#475569' /></mesh>
        <mesh position={[-1.18 + d * S + 0.4, 0.5, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.008, 0.008, 0.8, 8]} /><meshStandardMaterial color='#64748b' /></mesh>
        {Array.from(pw).map((h, i) => <mesh key={i} position={[-1.18 + ((i + 0.5) / BINS) * d * S, 0.44 + Math.min(0.05, h * 0.012) / 2, 0]}><boxGeometry args={[(d * S) / BINS + 0.001, Math.max(0.001, Math.min(0.05, h * 0.012)), 0.06]} /><meshStandardMaterial color='#facc15' /></mesh>)}
        <Label position={[-1.18 + (d * S) / 2, 0.68, 0]} small always>{strength > 0.6 ? 'resonance: powder forms heaps' : 'off resonance: move the piston'}</Label>
      </group>}
      graph={<Graph title='Column response against piston position' xLabel='piston (cm)' yLabel='relative amplitude' series={[{ label: 'response', color: '#2563eb', points: curve }]} markers={[{ x: p.piston, y: strength }]} height={150} legend={false} />}
      controls={<div className='space-y-3'>
        <Select label='Rod' value={rod} onChange={setRod} options={(Object.keys(RODS) as RodId[]).map((x) => ({ value: x, label: RODS[x].name }))} />
        <Select label='Gas in the tube' value={gas} onChange={setGas} options={(Object.keys(GASES) as GasId[]).map((x) => ({ value: x, label: GASES[x].name }))} />
        <Slider spec={spec('rodL')} value={p.rodL} onChange={(v) => set('rodL', v)} />
        <Slider spec={spec('piston')} value={p.piston} onChange={(v) => set('piston', v)} />
        <Slider spec={spec('T')} value={p.T} onChange={(v) => set('T', v)} />
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Rod frequency v_rod/2L' value={f} unit='Hz' />
        <Readout label='Column response' value={strength * 100} unit='% of peak' strong />
        <Readout label='Heap spacing (measured)' value={spacing !== null ? spacing * 100 : null} unit='cm' strong />
        <Readout label='Speed of sound in gas 2f·d' value={spacing !== null ? 2 * f * spacing : null} unit='m/s' strong hint={`Theory √(γRT/M) = ${vg.toFixed(1)} m/s`} />
        <Readout label='Young modulus of rod ρv²' value={spacing !== null ? (RODS[rod].rho * (2 * p.rodL * f) ** 2) / 1e9 : null} unit='GPa' hint={`v_rod = ${rodSound(rod).toFixed(0)} m/s`} />
        <Readout label='Ratio v_rod/v_gas = L/d' value={spacing !== null ? p.rodL / spacing : null} />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>Heaps form only when the piston makes the column resonate; they sit at displacement nodes λ/2 apart.</li><li>In helium the heaps are about three times farther apart, because sound travels faster.</li></ul>}
    />
  )
}
