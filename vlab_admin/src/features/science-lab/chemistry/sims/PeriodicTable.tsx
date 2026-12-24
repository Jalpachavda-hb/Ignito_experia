/** Interactive periodic table: search, filters, trend heat maps, element cards, comparison and 3D atom. */
import { useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { Line } from '@react-three/drei'
import * as THREE from 'three'
import { X } from 'lucide-react'
import { SimLayout } from '../../engine/Shell'
import { fmt, useOnReset } from '../../engine/core'
import { Note, Readout, Select } from '../../engine/ui'
import { Label } from '../../engine/three'
import { ELEMENTS, CATEGORIES, BY_Z, atomicRadius, type Element } from '../science/elements'
import { configuration, shells, shortConfig, valenceElectrons } from '../science/atom'

type Trend = 'category' | 'electronegativity' | 'radius' | 'density' | 'melting' | 'boiling' | 'mass' | 'valence'
const TRENDS: { value: Trend; label: string; unit: string; get: (e: Element) => number | null }[] = [
  { value: 'category', label: 'Element category', unit: '', get: () => null },
  { value: 'electronegativity', label: 'Electronegativity (Pauling)', unit: '', get: (e) => e.electronegativity },
  { value: 'radius', label: 'Atomic radius (pm)', unit: 'pm', get: (e) => atomicRadius(e.atomicNumber) },
  { value: 'density', label: 'Density (g/cm³)', unit: 'g/cm³', get: (e) => e.densityGcm3 },
  { value: 'melting', label: 'Melting point (°C)', unit: '°C', get: (e) => e.meltingPointC },
  { value: 'boiling', label: 'Boiling point (°C)', unit: '°C', get: (e) => e.boilingPointC },
  { value: 'mass', label: 'Atomic mass (u)', unit: 'u', get: (e) => e.atomicMass },
  { value: 'valence', label: 'Valence electrons', unit: '', get: (e) => valenceElectrons(configuration(e.atomicNumber, e.atomicNumber)) },
]

const TOXIC = new Set(['Be', 'As', 'Cd', 'Hg', 'Pb', 'Tl', 'Se', 'Sb', 'Ba', 'Cr', 'Ni', 'Os'])
const REACTIVE = new Set(['Li', 'Na', 'K', 'Rb', 'Cs', 'Fr', 'Ca', 'Sr', 'Ba', 'P', 'Mg'])
/** Short educational hazard summary (rule-based; follow the SDS for real substances). */
export function hazard(e: Element): string {
  const h: string[] = []
  if (e.atomicNumber === 43 || e.atomicNumber === 61 || e.atomicNumber >= 84) h.push('Radioactive (no stable isotopes)')
  if (['F', 'Cl', 'Br', 'I'].includes(e.symbol)) h.push('Toxic, corrosive halogen; strong oxidiser')
  if (TOXIC.has(e.symbol)) h.push('Toxic element and compounds')
  if (REACTIVE.has(e.symbol)) h.push(e.group === 1 ? 'Reacts violently with water, releasing H₂' : 'Reactive / flammable when finely divided or heated')
  if (e.symbol === 'H') h.push('Extremely flammable gas')
  if (e.symbol === 'O') h.push('Oxidiser: supports combustion')
  if (e.category === 'noble-gas') h.push('Asphyxiant in enclosed spaces')
  return h.length ? h.join('; ') : 'Low hazard in elemental form under normal conditions'
}

function position(e: Element): [number, number] {
  if (e.group != null) return [e.group, e.period]
  return [3 + (e.atomicNumber >= 89 ? e.atomicNumber - 89 : e.atomicNumber - 57), e.period + 3]
}

function heat(v: number, min: number, max: number) {
  const t = Math.max(0, Math.min(1, (v - min) / (max - min || 1)))
  return new THREE.Color().setHSL(0.6 - 0.6 * t, 0.7, 0.85 - 0.25 * t).getStyle()
}

function Atom3D({ e }: { e: Element }) {
  const per = shells(configuration(e.atomicNumber, e.atomicNumber))
  const grp = useMemo(() => ({ t: 0 }), [])
  const refs = useRef<THREE.Mesh[]>([]).current
  useFrame((_, d) => {
    grp.t += d
    let k = 0
    per.forEach((count, s) => { for (let j = 0; j < count; j++) { const m = refs[k++]; if (!m) continue; const r = 1 + (s + 1) * 0.7, a = (2 * Math.PI * j) / count + grp.t * (0.8 / Math.sqrt(s + 1)); m.position.set(Math.cos(a) * r, 0, Math.sin(a) * r) } })
  })
  return <group>
    <mesh><sphereGeometry args={[0.35 + Math.cbrt(e.atomicNumber) * 0.08, 24, 16]} /><meshStandardMaterial color='#e11d48' /></mesh>
    <Label position={[0, 0.9, 0]}>{e.symbol} · Z = {e.atomicNumber}</Label>
    {per.map((_, s) => { const r = 1 + (s + 1) * 0.7; return <Line key={s} points={Array.from({ length: 65 }, (_, i) => [Math.cos((i / 64) * Math.PI * 2) * r, 0, Math.sin((i / 64) * Math.PI * 2) * r] as [number, number, number])} color='#94a3b8' lineWidth={1} /> })}
    {per.flatMap((count, s) => Array.from({ length: count }, (_, j) => <mesh key={`${s}-${j}`} ref={(m) => { if (m) refs[per.slice(0, s).reduce((a, b) => a + b, 0) + j] = m }}><sphereGeometry args={[0.08, 12, 8]} /><meshStandardMaterial color='#2563eb' /></mesh>))}
  </group>
}

export default function PeriodicTable() {
  const [sel, setSel] = useState(26)
  const [trend, setTrend] = useState<Trend>('category')
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('all')
  const [compare, setCompare] = useState<number[]>([])
  const [view, setView] = useState<'table' | 'atom'>('table')
  useOnReset(() => { setSel(26); setTrend('category'); setQ(''); setCat('all'); setCompare([]) })
  const t = TRENDS.find((x) => x.value === trend)!
  const values = ELEMENTS.map(t.get).filter((v): v is number => v != null)
  const [min, max] = [Math.min(...values), Math.max(...values)]
  const match = (e: Element) => (cat === 'all' || e.category === cat) && (!q.trim() || `${e.name} ${e.symbol} ${e.atomicNumber}`.toLowerCase().includes(q.trim().toLowerCase()))
  const e = BY_Z(sel)
  const cfg = configuration(sel, sel)

  const table = (
    <div className='h-full overflow-auto bg-white p-3'>
      <div className='mb-2 flex flex-wrap items-center gap-2'>
        <input value={q} onChange={(ev) => setQ(ev.target.value)} placeholder='Search name, symbol or Z' className='w-52 rounded-md border border-slate-200 px-2 py-1 text-sm focus:border-teal-500 focus:outline-none' />
        <div className='flex flex-wrap gap-1'>
          {Object.entries(CATEGORIES).map(([k, c]) => <button key={k} type='button' onClick={() => setCat(cat === k ? 'all' : k)} className={`rounded-full border px-2 py-0.5 text-[10px] ${cat === k ? 'border-slate-800' : 'border-transparent'}`} style={{ background: c.color }}>{c.label}</button>)}
        </div>
      </div>
      <div className='grid min-w-[760px] gap-[3px]' style={{ gridTemplateColumns: 'repeat(18, minmax(0, 1fr))', gridTemplateRows: 'repeat(10, auto)' }}>
        {ELEMENTS.map((el) => {
          const [c, r] = position(el)
          const v = t.get(el)
          const bg = trend === 'category' ? CATEGORIES[el.category]?.color : v == null ? '#f1f5f9' : heat(v, min, max)
          const on = match(el)
          return (
            <button key={el.atomicNumber} type='button' onClick={() => setSel(el.atomicNumber)} title={`${el.name}${v != null && trend !== 'category' ? ` — ${fmt(v)} ${t.unit}` : ''}`}
              className={`relative aspect-square rounded-[3px] p-0.5 text-left leading-none transition ${sel === el.atomicNumber ? 'ring-2 ring-teal-600 ring-offset-1' : ''} ${on ? '' : 'opacity-20'}`}
              style={{ gridColumn: c, gridRow: r, background: bg, marginTop: r > 7 ? 8 : 0 }}>
              <span className='block text-[8px] text-slate-600'>{el.atomicNumber}</span>
              <span className='block text-center text-[13px] font-bold text-slate-900'>{el.symbol}</span>
              <span className='block truncate text-center text-[7px] text-slate-700'>{trend === 'category' ? el.name : v != null ? fmt(v, 3) : '—'}</span>
            </button>
          )
        })}
        <div className='flex items-center justify-center rounded-[3px] bg-slate-100 text-[9px] text-slate-500' style={{ gridColumn: 3, gridRow: 6 }}>57–70</div>
        <div className='flex items-center justify-center rounded-[3px] bg-slate-100 text-[9px] text-slate-500' style={{ gridColumn: 3, gridRow: 7 }}>89–102</div>
      </div>
      {trend !== 'category' && <div className='mt-3 flex items-center gap-2 text-[10px] text-slate-600'><span>{fmt(min)}</span><span className='h-2 w-48 rounded' style={{ background: `linear-gradient(90deg, ${heat(min, min, max)}, ${heat((min + max) / 2, min, max)}, ${heat(max, min, max)})` }} /><span>{fmt(max)} {t.unit}</span><span className='ml-2'>Grey: not measured / not established</span></div>}
      {compare.length > 0 && (
        <table className='mt-4 w-full text-xs'>
          <thead><tr className='text-left text-slate-500'><th className='py-1'>Property</th>{compare.map((z) => <th key={z}>{BY_Z(z).symbol} <button type='button' aria-label='Remove from comparison' onClick={() => setCompare(compare.filter((x) => x !== z))}><X className='inline h-3 w-3' /></button></th>)}</tr></thead>
          <tbody>{TRENDS.filter((x) => x.value !== 'category').map((tr) => <tr key={tr.value} className='border-t border-slate-100'><td className='py-1 text-slate-600'>{tr.label}</td>{compare.map((z) => <td key={z} className='font-mono'>{fmt(tr.get(BY_Z(z)))}</td>)}</tr>)}
            <tr className='border-t border-slate-100'><td className='py-1 text-slate-600'>Configuration</td>{compare.map((z) => <td key={z} className='font-mono'>{BY_Z(z).electronConfiguration}</td>)}</tr></tbody>
        </table>
      )}
    </div>
  )

  return (
    <SimLayout
      animated={false}
      modes={[{ value: 'table', label: 'Periodic table' }, { value: 'atom', label: '3D atom' }]}
      mode={view}
      onMode={(v) => setView(v as 'table' | 'atom')}
      centerHtml={view === 'table' ? table : undefined}
      camera={{ position: [0, 5, 7] }}
      scene={<Atom3D key={sel} e={e} />}
      controls={<div className='space-y-3'>
        <Select label='Colour the table by' value={trend} onChange={setTrend} options={TRENDS.map((x) => ({ value: x.value, label: x.label }))} />
        <Select label='Selected element' value={String(sel)} onChange={(v) => setSel(Number(v))} options={ELEMENTS.map((x) => ({ value: String(x.atomicNumber), label: `${x.atomicNumber} ${x.symbol} — ${x.name}` }))} />
        <button type='button' disabled={compare.includes(sel) || compare.length >= 5} onClick={() => setCompare([...compare, sel])} className='w-full rounded-md bg-teal-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-700 disabled:opacity-40'>Add {e.symbol} to comparison</button>
        <Note>Trend tips: electronegativity rises across a period and falls down a group; atomic radius does the opposite.</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <div className='rounded-lg border border-slate-200 p-3' style={{ background: `${CATEGORIES[e.category]?.color}55` }}>
          <div className='flex items-baseline gap-2'><span className='text-3xl font-bold'>{e.symbol}</span><span className='font-semibold'>{e.name}</span></div>
          <div className='text-[11px] text-slate-600'>{e.categoryLabel} · Group {e.group ?? 'f-block'} · Period {e.period}</div>
        </div>
        <Readout label='Atomic number' value={e.atomicNumber} digits={1} />
        <Readout label='Atomic mass' value={`${e.atomicMass}${e.massIsMostStable ? ' (most stable isotope)' : ''}`} unit='u' />
        <Readout label='Configuration' value={shortConfig(cfg)} />
        <Readout label='Valence electrons' value={valenceElectrons(cfg)} digits={1} />
        <Readout label='Oxidation states' value={e.oxidationStates.join(', ') || '—'} />
        <Readout label='Electronegativity' value={e.electronegativity} />
        <Readout label='Atomic radius' value={atomicRadius(e.atomicNumber)} unit='pm' />
        <Readout label='Density' value={e.densityGcm3} unit='g/cm³' />
        <Readout label='Melting point' value={e.meltingPointC} unit='°C' digits={4} />
        <Readout label='Boiling point' value={e.boilingPointC} unit='°C' digits={4} />
        <Readout label='State at 25 °C' value={e.state} />
      </div>}
      observations={<div className='space-y-2 text-[11px] text-slate-700'>
        <p><b>Common uses:</b> {e.applications.join('; ') || '—'}</p>
        <p><b>Example compounds:</b> {e.compounds.join(', ') || '—'}</p>
        <p className='text-amber-800'><b>Hazards:</b> {hazard(e)}</p>
      </div>}
    />
  )
}
