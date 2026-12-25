/** Two-transistor astable multivibrator with collector and base waveforms on a dual-trace oscilloscope. */
import { useMemo, useRef, useState } from 'react'
import { SimLayout } from '../../../engine/Shell'
import { Graph } from '../../../engine/Graph'
import { Readout, Segmented, Slider } from '../../../engine/ui'
import { useParams, useSimFrame, useTicker } from '../../../engine/core'
import { Bench, Label } from '../../../engine/three'
import { Scope3D } from '../../instruments'
import { astableHalf, astableWave } from '../../science/waveslab'

const RC_COLLECTOR = 1000 // Ω

export default function Astable() {
  const { p, set, spec } = useParams()
  useTicker(15)
  const [ch2, setCh2] = useState<'vb1' | 'vc2'>('vc2')
  const o = { R1: p.R1 * 1e3, C1: p.C1 * 1e-6, R2: p.R2 * 1e3, C2: p.C2 * 1e-6, Rc: RC_COLLECTOR, Vcc: p.Vcc }
  const tOff = astableHalf(o.R2, o.C2, o.Vcc), tOn = astableHalf(o.R1, o.C1, o.Vcc)
  const T = tOff + tOn
  // Scope time base: about 2.5 periods across the screen, in a 1–2–5 sequence.
  const tDiv = useMemo(() => { const raw = (2.5 * T) / 10; const e = 10 ** Math.floor(Math.log10(raw)); const m = raw / e; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * e }, [T])
  const clk = useRef(0)
  useSimFrame((dt) => { clk.current += dt })
  const waves = useMemo(() => {
    const vc1: [number, number][] = [], other: [number, number][] = []
    for (let i = 0; i <= 600; i++) {
      const t = (i / 600) * 10 * tDiv
      const w = astableWave(t, o)
      vc1.push([t, w.vc1])
      if (ch2 === 'vb1') other.push([t, w.vb1])
      else {
        // Q2 is off while Q1 is on (the second part of each period); its collector then rises through R_C charging C₂.
        const sIn = ((t % T) + T) % T
        other.push([t, sIn < tOff ? 0.2 : o.Vcc - (o.Vcc - 0.2) * Math.exp(-(sIn - tOff) / (o.Rc * o.C2))])
      }
    }
    return { vc1, other }
  }, [tDiv, ch2, p.R1, p.R2, p.C1, p.C2, p.Vcc]) // eslint-disable-line react-hooks/exhaustive-deps
  // The two LEDs on the collectors blink at the real rate (slow RC values give visible blinking).
  const phase = (clk.current % T) < tOff // true while Q1 is off (its collector LED dark, Q2's lit)
  return (
    <SimLayout
      camera={{ position: [0, 1.6, 3.0], target: [0.3, 0.7, 0] }}
      scene={<group>
        <Bench width={4} depth={1.6} />
        <mesh position={[-0.9, 0.06, 0.2]}><boxGeometry args={[1.4, 0.05, 0.9]} /><meshStandardMaterial color='#f5f5f4' /></mesh>
        {[-1.25, -0.55].map((x, i) => <group key={x} position={[x, 0.12, 0.2]}>
          <mesh><cylinderGeometry args={[0.06, 0.06, 0.1, 16, 1, false, 0, Math.PI]} /><meshStandardMaterial color='#111827' /></mesh>
          <Label position={[0, 0.15, 0]} small always>Q{i + 1}</Label>
          <mesh position={[0, 0.05, -0.3]}><sphereGeometry args={[0.04, 12, 10]} /><meshStandardMaterial color='#ef4444' emissive='#ef4444' emissiveIntensity={(i === 0 ? !phase : phase) ? 1.5 : 0} /></mesh>
        </group>)}
        <Label position={[-0.9, 0.2, 0.6]} small always>R₁ {p.R1} kΩ · C₁ {p.C1} µF · R₂ {p.R2} kΩ · C₂ {p.C2} µF</Label>
        <Scope3D position={[0.9, 0.95, -0.1]} traces={[{ points: waves.vc1, color: '#facc15' }, { points: waves.other, color: '#22d3ee' }]} tDiv={tDiv} vDiv={[p.Vcc / 2, ch2 === 'vb1' ? p.Vcc / 2 : p.Vcc / 2]} label='CH1 V_C1, CH2' />
      </group>}
      graph={<Graph title='Waveforms (one screen)' xLabel='t (s)' yLabel='V (V)' series={[{ label: 'V_C1 (collector Q1)', color: '#ca8a04', points: waves.vc1 }, { label: ch2 === 'vb1' ? 'V_B1 (base Q1)' : 'V_C2 (collector Q2)', color: '#0891b2', points: waves.other }]} height={160} />}
      controls={<div className='space-y-3'>
        <Slider spec={spec('R1')} value={p.R1} onChange={(v) => set('R1', v)} />
        <Slider spec={spec('C1')} value={p.C1} onChange={(v) => set('C1', v)} />
        <Slider spec={spec('R2')} value={p.R2} onChange={(v) => set('R2', v)} />
        <Slider spec={spec('C2')} value={p.C2} onChange={(v) => set('C2', v)} />
        <Slider spec={spec('Vcc')} value={p.Vcc} onChange={(v) => set('Vcc', v)} />
        <Segmented label='Channel 2 probe' value={ch2} onChange={setCh2} options={[{ value: 'vc2', label: 'Collector Q2' }, { value: 'vb1', label: 'Base Q1' }]} />
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Q1 off time (R₂C₂)' value={tOff * 1000} unit='ms' />
        <Readout label='Q1 on time (R₁C₁)' value={tOn * 1000} unit='ms' />
        <Readout label='Period T' value={T * 1000} unit='ms' strong />
        <Readout label='Frequency' value={1 / T} unit='Hz' strong />
        <Readout label='Duty cycle (V_C1 high)' value={(tOff / T) * 100} unit='%' />
        <Readout label='0.693(R₁C₁ + R₂C₂)' value={0.693 * (o.R1 * o.C1 + o.R2 * o.C2) * 1000} unit='ms' hint='textbook approximation' />
        <Readout label='Scope time base' value={tDiv * 1000} unit='ms/div' />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>The collectors switch in antiphase, giving square waves; the rising edge is rounded by R_C·C.</li><li>The base of the off transistor swings to about −V_cc and recharges exponentially toward +V_cc: that recovery sets the timing.</li><li>With large C (tens of µF) the LEDs blink visibly.</li></ul>}
    />
  )
}
