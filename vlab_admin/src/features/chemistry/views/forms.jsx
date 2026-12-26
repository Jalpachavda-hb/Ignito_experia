/** Dialog forms shared by dragging, the shelf and the panels. */
import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { dispensingOptions } from '@chemistry/engine/ChemicalInventoryEngine.js'
import { volumes } from '@chemistry/engine/ChemicalMixingEngine.js'
import { useLab } from '../store'
import { Field, field, num } from '../ui'

export const primary = 'rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50'
export const secondary = 'rounded-md border bg-white px-2.5 py-1.5 text-sm font-medium hover:bg-accent disabled:opacity-50'

export function Modal({ title, onClose, children }) {
  const ref = useRef()
  useEffect(() => { ref.current.showModal() }, [])
  return (
    <dialog ref={ref} aria-label={title} onClose={onClose} onClick={(e) => { if (e.target === ref.current) ref.current.close() }} className='chem m-auto w-[min(26rem,calc(100vw-2rem))] rounded-lg border bg-white p-0 shadow-xl backdrop:bg-slate-900/40'>
      <div className='space-y-3 p-4'><div className='flex items-center justify-between'><h2 className='font-semibold'>{title}</h2><button type='button' aria-label='Close' onClick={() => ref.current.close()} className='rounded p-1 hover:bg-accent'><X className='h-4 w-4' /></button></div>{children}</div>
    </dialog>
  )
}

const VesselOptions = ({ world, except }) => world.order.filter((id) => id !== except).map((id) => <option key={id} value={id}>{world.vessels[id].label}</option>)

/** Adds a chemical in the student's chosen form, amount, unit and concentration. */
export function AddChemical({ chemicalId: initial, vesselId: into, onDone }) {
  const run = useLab((s) => s.run), dispatch = useLab((s) => s.dispatch)
  const { ds, world, experiment } = run
  const own = experiment.chemicals.filter((id) => ds.chemicalById[id])
  const [chemicalId, setChemical] = useState(initial || own[0] || 'water')
  const [vesselId, setVessel] = useState(into || world.order[world.order.length - 1] || '')
  const options = dispensingOptions(ds.chemicalById[chemicalId])
  const [formId, setForm] = useState(options[0].form)
  const option = options.find((o) => o.form === formId) || options[0]
  const [amount, setAmount] = useState(option.defaultAmount), [unit, setUnit] = useState(option.units[0]), [concentration, setConcentration] = useState(option.concentration?.default ?? '')
  const use = (o) => { setForm(o.form); setAmount(o.defaultAmount); setUnit(o.units[0]); setConcentration(o.concentration?.default ?? '') }
  const vessel = world.vessels[vesselId]
  const submit = (e) => {
    e.preventDefault()
    const action = { type: 'addChemical', vesselId, chemicalId, form: option.form, amount: Number(amount), unit, ...(option.concentration ? { concentration: Number(concentration) } : {}) }
    if (dispatch(action)) { useLab.getState().select({ kind: 'vessel', id: vesselId }); onDone?.() }
  }
  if (!world.order.length) return <p className='text-sm'>Put a container on the bench first.</p>
  return (
    <form onSubmit={submit} className='space-y-3'>
      <Field label='Chemical'><select className={field} value={chemicalId} onChange={(e) => { setChemical(e.target.value); use(dispensingOptions(ds.chemicalById[e.target.value])[0]) }}>
        {own.length > 0 && <optgroup label='This experiment'>{own.map((id) => <option key={id} value={id}>{ds.chemicalById[id].name}</option>)}</optgroup>}
        <optgroup label='Inventory'>{ds.chemicals.filter((c) => !own.includes(c.id)).map((c) => <option key={c.id} value={c.id}>{c.name} ({c.formula})</option>)}</optgroup>
      </select></Field>
      <div className='grid grid-cols-2 gap-3'>
        {options.length > 1 && <Field label='Form'><select className={field} value={option.form} onChange={(e) => use(options.find((o) => o.form === e.target.value))}>{options.map((o) => <option key={o.form} value={o.form}>{o.label}</option>)}</select></Field>}
        <Field label='Into'><select className={field} value={vesselId} onChange={(e) => setVessel(e.target.value)}><VesselOptions world={world} /></select></Field>
        <Field label='Amount'><span className='flex'><input required type='number' step='any' min='0' className={`${field} rounded-r-none`} value={amount} onChange={(e) => setAmount(e.target.value)} /><select aria-label='Unit' className='h-9 rounded-r-md border border-l-0 border-input bg-white px-1 text-sm' value={unit} onChange={(e) => setUnit(e.target.value)}>{option.units.map((u) => <option key={u}>{u}</option>)}</select></span></Field>
        {option.concentration && !ds.chemicalById[chemicalId].unknown && <Field label='Concentration (mol/L)'><input required type='number' step='any' min={option.concentration.min} max={option.concentration.max} disabled={option.concentration.fixed} className={field} value={concentration} onChange={(e) => setConcentration(e.target.value)} /></Field>}
      </div>
      <p className='text-xs text-muted-foreground'>{option.concentration && !option.concentration.fixed && !ds.chemicalById[chemicalId].unknown && `Available ${num(option.concentration.min)}–${num(option.concentration.max)} mol/L. `}{vessel && `${vessel.label} holds ${vessel.capacityMl} mL and contains ${volumes(vessel).totalMl.toFixed(1)} mL.`}</p>
      <Refusal />
      <button className={`${primary} w-full`}>Add</button>
    </form>
  )
}

