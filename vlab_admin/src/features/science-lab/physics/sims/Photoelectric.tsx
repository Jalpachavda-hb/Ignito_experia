/**
 * Photoelectric effect. Every electron is emitted with a kinetic energy drawn from [0, KEmax] and moves through
 * the uniform field between the plates. Using energy units (KE = v², gap = 1), d(v²)/ds = V, so the
 * acceleration is V/2. Each electron is collected if it reaches the anode. The counted current comes from
 * these simulated electrons and is shown beside the analytic model.
 */
import { useMemo, useRef, useState } from 'react'
// Frames are relayed through the simulation clock: this component is rendered outside the <Canvas>.
import { useAnyFrame as useFrame } from '../../engine/core'
import * as THREE from 'three'
import { SimLayout } from '../../engine/Shell'
import { Graph } from '../../engine/Graph'
import { Btn, Note, Readout, Select, Slider } from '../../engine/ui'
import { useOnReset, useParams, useSim, useTicker } from '../../engine/core'
import { Label, wavelengthToColor } from '../../engine/three'
import { HC_EV_NM, METALS, photo, photonEv, thresholdNm } from '../science/modern'

const MAXE = 400
const GAP = 3 // scene units between the plates
type E = { s: number; v: number; y: number; z: number }

export default function Photoelectric() {
  const { p, set, spec } = useParams()
  const { clock } = useSim()
  useTicker(10)
  const [metalId, setMetal] = useState<string>('Na')
  const metal = METALS.find((m) => m.id === metalId)!
  const ph = photo(p.wavelength, p.intensity, metal.phi, p.voltage)
  const els = useRef<E[]>([])
  const acc = useRef({ spawn: 0, collected: 0, window: [] as number[], tNow: 0 })
  const [records, setRecords] = useState<{ f: number; V0: number; metal: string }[]>([])
  const mesh = useRef<THREE.InstancedMesh>(null)
  const m4 = useMemo(() => new THREE.Matrix4(), [])
  useOnReset(() => { els.current = []; acc.current = { spawn: 0, collected: 0, window: [], tNow: 0 } })

  // Simulated emission rate (electrons per second on screen) ∝ the model's saturation current.
  const sat = photo(p.wavelength, p.intensity, metal.phi, 5).current
  const rate = ph.emitted ? sat * 60 : 0
  useFrame((_, rdt) => {
    const a = acc.current
    if (clock.playing) {
      const dt = Math.min(rdt, 0.05) * clock.speed
      a.tNow += dt
      a.spawn += rate * dt
      while (a.spawn >= 1 && els.current.length < MAXE) {
        a.spawn -= 1
        const ke = Math.random() * ph.KEmax // eV, uniform in [0, KEmax] (model assumption)
        els.current.push({ s: 0, v: Math.sqrt(Math.max(ke, 1e-4)), y: (Math.random() - 0.5) * 1.2, z: (Math.random() - 0.5) * 1.2 })
      }
      if (a.spawn >= 1) a.spawn = 0
      const k = 1.6 // visual time scale
      const next: E[] = []
      for (const e of els.current) {
        e.v += (p.voltage / 2) * dt * k
        e.s += e.v * dt * k
        if (e.s >= 1) { a.collected++; a.window.push(a.tNow) } else if (e.s >= 0) next.push(e)
      }
      els.current = next
      while (a.window.length && a.window[0] < a.tNow - 2) a.window.shift()
    }
    if (mesh.current) {
      els.current.forEach((e, i) => { m4.makeTranslation(-GAP / 2 + e.s * GAP, e.y, e.z); mesh.current!.setMatrixAt(i, m4) })
      mesh.current.count = els.current.length
      mesh.current.instanceMatrix.needsUpdate = true
    }
  })

  const measuredRate = acc.current.window.length / Math.min(2, Math.max(0.25, acc.current.tNow))
  const visible = p.wavelength >= 380 && p.wavelength <= 750
  const beam = visible ? wavelengthToColor(p.wavelength) : p.wavelength < 380 ? '#a78bfa' : '#f87171'
  const iv: [number, number][] = Array.from({ length: 101 }, (_, i) => { const V = -5 + i * 0.1; return [V, photo(p.wavelength, p.intensity, metal.phi, V).current] })
  const f = (HC_EV_NM / p.wavelength) * 2.417989e14 / 1e14 // ×10¹⁴ Hz
  const fLine: [number, number][] = Array.from({ length: 41 }, (_, i) => { const ff = 2 + i * 0.4; const V0 = (ff * 1e14) / 2.417989e14 - metal.phi; return [ff, V0] as [number, number] }).filter(([, v]) => v >= 0)
  const mine = records.filter((r) => r.metal === metalId)
  const fit = useMemo(() => {
    if (mine.length < 2) return null
    const n = mine.length, sx = mine.reduce((s, r) => s + r.f, 0), sy = mine.reduce((s, r) => s + r.V0, 0)
    const sxx = mine.reduce((s, r) => s + r.f * r.f, 0), sxy = mine.reduce((s, r) => s + r.f * r.V0, 0)
    const den = n * sxx - sx * sx
    if (Math.abs(den) < 1e-9) return null
    const m = (n * sxy - sx * sy) / den, c = (sy - m * sx) / n
    return { h: m * 1.602176634e-19 / 1e14, phi: -c, f0: -c / m }
  }, [mine])

  return (
    <SimLayout
      camera={{ position: [0, 1.5, 6], target: [0, 0, 0] }}
      dark
      scene={<group>
        <mesh rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[1.1, 1.1, GAP + 1.2, 40, 1, true]} /><meshPhysicalMaterial color='#e0f2fe' transparent opacity={0.12} side={THREE.DoubleSide} depthWrite={false} /></mesh>
        <mesh position={[-GAP / 2 - 0.05, 0, 0]}><boxGeometry args={[0.1, 1.5, 1.5]} /><meshStandardMaterial color={metalId === 'Cu' ? '#b45309' : metalId === 'Pt' ? '#d4d4d8' : '#a1a1aa'} metalness={0.8} roughness={0.3} /></mesh>
        <mesh position={[GAP / 2 + 0.05, 0, 0]}><boxGeometry args={[0.1, 1.5, 1.5]} /><meshStandardMaterial color='#52525b' metalness={0.6} /></mesh>
        <Label position={[-GAP / 2, -1.2, 0]} color='#e2e8f0' always>Cathode ({metal.name})</Label>
        <Label position={[GAP / 2, -1.2, 0]} color='#e2e8f0' always>Anode {p.voltage >= 0 ? '+' : '−'}{Math.abs(p.voltage).toFixed(2)} V</Label>
        <mesh position={[-3.2, 2.2, 0]}><sphereGeometry args={[0.25, 20, 16]} /><meshStandardMaterial color={beam} emissive={beam} emissiveIntensity={p.intensity / 60} /></mesh>
        {/* Beam from the lamp (−3.2, 2.2) to the cathode face (−1.55, 0): the cylinder's +y axis is rotated onto that direction. */}
        {p.intensity > 0 && <mesh position={[-2.375, 1.1, 0]} rotation={[0, 0, Math.atan2(-1.65, -2.2)]}><cylinderGeometry args={[0.6, 0.15, 2.75, 24, 1, true]} /><meshBasicMaterial color={beam} transparent opacity={0.05 + p.intensity / 400} side={THREE.DoubleSide} depthWrite={false} /></mesh>}
        <instancedMesh ref={mesh} args={[undefined, undefined, MAXE]}><sphereGeometry args={[0.035, 8, 6]} /><meshBasicMaterial color='#38bdf8' /></instancedMesh>
      </group>}
      graph={<div className='grid gap-2 md:grid-cols-2'>
        <Graph title='Current against anode voltage' xLabel='V (V)' yLabel='I (µA)' series={[{ label: 'I', color: '#2563eb', points: iv }]} markers={[{ x: p.voltage, y: ph.current }]} vlines={ph.emitted ? [{ x: -ph.stopping, label: '−V₀' }] : []} height={150} legend={false} />
        <Graph title={`Stopping potential against frequency (${metal.name})`} xLabel='f (×10¹⁴ Hz)' yLabel='V₀ (V)' series={[{ label: 'Einstein line', color: '#94a3b8', points: fLine, dashed: true }, { label: 'Your measurements', color: '#dc2626', points: mine.map((r) => [r.f, r.V0] as [number, number]).sort((a, b) => a[0] - b[0]), dots: true, width: 0 }]} height={150} />
      </div>}
      controls={<div className='space-y-3'>
        <Select label='Cathode metal' value={metalId} onChange={(v) => setMetal(v)} options={METALS.map((m) => ({ value: m.id, label: `${m.name} (φ = ${m.phi} eV)` }))} />
        <Slider spec={spec('wavelength')} value={p.wavelength} onChange={(v) => set('wavelength', v)} />
        <Slider spec={spec('intensity')} value={p.intensity} onChange={(v) => set('intensity', v)} />
        <Slider spec={spec('voltage')} value={p.voltage} onChange={(v) => set('voltage', v)} />
        <div className='grid grid-cols-2 gap-1'>
          <Btn tone='primary' disabled={!ph.emitted} onClick={() => setRecords((r) => [...r, { f, V0: ph.stopping, metal: metalId }])}>Record V₀ at this f</Btn>
          <Btn onClick={() => setRecords((r) => r.filter((x) => x.metal !== metalId))}>Clear records</Btn>
        </div>
        <Note>Lower the voltage until the counted current reaches zero; that voltage is −V₀. Record V₀ at several wavelengths to measure Planck's constant from the slope.</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Photon energy hc/λ' value={photonEv(p.wavelength)} unit='eV' />
        <Readout label='Threshold wavelength hc/φ' value={thresholdNm(metal.phi)} unit='nm' />
        <Readout label='Electrons emitted?' value={ph.emitted ? 'Yes' : 'No: photon energy is below φ'} strong />
        <Readout label='KE_max = hf − φ' value={ph.KEmax} unit='eV' />
        <Readout label='Stopping potential V₀' value={ph.stopping} unit='V' strong />
        <Readout label='Model photocurrent' value={ph.current} unit='µA' />
        <Readout label='Electrons reaching the anode (counted)' value={measuredRate} unit='/s' />
        {fit && <Readout label='Planck constant from your slope' value={fit.h.toExponential(3)} unit='J·s' strong hint='Accepted value 6.626 × 10⁻³⁴ J·s' />}
        {fit && <Readout label='Work function from your intercept' value={fit.phi} unit='eV' />}
      </div>}
      liveEquations={<p className='font-mono text-[11px]'>KE_max = {photonEv(p.wavelength).toFixed(3)} − {metal.phi} = {(photonEv(p.wavelength) - metal.phi).toFixed(3)} eV</p>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'>
        <li>Below the threshold wavelength no electrons leave the metal however bright the light is.</li>
        <li>Intensity changes the current, not the stopping potential.</li>
        <li>V₀ against f is a straight line with slope h/e for every metal; the intercept gives φ.</li>
      </ul>}
    />
  )
}
