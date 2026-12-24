/** Anderson's bridge: the detector current comes from a full complex nodal solution; balance gives L and R of the coil. */
import { useMemo, useState } from 'react'
import { SimLayout } from '../../../engine/Shell'
import { Graph } from '../../../engine/Graph'
import { Btn, Note, Readout, Segmented, Select, Slider } from '../../../engine/ui'
import { useParams } from '../../../engine/core'
import { Bench, Label, Polyline } from '../../../engine/three'
import { Meter3D, ObsTable, useObservations } from '../../instruments'
import { andersonBalance, andersonDetector } from '../../science/emlab'

const COILS = {
  a: { name: 'Coil A', L: 0.25, R: 40 },
  b: { name: 'Coil B', L: 0.1, R: 15 },
  c: { name: 'Coil C', L: 0.42, R: 85 },
} as const
type CoilId = keyof typeof COILS
const ARM = 100 // R₂ = R₃ = R₄ (Ω)

export default function AndersonBridge() {
  const { p, set, spec } = useParams()
  const [coil, setCoil] = useState<CoilId>('a')
  const [supply, setSupply] = useState<'dc' | 'ac'>('dc')
  const c = COILS[coil]
  const C = p.C * 1e-6
  const f = supply === 'dc' ? 0.01 : p.f
  const det = andersonDetector({ L1: c.L, R1: c.R, r1: p.r1, R2: ARM, R3: ARM, R4: ARM, C, r: p.r, f, E: supply === 'dc' ? 2 : 1 })
  const dB = 20 * Math.log10(Math.max(1e-12, det.IdAbs) / 1e-6) // relative to 1 µA
  const bal = andersonBalance({ R2: ARM, R3: ARM, R4: ARM, C, r: p.r, r1: p.r1 })
  const sweep: [number, number][] = useMemo(() => {
    const out: [number, number][] = []
    for (let i = 0; i <= 120; i++) {
      const rr = supply === 'dc' ? (i / 120) * 200 : (i / 120) * 20000
      const d = andersonDetector({ L1: c.L, R1: c.R, r1: supply === 'dc' ? rr : p.r1, R2: ARM, R3: ARM, R4: ARM, C, r: supply === 'dc' ? p.r : rr, f, E: supply === 'dc' ? 2 : 1 })
      out.push([rr, d.IdAbs * 1e6])
    }
    return out
  }, [c, p.r1, p.r, C, f, supply])
  const obs = useObservations<{ f: number; C: number; r1: number; r: number; L: number; R1: number }>()
  const nullOk = det.IdAbs < 2e-6
  return (
    <SimLayout
      camera={{ position: [0, 2.2, 2.2], target: [0, 0.2, 0] }}
      scene={<group>
        <Bench width={3.4} depth={2} />
        <mesh position={[0, 0.06, 0]}><boxGeometry args={[2.4, 0.06, 1.4]} /><meshStandardMaterial color='#f5f5f4' /></mesh>
        {/* Bridge diamond: A (left), B (top), C (right), D (bottom), E (centre-right). */}
        {(() => {
          const A: [number, number, number] = [-0.9, 0.12, 0], B: [number, number, number] = [0, 0.12, -0.5], Cn: [number, number, number] = [0.9, 0.12, 0], D: [number, number, number] = [0, 0.12, 0.5], En: [number, number, number] = [0.45, 0.12, 0.1]
          const box = (pos: [number, number, number], label: string, col = '#334155') => <group position={pos}><mesh><boxGeometry args={[0.22, 0.08, 0.12]} /><meshStandardMaterial color={col} /></mesh><Label position={[0, 0.12, 0]} small always>{label}</Label></group>
          const mid = (a: number[], b: number[]) => [(a[0] + b[0]) / 2, 0.16, (a[2] + b[2]) / 2] as [number, number, number]
          return <>
            {[[A, B], [B, Cn], [Cn, D], [D, A], [Cn, En], [D, En], [B, En]].map(([a, b], i) => <Polyline key={i} points={[a, b]} color='#b45309' radius={0.008} />)}
            {box(mid(A, B), `L₁ (${c.name}) + r₁ ${p.r1} Ω`, '#7c3aed')}
            {box(mid(B, Cn), `R₃ ${ARM} Ω`)}
            {box(mid(Cn, D), `R₄ ${ARM} Ω`)}
            {box(mid(D, A), `R₂ ${ARM} Ω`)}
            {box(mid(Cn, En), `C ${p.C} µF`, '#2563eb')}
            {box(mid(D, En), `r ${p.r} Ω`)}
            <Label position={mid(B, En)} small always>detector</Label>
          </>
        })()}
        <Meter3D position={[-1.15, 0.5, -0.6]} label={supply === 'dc' ? 'DC galvanometer' : 'AC detector'} value={det.IdAbs * 1e6} unit='µA' digits={2} color={nullOk ? '#4ade80' : '#facc15'} />
      </group>}
      graph={<Graph title={supply === 'dc' ? 'Detector current against r₁ (DC balance)' : 'Detector current against r (AC balance)'} xLabel={supply === 'dc' ? 'r₁ (Ω)' : 'r (Ω)'} yLabel='|I_d| (µA)' series={[{ label: '|I_d|', color: '#7c3aed', points: sweep }]} markers={[{ x: supply === 'dc' ? p.r1 : p.r, y: det.IdAbs * 1e6 }]} height={160} legend={false} />}
      controls={<div className='space-y-3'>
        <Select label='Unknown coil' value={coil} onChange={(v) => { setCoil(v); obs.clear() }} options={(Object.keys(COILS) as CoilId[]).map((k) => ({ value: k, label: COILS[k].name }))} />
        <Segmented label='Supply' value={supply} onChange={setSupply} options={[{ value: 'dc', label: '1. DC (balance r₁)' }, { value: 'ac', label: '2. AC (balance r)' }]} />
        <Slider spec={spec('r1')} value={p.r1} onChange={(v) => set('r1', v)} />
        <Slider spec={spec('r')} value={p.r} onChange={(v) => set('r', v)} />
        <Slider spec={spec('C')} value={p.C} onChange={(v) => set('C', v)} />
        <Slider spec={spec('f')} value={p.f} onChange={(v) => set('f', v)} />
        <Btn tone='primary' disabled={supply !== 'ac'} onClick={() => obs.add({ f: p.f, C: p.C, r1: p.r1, r: p.r, L: bal.L1, R1: bal.R1 })}>Record AC balance</Btn>
        <ObsTable columns={[{ key: 'C', label: 'C (µF)', digits: 2 }, { key: 'r1', label: 'r₁ (Ω)', digits: 1 }, { key: 'r', label: 'r (Ω)', digits: 0 }, { key: 'L', label: 'L₁ (H)', digits: 4 }, { key: 'R1', label: 'R₁ (Ω)', digits: 1 }]} rows={obs.rows} onClear={obs.clear} file='anderson-bridge' />
        <Note>First find the DC null with r₁ (the capacitor carries no DC), then switch to AC and find the null with r. Balance is independent of frequency.</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Detector current' value={det.IdAbs * 1e6} unit='µA' strong />
        <Readout label='Detector level (re 1 µA)' value={dB} unit='dB' />
        <Readout label='Balance' value={nullOk ? 'Null found' : 'Not balanced'} />
        <Readout label='R₁ = R₂R₃/R₄ − r₁' value={bal.R1} unit='Ω' strong />
        <Readout label='L₁ = C(R₃/R₄)[r(R₄+R₂) + R₂R₄]' value={bal.L1} unit='H' strong />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>The null exists only when both the resistive and reactive conditions hold, which is why the bridge is balanced in two steps.</li><li>The balance does not depend on the frequency, so a non-sinusoidal supply still gives a clean null.</li></ul>}
    />
  )
}
