/** Planck's constant from LED turn-on voltages: extrapolate each I–V curve's linear part, then V₀ against 1/λ gives hc/e. */
import { useMemo, useState } from 'react'
import { SimLayout } from '../../../engine/Shell'
import { Graph } from '../../../engine/Graph'
import { Btn, Note, Readout, Segmented, Select, Slider } from '../../../engine/ui'
import { useParams } from '../../../engine/core'
import { Bench, Label } from '../../../engine/three'
import { Meter3D, ObsTable, useObservations } from '../../instruments'
import { C_LIGHT, H_PLANCK, LEDS, Q_E, ledCurrent, type LedId } from '../../science/modernlab'
import { linfit } from '../../science/heatlab'

export default function PlanckLED() {
  const { p, set, spec } = useParams()
  const [led, setLed] = useState<LedId>('red')
  const [view, setView] = useState<'iv' | 'h'>('iv')
  const nm = LEDS[led].nm
  const I = ledCurrent(p.voltage, nm) * 1000 // mA
  // Readings per LED; V₀ from the straight part (I ≥ 5 mA).
  const [pts, setPts] = useState<Record<string, [number, number][]>>({})
  const mine = pts[led] ?? []
  const lin = mine.filter((q) => q[1] >= 5)
  const fit = lin.length >= 2 ? linfit(lin) : null
  const V0 = fit && fit.m > 0 ? -fit.c / fit.m : null
  const table = useObservations<{ led: string; nm: number; invL: number; V0: number }>()
  const hfit = useMemo(() => (table.rows.length >= 2 ? linfit(table.rows.map((r) => [r.invL, r.V0] as [number, number])) : null), [table.rows])
  const h = hfit ? (Q_E * hfit.m * 1e-6) / C_LIGHT : null // slope in V·µm
  const glow = Math.min(1, I / 20)
  return (
    <SimLayout
      camera={{ position: [0, 1.0, 2.2], target: [0, 0.45, 0] }}
      scene={<group>
        <Bench width={3} depth={1.4} />
        <mesh position={[-0.4, 0.08, 0]}><boxGeometry args={[0.9, 0.04, 0.6]} /><meshStandardMaterial color='#f5f5f4' /></mesh>
        <group position={[-0.4, 0.2, 0]}>
          <mesh position={[0, 0.06, 0]}><sphereGeometry args={[0.06, 20, 16, 0, Math.PI * 2, 0, Math.PI / 2]} /><meshPhysicalMaterial color={LEDS[led].colour} emissive={led === 'ir' ? '#000000' : LEDS[led].colour} emissiveIntensity={glow * 4} transparent opacity={0.85} /></mesh>
          <mesh><cylinderGeometry args={[0.06, 0.06, 0.12, 20]} /><meshPhysicalMaterial color={LEDS[led].colour} emissive={led === 'ir' ? '#000000' : LEDS[led].colour} emissiveIntensity={glow * 3} transparent opacity={0.8} /></mesh>
          {led !== 'ir' && glow > 0.05 && <pointLight color={LEDS[led].colour} intensity={glow * 2} distance={1.2} />}
        </group>
        <Label position={[-0.4, 0.45, 0]} small always>{LEDS[led].name} {nm} nm{led === 'ir' ? ' (invisible)' : ''}</Label>
        <mesh position={[0.7, 0.3, 0]}><boxGeometry args={[0.9, 0.45, 0.5]} /><meshStandardMaterial color='#334155' /></mesh>
        <Meter3D position={[0.55, 0.4, 0.26]} label='V' value={p.voltage} unit='V' digits={3} />
        <Meter3D position={[0.85, 0.4, 0.26]} label='I' value={I} unit='mA' digits={2} color='#4ade80' />
      </group>}
      graph={view === 'iv'
        ? <Graph title={`I–V of the ${LEDS[led].name.toLowerCase()} LED`} xLabel='V (V)' yLabel='I (mA)' series={[{ label: 'readings', color: '#dc2626', dots: true, width: 0, points: mine }, ...(fit && V0 !== null ? [{ label: 'linear fit', color: '#2563eb', dashed: true, points: [[V0, 0], [Math.max(...lin.map((q) => q[0])), fit.c + fit.m * Math.max(...lin.map((q) => q[0]))]] as [number, number][] }] : [])]} markers={[{ x: p.voltage, y: I }]} xDomain={[0, 4]} height={160} />
        : <Graph title='Turn-on voltage against 1/λ' xLabel='1/λ (µm⁻¹)' yLabel='V₀ (V)' series={[{ label: 'LEDs', color: '#7c3aed', dots: true, width: 0, points: table.rows.map((r) => [r.invL, r.V0] as [number, number]) }, ...(hfit ? [{ label: 'fit', color: '#2563eb', dashed: true, points: [[0.9, hfit.c + 0.9 * hfit.m], [2.6, hfit.c + 2.6 * hfit.m]] as [number, number][] }] : [])]} height={160} />}
      controls={<div className='space-y-3'>
        <Select label='LED' value={led} onChange={setLed} options={(Object.keys(LEDS) as LedId[]).map((k) => ({ value: k, label: `${LEDS[k].name} (${LEDS[k].nm} nm)` }))} />
        <Slider spec={spec('voltage')} value={p.voltage} onChange={(v) => set('voltage', v)} />
        <div className='flex flex-wrap gap-2'>
          <Btn tone='primary' onClick={() => setPts((s) => ({ ...s, [led]: [...(s[led] ?? []).filter((q) => q[0] !== p.voltage), [p.voltage, I] as [number, number]].sort((a, b) => a[0] - b[0]) }))}>Record (V, I)</Btn>
          <Btn disabled={V0 === null} onClick={() => V0 !== null && table.setRows([...table.rows.filter((r) => r.led !== LEDS[led].name), { led: LEDS[led].name, nm, invL: 1000 / nm, V0 }])}>Save V₀ for this LED</Btn>
          <Btn onClick={() => setPts((s) => ({ ...s, [led]: [] }))}>Clear readings</Btn>
        </div>
        <Segmented label='Graph' value={view} onChange={setView} options={[{ value: 'iv', label: 'I–V' }, { value: 'h', label: 'V₀ vs 1/λ' }]} />
        <ObsTable columns={[{ key: 'led', label: 'LED' }, { key: 'nm', label: 'λ (nm)', digits: 0 }, { key: 'invL', label: '1/λ (µm⁻¹)', digits: 4 }, { key: 'V0', label: 'V₀ (V)', digits: 3 }]} rows={table.rows} onClear={table.clear} file='planck-led' />
        <Note>Record at least two points above 5 mA on each LED: the fit uses only the straight part.</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Current' value={I} unit='mA' />
        <Readout label='Readings on straight part' value={lin.length} digits={0} />
        <Readout label='Turn-on voltage V₀ (extrapolated)' value={V0} unit='V' strong />
        <Readout label='Photon energy eV₀' value={V0} unit='eV' />
        <Readout label='Slope hc/e' value={hfit ? hfit.m : null} unit='V·µm' />
        <Readout label="Planck's constant h" value={h !== null ? h / 1e-34 : null} unit='×10⁻³⁴ J·s' strong hint={`Accepted ${(H_PLANCK / 1e-34).toFixed(4)}`} />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>Shorter-wavelength LEDs need a higher voltage to conduct.</li><li>V₀ against 1/λ is a straight line through the origin; its slope is hc/e ≈ 1.24 V·µm.</li></ul>}
    />
  )
}
