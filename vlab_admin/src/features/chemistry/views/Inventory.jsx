import { useState } from 'react'
import { Check, FlaskConical, Plus } from 'lucide-react'
import { CHEMICAL_CATEGORIES, GHS } from '@chemistry/data/chemicals.js'
import { searchChemicals } from '@chemistry/engine/ChemicalInventoryEngine.js'
import { propertyCard } from '@chemistry/engine/ChemicalPropertiesEngine.js'
import { useLab } from '../store'
import { Facts, Page, Panel, field, fieldAuto, formula, num } from '../ui'

const FORMS = { solution: 'Solution', solid: 'Solid', liquid: 'Pure liquid', gas: 'Gas', drops: 'Indicator drops' }

export function ChemicalCard({ chemical, tempC = 25 }) {
  const ds = useLab((s) => s.ds)
  const p = propertyCard(chemical, ds, tempC)
  const s = chemical.forms.solution
  return (
    <div className='space-y-3 text-sm'>
      <Facts rows={[
        ['Formula', formula(p.formula)], ['CAS number', p.cas], ['Category', CHEMICAL_CATEGORIES[p.category]], ['Molar mass', p.molarMass && `${p.molarMass} g/mol`], ['State at 25 °C', p.state], ['Appearance', p.appearance],
        ['Concentration', s && (s.min === s.max ? `${num(s.c)} mol/L` : `${num(s.min)}–${num(s.max)} mol/L (usual ${num(s.c)})`)], ['Density', p.density && `${p.density} g/cm³`],
        ['Melting point', p.meltingPointC != null && `${p.meltingPointC} °C`], ['Boiling point', p.boilingPointC != null && `${p.boilingPointC} °C`], ['Decomposes', p.decomposes && String(p.decomposes)],
        ['Solubility at 25 °C', p.solubility != null ? `${num(p.solubility)} g / 100 g water` : p.sparinglySoluble ? 'sparingly soluble' : null], ['pH of usual solution', p.phOfDefaultSolution != null && p.phOfDefaultSolution.toFixed(2)], ['Acid–base behaviour', p.ph],
      ].map(([k, v]) => [k, v === false ? null : v])} />
      <div className='rounded-md border border-amber-300 bg-amber-50 p-2.5 text-amber-950'>
        <p className='font-medium'>{p.ghs.length ? p.ghs.map((g) => GHS[g]).join(' · ') : 'No hazard symbol'}</p>
        {p.hazard && <p>{p.hazard}</p>}{p.storage && <p className='mt-1'>Storage: {p.storage}</p>}
      </div>
      {p.note && <p className='text-muted-foreground'>{p.note}</p>}
    </div>
  )
}

export function Inventory({ onUse }) {
  const ds = useLab((s) => s.ds), tray = useLab((s) => s.tray), toggle = useLab((s) => s.toggleTray)
  const [f, setF] = useState({ query: '', category: '', form: '', hazard: '' })
  const [id, setId] = useState(null)
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }))
  const list = searchChemicals(ds.chemicals, f)
  const selected = id && ds.chemicalById[id]
  return (
    <Page title='Chemical inventory' intro='Search the stock, read the properties and hazards, and put substances on your shelf in the workspace.'>
      <div className='flex flex-wrap gap-2'>
        <input aria-label='Search chemicals' className={`${field} max-w-md flex-1`} placeholder='Search name, formula or CAS number' value={f.query} onChange={set('query')} />
        <select aria-label='Category' className={fieldAuto} value={f.category} onChange={set('category')}><option value=''>All categories</option>{Object.entries(CHEMICAL_CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <select aria-label='Form' className={fieldAuto} value={f.form} onChange={set('form')}><option value=''>All forms</option>{Object.entries(FORMS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <select aria-label='Hazard' className={fieldAuto} value={f.hazard} onChange={set('hazard')}><option value=''>All hazards</option>{Object.entries(GHS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      </div>
      <p role='status' className='text-sm text-muted-foreground'>{list.length} of {ds.chemicals.length} substances</p>
      <div className='grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]'>
        <ul className='grid content-start gap-2 sm:grid-cols-2 2xl:grid-cols-3'>
          {list.map((c) => {
            const on = tray.includes(c.id)
            return (
              <li key={c.id} className={`flex items-center gap-2 rounded-lg border bg-white p-2.5 ${id === c.id ? 'border-primary' : ''}`}>
                <button type='button' onClick={() => setId(c.id)} aria-pressed={id === c.id} className='min-w-0 flex-1 text-left'><span className='block truncate font-medium'>{c.name}</span><span className='block truncate text-xs text-muted-foreground'>{formula(c.formula)} · {Object.keys(c.forms).map((k) => FORMS[k]).join(', ')}</span></button>
                <button type='button' onClick={() => toggle(c.id)} aria-pressed={on} className={`flex shrink-0 items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium ${on ? 'border-primary bg-accent text-accent-foreground' : 'hover:bg-accent'}`}>{on ? <Check className='h-3.5 w-3.5' /> : <Plus className='h-3.5 w-3.5' />}{on ? 'On shelf' : 'Shelf'}</button>
              </li>
            )
          })}
        </ul>
        <div className='lg:sticky lg:top-4 lg:self-start'>
          {selected ? (
            <Panel title={selected.name}>
              <ChemicalCard chemical={selected} />
              <button type='button' onClick={() => onUse(selected.id)} className='mt-3 flex w-full items-center justify-center gap-2 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:opacity-90'><FlaskConical className='h-4 w-4' />Use in the workspace</button>
            </Panel>
          ) : <Panel><p className='text-sm text-muted-foreground'>Select a substance to see its properties, hazards and storage.</p></Panel>}
        </div>
      </div>
    </Page>
  )
}
