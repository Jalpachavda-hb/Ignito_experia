import { lazy, Suspense, useState } from 'react'
import { Plus, Search, X } from 'lucide-react'
import { ELEMENTS, ELEMENT_BY_SYMBOL, ELEMENT_CATEGORIES, atomicStructure, filterElements, gridPosition, trend } from '@chemistry/engine/PeriodicTableEngine.js'
import { chemicalsWithElement } from '@chemistry/engine/ChemicalInventoryEngine.js'
import { useLab } from '../store'
import { Facts, Graph, Loading, configuration, field, fieldAuto, num } from '../ui'

const AtomModel = lazy(() => import('../scene/Models').then((m) => ({ default: m.AtomModel })))
const EMPTY = { query: '', category: '', group: '', period: '', minZ: '', maxZ: '' }
const range = (n) => Array.from({ length: n }, (_, i) => i + 1)
const temperature = (c) => (c == null ? 'not known' : `${num(c, 5)} °C`)

/** Arrow keys move through the table as it is laid out. */
function moveFocus(e, element) {
  const step = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.key]
  if (!step) return
  e.preventDefault()
  let { row, column } = gridPosition(element)
  for (let i = 0; i < 18; i++) {
    row += step[0]; column += step[1]
    if (row < 1 || row > 10 || column < 1 || column > 18) return
    const b = document.getElementById(`chem-cell-${row}-${column}`)
    if (b) { b.focus(); return }
  }
}

export function ElementDetails({ element: e, onAdd, onClose }) {
  const ds = useLab((s) => s.ds)
  const s = atomicStructure(e.symbol)
  const stock = ds ? chemicalsWithElement(ds.chemicals, e.symbol) : []
  return (
    <aside className='space-y-4 rounded-lg border bg-white p-4' aria-label={`${e.name} details`}>
      <div className='flex items-start gap-3'>
        <div className='chem-element w-16 shrink-0' style={{ '--cat': ELEMENT_CATEGORIES[e.category].color }}><div className='text-xs'>{e.atomicNumber}</div><div className='text-2xl font-bold'>{e.symbol}</div></div>
        <div className='min-w-0 flex-1'><h2 className='text-xl font-bold'>{e.name}</h2><p className='text-sm text-muted-foreground'>{e.categoryLabel}</p></div>
        {onClose && <button type='button' onClick={onClose} aria-label='Close details' className='rounded p-1 hover:bg-accent'><X className='h-5 w-5' /></button>}
      </div>
      <div className='h-64 overflow-hidden rounded-md border'><Suspense fallback={<Loading>Loading the model…</Loading>}><AtomModel symbol={e.symbol} /></Suspense></div>
      <p className='text-xs text-muted-foreground'>Shell (Bohr) model: red protons, grey neutrons, blue electrons. It shows how many electrons each shell holds, not where they are. Real electrons occupy orbitals.</p>
      <Facts rows={[
        ['Atomic number', e.atomicNumber], ['Atomic mass', e.massIsMostStable ? `[${e.atomicMass}] most stable isotope` : `${e.atomicMass} u`], ['Group / period', `${e.group ?? 'f-block'} / ${e.period}`],
        ['Protons, neutrons, electrons', `${s.protons}, ${s.neutrons}, ${s.electrons}`], ['Mass number shown', s.massNumber], ['Electrons per shell', s.shells.join(', ')], ['Valence electrons', s.valence],
        ['Configuration', configuration(e.electronConfiguration)], ['State at 25 °C', e.state], ['Melting point', temperature(e.meltingPointC)], ['Boiling point', temperature(e.boilingPointC)],
        ['Density', e.densityGcm3 == null ? 'not known' : `${e.densityGcm3} g/cm³`], ['Electronegativity', e.electronegativity ?? 'not assigned'], ['Oxidation states', e.oxidationStates.join(', ') || 'none common'],
      ]} />
      {e.compounds.length > 0 && <Block title='Common compounds'>{e.compounds.join(', ')}</Block>}
      {e.reactions.length > 0 && <Block title='Common reactions'><ul className='space-y-0.5'>{e.reactions.map((r) => <li key={r}>{r.replace(/<=>/g, '⇌').replace(/->/g, '→')}</li>)}</ul></Block>}
      {e.applications.length > 0 && <Block title='Applications'>{e.applications.join('; ')}</Block>}
      {onAdd && (
        <Block title='In the inventory'>
          {!stock.length ? 'The inventory has no substance containing this element.' : (
            <ul className='space-y-1'>{stock.map((c) => (
              <li key={c.id} className='flex items-center justify-between gap-2'><span>{c.name} <span className='text-muted-foreground'>{c.formula}</span></span>
                <button type='button' onClick={() => onAdd(c)} className='flex shrink-0 items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium hover:bg-accent'><Plus className='h-3.5 w-3.5' />Add to shelf</button></li>
            ))}</ul>
          )}
        </Block>
      )}
    </aside>
  )
}
const Block = ({ title, children }) => <div className='text-sm'><h3 className='mb-1 font-semibold'>{title}</h3>{children}</div>