/** Pours, pipettes, filters, or runs a burette, depending on the containers. */
export function Transfer({ fromId, toId, onDone, inline = false }) {
  const world = useLab((s) => s.run).world, dispatch = useLab((s) => s.dispatch)
  const from = world.vessels[fromId]
  const others = world.order.filter((id) => id !== fromId)
  const below = from.type === 'burette' && world.stations.titration.vesselId
  const [chosen, setTo] = useState(toId || below || others[0] || '')
  const to = world.vessels[chosen] ? chosen : others[0]
  const [ml, setMl] = useState(from.type === 'burette' ? 1 : 10), [mode, setMode] = useState('liquid')
  const have = volumes(from).totalMl
  if (!others.length) return <p className='text-sm text-muted-foreground'>Add a second container to pour into.</p>
  const pour = (volume) => { if (dispatch({ type: 'transfer', fromId, toId: to, ml: volume, ...(mode === 'filter' ? { filtered: true } : mode === 'solids' ? { withSolids: true } : mode === 'bottom' ? { layer: 'bottom' } : {}) })) onDone?.() }
  return (
    <form onSubmit={(e) => { e.preventDefault(); pour(Number(ml)) }} className='space-y-2.5'>
      <div className='grid grid-cols-2 gap-2'>
        <Field label='Into'><select className={field} value={to} onChange={(e) => setTo(e.target.value)}><VesselOptions world={world} except={fromId} /></select></Field>
        <Field label='Volume (mL)'><input required type='number' step='any' min='0.01' className={field} value={ml} onChange={(e) => setMl(e.target.value)} /></Field>
      </div>
      {from.type !== 'burette' && <Field label='Transfer'><select className={field} value={mode} onChange={(e) => setMode(e.target.value)}><option value='liquid'>Liquid only (decant or pipette)</option><option value='solids'>Liquid with its solid</option><option value='filter'>Through filter paper</option>{from.type === 'sepFunnel' && <option value='bottom'>Lower layer through the tap</option>}</select></Field>}
      <div className='flex flex-wrap gap-1.5'>{(from.type === 'burette' ? [0.05, 0.5, 1, 5] : [1, 5, 10, 25]).map((v) => <button key={v} type='button' disabled={have < 0.005} onClick={() => pour(v)} className={secondary}>{v} mL</button>)}<button type='button' disabled={have < 0.005} onClick={() => pour(have)} className={secondary}>All ({have.toFixed(1)})</button></div>
      {!inline && <Refusal />}
      <button disabled={have < 0.005} className={`${primary} w-full`}>{from.type === 'burette' ? 'Run from burette' : 'Transfer'}</button>
    </form>
  )
}

/** Shows inside a dialog why the last operation was refused. */
function Refusal() {
  const notice = useLab((s) => s.notice), dispatch = useLab((s) => s.dispatch)
  if (!notice) return null
  return <p role='alert' className='rounded-md border border-red-200 bg-red-50 p-2 text-sm text-red-900'>{notice.message} {notice.level === 'safety' && <button type='button' className='font-semibold underline' onClick={() => dispatch({ type: 'putOnSafety' })}>Put them on</button>}</p>
}
