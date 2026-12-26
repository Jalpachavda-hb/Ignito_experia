/** Grating spectrometer: discharge lamps seen through a transmission grating; λ from left and right diffraction angles. */
import { useState } from 'react'
import { SimLayout } from '../../../engine/Shell'
import { Graph } from '../../../engine/Graph'
import { Btn, Note, Readout, Select, Slider } from '../../../engine/ui'
import { useParams } from '../../../engine/core'
import { Bench, Label, wavelengthToColor } from '../../../engine/three'
import { ObsTable, useObservations } from '../../instruments'
import { LAMPS, gratingAngle } from '../../science/modernlab'

const FIELD = 1.5 // half-width of the eyepiece field in degrees
const LAMP_KEYS = Object.keys(LAMPS)

function lineAngles(lamp: string, lines: number) {
  const out: { nm: number; I: number; m: number; th: number }[] = []
  for (const [nm, I] of LAMPS[lamp].lines) for (const m of [-3, -2, -1, 1, 2, 3]) { const th = gratingAngle(nm, lines, m); if (th !== null) out.push({ nm, I: I / (m * m), m, th }) }
  return out
}
function Eyepiece({ visible, tel }: { visible: { nm: number; I: number; th: number }[]; tel: number }) {
  const W = 220, H = 90
  return (
    <svg width={W} height={H} className='rounded shadow-lg'>
      <rect width={W} height={H} fill='#030712' />
      {Math.abs(tel) < FIELD && <rect x={W / 2 + (-tel / FIELD) * (W / 2) - 1.5} y={0} width={3} height={H} fill='#f8fafc' />}
      {visible.map((l, i) => <rect key={i} x={W / 2 + ((l.th - tel) / FIELD) * (W / 2) - 1} y={0} width={2} height={H} fill={wavelengthToColor(l.nm)} opacity={Math.min(1, 0.25 + l.I / 60)} />)}
      <line x1={W / 2} y1={0} x2={W / 2} y2={H} stroke='#e5e7eb' strokeWidth={0.6} />
      <line x1={0} y1={H / 2} x2={W} y2={H / 2} stroke='#e5e7eb' strokeWidth={0.6} />
    </svg>
  )
}
const dms = (deg: number) => { const s = deg < 0 ? '−' : ''; const a = Math.abs(deg); const d = Math.floor(a); return `${s}${d}° ${((a - d) * 60).toFixed(1)}′` }