/** onOpen is called when an element is opened; experiments use it to record the study. */
export function PeriodicTable({ initial, onOpen, onAdd, trendOf, compact = false }) {
  const [f, setF] = useState(EMPTY)
  const [symbol, setSymbol] = useState(initial && ELEMENT_BY_SYMBOL[initial] ? initial : null)
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }))
  const filtered = Object.values(f).some(Boolean)
  const shown = new Set(filterElements(f).map((e) => e.symbol))
  const selected = symbol && ELEMENT_BY_SYMBOL[symbol]
  const open = (e) => { setSymbol(e.symbol); onOpen?.(e) }
  return (
    <div className='space-y-4'>
      <div className='flex flex-wrap items-end gap-2 text-sm'>
        <label className='relative min-w-52 flex-1'><span className='sr-only'>Search by name, symbol or atomic number</span><Search className='absolute top-2.5 left-2.5 h-4 w-4 text-muted-foreground' /><input className={`${field} pl-8`} placeholder='Search name, symbol or number' value={f.query} onChange={set('query')} onKeyDown={(e) => { if (e.key === 'Enter' && f.query) { const hit = filterElements(f)[0]; if (hit) open(hit) } }} /></label>
        <select aria-label='Category' className={fieldAuto} value={f.category} onChange={set('category')}><option value=''>All categories</option>{Object.entries(ELEMENT_CATEGORIES).map(([k, c]) => <option key={k} value={k}>{c.label}</option>)}</select>
        <select aria-label='Group' className={fieldAuto} value={f.group} onChange={set('group')}><option value=''>All groups</option>{range(18).map((n) => <option key={n} value={n}>Group {n}</option>)}</select>
        <select aria-label='Period' className={fieldAuto} value={f.period} onChange={set('period')}><option value=''>All periods</option>{range(7).map((n) => <option key={n} value={n}>Period {n}</option>)}</select>
        <span className='flex items-center gap-1'><input aria-label='Lowest atomic number' type='number' min='1' max='118' placeholder='Z from' className={`${field} w-20`} value={f.minZ} onChange={set('minZ')} /><input aria-label='Highest atomic number' type='number' min='1' max='118' placeholder='Z to' className={`${field} w-20`} value={f.maxZ} onChange={set('maxZ')} /></span>
        {filtered && <button type='button' onClick={() => setF(EMPTY)} className='h-9 rounded-md border px-3 hover:bg-accent'>Clear</button>}
      </div>
      <p role='status' className='sr-only'>{shown.size} elements match</p>
      {filtered && !shown.size && <p className='text-sm text-muted-foreground'>No element matches these filters.</p>}
      <div className={selected && !compact ? 'grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]' : 'space-y-4'}>
        <div className='min-w-0 space-y-3'>
          <div className='overflow-x-auto pb-2'>
            <div className='chem-table' role='group' aria-label='Periodic table of 118 elements'>
              {ELEMENTS.map((e) => {
                const { row, column } = gridPosition(e)
                return (
                  <button key={e.symbol} id={`chem-cell-${row}-${column}`} type='button' className='chem-element' style={{ gridRow: row, gridColumn: column, '--cat': ELEMENT_CATEGORIES[e.category].color }} data-dim={!shown.has(e.symbol)} aria-pressed={symbol === e.symbol}
                    aria-label={`${e.name}, ${e.symbol}, atomic number ${e.atomicNumber}`} onClick={() => open(e)} onKeyDown={(k) => moveFocus(k, e)}>
                    <div className='text-[10px] leading-none'>{e.atomicNumber}</div><div className='text-base leading-tight font-bold'>{e.symbol}</div><div className='truncate text-[9px] leading-tight'>{e.name}</div>
                  </button>
                )
              })}
              <div style={{ gridRow: 8, gridColumn: '1 / -1', height: 8 }} />
              {[['57–71', 6], ['89–103', 7]].map(([t, row]) => <div key={t} className='flex items-center justify-center text-[11px] text-muted-foreground' style={{ gridRow: row, gridColumn: 3 }}>{t}</div>)}
            </div>
          </div>
          <ul className='flex flex-wrap gap-x-4 gap-y-1 text-xs' aria-label='Category colours'>{Object.values(ELEMENT_CATEGORIES).map((c) => <li key={c.label} className='flex items-center gap-1.5'><span className='h-3 w-3 rounded-sm border border-slate-400' style={{ background: c.color }} />{c.label}</li>)}</ul>
          {trendOf && <div className='rounded-lg border bg-white p-3'><h3 className='mb-2 text-sm font-semibold'>{trendOf.label}, {trendOf.period ? `period ${trendOf.period}` : `group ${trendOf.group}`}</h3><Graph points={trend(trendOf.property, trendOf).map((p) => ({ x: p.atomicNumber, y: p.value, label: p.symbol }))} xLabel='Atomic number' yLabel={trendOf.label} height={200} /></div>}
        </div>
        {selected && <ElementDetails element={selected} onAdd={onAdd} onClose={() => setSymbol(null)} />}
      </div>
    </div>
  )
}