export default function EmissionSpectra() {
  const { p, set, spec } = useParams()
  const [choice, setChoice] = useState<string>('Hg')
  const [unknown] = useState(() => LAMP_KEYS[Math.floor(Math.random() * LAMP_KEYS.length)])
  const lamp = choice === 'unknown' ? unknown : choice
  const [order, setOrder] = useState(1)
  const all = lineAngles(lamp, p.lines)
  const visible = all.filter((l) => Math.abs(l.th - p.telescope) < FIELD)
  const centred = visible.reduce<typeof visible[number] | null>((b, l) => (Math.abs(l.th - p.telescope) < 0.02 && (!b || l.I > b.I) ? l : b), null)
  const [right, setRight] = useState<number | null>(null)
  const obs = useObservations<{ m: number; thR: number; thL: number; nm: number; match: string }>()
  const d = 1e-3 / p.lines // m
  const identify = (nm: number) => { let best = { k: '', nm: 0, err: 1e9 }; for (const k of LAMP_KEYS) for (const [ln] of LAMPS[k].lines) if (Math.abs(ln - nm) < best.err) best = { k, nm: ln, err: Math.abs(ln - nm) }; return best.err < 2 ? `${LAMPS[best.k].name} ${best.nm.toFixed(2)}` : '—' }
  const score = LAMP_KEYS.map((k) => ({ k, hits: obs.rows.filter((r) => LAMPS[k].lines.some(([ln]) => Math.abs(ln - r.nm) < 1)).length })).sort((a, b) => b.hits - a.hits)
  const telRad = (p.telescope * Math.PI) / 180
  const spectrum: [number, number][] = []
  for (let th = -60; th <= 60; th += 0.05) { let I = 0; for (const l of all) I += l.I * Math.exp(-(((th - l.th) / 0.06) ** 2)); spectrum.push([th, I]) }
  return (
    <SimLayout
      camera={{ position: [0, 1.4, 1.8], target: [0, 0.3, 0] }}
      overlay={<div className='space-y-1'><Eyepiece visible={visible} tel={p.telescope} /><div className='rounded bg-white/80 px-2 py-0.5 text-[10px] text-slate-700'>Telescope {dms(p.telescope)}{centred ? ' · line on cross-wire' : ''}</div></div>}
      scene={<group>
        <Bench width={2.6} depth={2} />
        <mesh position={[0, 0.2, 0]}><cylinderGeometry args={[0.28, 0.3, 0.06, 40]} /><meshStandardMaterial color='#475569' metalness={0.6} /></mesh>
        <mesh position={[0, 0.3, 0]}><boxGeometry args={[0.14, 0.12, 0.01]} /><meshPhysicalMaterial color='#a5b4fc' transparent opacity={0.6} /></mesh>
        <group position={[0, 0.32, 0]}><mesh position={[0, 0, 0.55]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.04, 0.04, 0.6, 16]} /><meshStandardMaterial color='#1f2937' /></mesh></group>
        <mesh position={[0, 0.35, 1.0]}><cylinderGeometry args={[0.06, 0.06, 0.25, 16]} /><meshStandardMaterial color={choice === 'unknown' ? '#e5e7eb' : wavelengthToColor(LAMPS[lamp].lines[0][0])} emissive={wavelengthToColor(LAMPS[lamp].lines.reduce((a, b) => (b[1] > a[1] ? b : a))[0])} emissiveIntensity={1.5} /></mesh>
        <Label position={[0, 0.6, 1.0]} small always>{choice === 'unknown' ? 'unknown lamp' : `${LAMPS[lamp].name} lamp`}</Label>
        <group position={[0, 0.32, 0]} rotation={[0, telRad, 0]}><mesh position={[0, 0, -0.55]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.045, 0.045, 0.7, 16]} /><meshStandardMaterial color='#0f172a' /></mesh></group>
        <Label position={[0, 0.1, 0.35]} small always>grating {p.lines} lines/mm</Label>
      </group>}
      graph={<Graph title='Lines across the circle (visible to the eye)' xLabel='θ (°)' yLabel='relative intensity' series={[{ label: 'spectrum', color: '#7c3aed', points: spectrum }]} vlines={[{ x: p.telescope, label: 'telescope' }]} xDomain={[-60, 60]} height={140} legend={false} />}
      controls={<div className='space-y-3'>
        <Select label='Lamp' value={choice} onChange={(v) => { setChoice(v); obs.clear(); setRight(null) }} options={[...LAMP_KEYS.map((k) => ({ value: k, label: LAMPS[k].name })), { value: 'unknown', label: 'Unknown lamp (identify it)' }]} />
        <Slider spec={spec('lines')} value={p.lines} onChange={(v) => { set('lines', v); obs.clear(); setRight(null) }} />
        <Slider spec={spec('telescope')} value={p.telescope} onChange={(v) => set('telescope', v)} />
        <Select label='Order m of the line you are measuring' value={String(order)} onChange={(v) => setOrder(+v)} options={[{ value: '1', label: 'First order' }, { value: '2', label: 'Second order' }, { value: '3', label: 'Third order' }]} />
        <div className='flex flex-wrap gap-2'>
          <Btn tone='primary' onClick={() => setRight(p.telescope)}>Record right angle</Btn>
          <Btn disabled={right === null} onClick={() => { if (right === null) return; const nm = (d * (Math.sin((Math.abs(right) * Math.PI) / 180) + Math.sin((Math.abs(p.telescope) * Math.PI) / 180))) / (2 * order) * 1e9; obs.add({ m: order, thR: right, thL: p.telescope, nm, match: identify(nm) }); setRight(null) }}>Record left angle and compute λ</Btn>
        </div>
        {right !== null && <Note>Right reading {dms(right)} stored. Now find the same line on the other side.</Note>}
        <ObsTable columns={[{ key: 'm', label: 'm', digits: 0 }, { key: 'thR', label: 'θ_R (°)', digits: 2 }, { key: 'thL', label: 'θ_L (°)', digits: 2 }, { key: 'nm', label: 'λ (nm)', digits: 1 }, { key: 'match', label: 'nearest line' }]} rows={obs.rows} onClear={obs.clear} file='emission-spectra' />
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Grating spacing d' value={d * 1e6} unit='µm' />
        <Readout label='Lines in the field' value={visible.length} digits={0} />
        <Readout label='Telescope reading' value={dms(p.telescope)} />
        <Readout label='Lamp identified as' value={obs.rows.length >= 2 && score[0].hits >= 2 ? LAMPS[score[0].k].name : null} strong hint={choice === 'unknown' && obs.rows.length >= 2 ? (score[0].k === unknown ? 'Correct' : 'Check your readings') : undefined} />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>Each element has its own pattern of lines: its fingerprint.</li><li>Higher orders spread the lines farther apart; the sodium doublet separates clearly in second order.</li></ul>}
    />
  )
}
