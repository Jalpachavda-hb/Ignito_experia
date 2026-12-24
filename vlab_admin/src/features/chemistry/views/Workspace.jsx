import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { Gauge, Pause, Play, RotateCcw, Save, ShieldCheck, SkipForward, Undo2 } from 'lucide-react'
import { applyAction, createWorld } from '@chemistry/engine/SimulationEngine.js'
import { liquidView } from '@chemistry/engine/LiquidVisualizationEngine.js'
import { chemistryApi } from '../api'
import { isActive, useLab } from '../store'
import { CHEMICAL_MIME, Failed, Field, Loading, clock, field, formula, tint } from '../ui'
import { EquipmentPicker, Notice, Observation, ReactionReport, StationControls, VesselControls } from './BenchPanels'
import { Background, Guide, Results } from './ExperimentPanels'
import { SPECIAL } from './SpecialBenches'
import { AddChemical, Modal, Transfer, primary } from './forms'

const Bench = lazy(() => import('../scene/Bench'))
const TICK_MS = 250
const tool = 'flex h-9 items-center gap-1.5 rounded-md border bg-white px-2.5 text-sm font-medium hover:bg-accent disabled:opacity-40'

/** What a stock bottle looks like: the colour is the calculated colour of the usual solution. */
function bottleOf(ds, id) {
  const c = ds.chemicalById[id]
  if (!c) return null
  const f = c.forms, label = c.unknownIdentity ? '?' : f.drops || c.formula.length > 12 ? c.name : formula(c.formula)
  if (f.solution) {
    try {
      let w = applyAction(createWorld(), { type: 'addVessel', vesselType: 'beaker100' }, ds).world
      w = applyAction(w, { type: 'addChemical', vesselId: 'v1', chemicalId: id, form: 'solution', amount: 50, unit: 'mL' }, ds).world
      const [layer] = liquidView(w.vessels.v1, ds).layers
      return { id, label, detail: c.unknown ? 'unknown' : `${f.solution.c} M`, color: layer.color, tint: tint(layer.color, layer.opacity) }
    } catch { /* shown as a clear liquid */ }
  }
  if (f.solid && !f.liquid) return { id, label, solid: true, color: f.solid.color || ds.PHASES[ds.solidPhaseOf(c)]?.color || '#f4f4f4' }
  return { id, label, detail: f.gas ? 'gas' : f.drops ? 'drops' : '', color: '#dcecf7' }
}

/** Runs the laboratory clock while the workspace is open and saves the work every few seconds. */
function useClock() {
  useEffect(() => {
    let last = performance.now(), owed = 0, limit = 60
    const t = setInterval(() => {
      const now = performance.now(), { speed, tick, playing } = useLab.getState()
      owed = playing && !document.hidden ? owed + (Math.min(now - last, 1000) / 1000) * speed : 0
      last = now
      if (owed < 1) return
      const step = Math.min(limit, Math.floor(owed))
      tick(step)
      // On a slow computer the clock runs slower instead of blocking the page.
      const cost = performance.now() - now
      if (cost > 90) { limit = Math.max(1, Math.floor(step / 2)); owed = 0 } else { limit = Math.min(60, limit + 1); owed = Math.min(owed - step, 60) }
    }, TICK_MS)
    const save = setInterval(() => useLab.getState().flush(), 5000)
    const hide = () => { if (document.hidden) useLab.getState().flush() }
    document.addEventListener('visibilitychange', hide)
    return () => { clearInterval(t); clearInterval(save); document.removeEventListener('visibilitychange', hide); useLab.getState().flush() }
  }, [])
}

/** Opens the requested experiment, saved workspace or free bench; keeps a session that is already open. */
function useSession(experimentId, savedId) {
  const ds = useLab((s) => s.ds)
  const [error, setError] = useState(null), [round, setRound] = useState(0)
  useEffect(() => {
    let live = true
    const s = useLab.getState()
    const same = s.run && (s.run.experiment.id || null) === (experimentId || null) && s.attempt?.status !== 'SUBMITTED' && (experimentId || !savedId || s.savedId === savedId)
    if (!ds || same) return undefined
    setError(null)
    useLab.setState({ run: null })
    const cancelled = () => !live
    ;(async () => {
      if (experimentId) { const attempt = await chemistryApi.start(experimentId); if (live) await s.open({ attempt, actions: attempt.actions, cancelled }) }
      else if (savedId) { const w = await chemistryApi.savedWorkspace(savedId); if (live) await s.open({ actions: w.actions, savedId, cancelled }) }
      else await s.open({ cancelled })
    })().catch((e) => { if (live) setError(e.message || 'The laboratory could not be opened.') })
    return () => { live = false }
  }, [ds, experimentId, savedId, round])
  return { error, retry: () => setRound((n) => n + 1) }
}

function Toolbar({ onSelect }) {
  const run = useLab((s) => s.run), playing = useLab((s) => s.playing), speed = useLab((s) => s.speed), busy = useLab((s) => s.busy), undos = useLab((s) => s.undoStack.length), attempt = useLab((s) => s.attempt), saveState = useLab((s) => s.saveState)
  const { dispatch, setPlaying, setSpeed, skip, undo, reset, notify } = useLab.getState()
  const [saving, setSaving] = useState(false), [pressure, setPressure] = useState(false)
  const { world } = run, bench = run.experiment.workspace === 'bench'
  return (
    <div className='flex flex-wrap items-center gap-2 border-b bg-white px-3 py-2'>
      {bench && <EquipmentPicker onAdded={onSelect} />}
      {!world.safety && <button type='button' className={`${tool} border-amber-500 bg-amber-50`} onClick={() => dispatch({ type: 'putOnSafety' })}><ShieldCheck className='h-4 w-4' />Put on protection</button>}
      <span className='flex items-center gap-1 rounded-md border bg-white px-2 text-sm' role='group' aria-label='Laboratory clock'>
        <button type='button' className='p-2' aria-label={playing ? 'Pause the clock' : 'Run the clock'} onClick={() => setPlaying(!playing)}>{playing ? <Pause className='h-4 w-4' /> : <Play className='h-4 w-4' />}</button>
        <b className='w-14 tabular-nums' title={isActive(world) ? 'Laboratory time' : 'Nothing is changing, so the clock rests'}>{clock(world.time)}</b>
        <select aria-label='Clock speed' className='h-8 bg-transparent text-sm' value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>{[1, 10, 60].map((s) => <option key={s} value={s}>{s}×</option>)}</select>
      </span>
      <button type='button' className={tool} disabled={Boolean(busy)} onClick={() => skip(60)}><SkipForward className='h-4 w-4' />1 min</button>
      <button type='button' className={tool} disabled={Boolean(busy) || !undos} onClick={undo}><Undo2 className='h-4 w-4' />Undo</button>
      <button type='button' className={tool} disabled={Boolean(busy)} onClick={() => { if (window.confirm('Clear the bench and start again? Your readings are removed.')) reset() }}><RotateCcw className='h-4 w-4' />Reset</button>
      {bench && <button type='button' className={tool} onClick={() => setPressure(true)}><Gauge className='h-4 w-4' />{world.pressureKPa.toFixed(0)} kPa</button>}
      {attempt ? <span role='status' className={`text-xs ${saveState === 'offline' ? 'font-medium text-red-800' : 'text-muted-foreground'}`}>{saveState === 'offline' ? 'Not saved; retrying' : saveState === 'saving' ? 'Saving…' : 'Saved'}</span> : <button type='button' className={tool} onClick={() => setSaving(true)}><Save className='h-4 w-4' />Save</button>}
      {busy && <span role='status' className='text-sm text-muted-foreground'>{busy}</span>}
      {saving && <SaveDialog onClose={() => setSaving(false)} onSaved={(name) => { setSaving(false); notify('done', `Saved as "${name}".`) }} />}
      {pressure && <Modal title='Air pressure' onClose={() => setPressure(false)}><PressureForm onDone={() => setPressure(false)} /></Modal>}
    </div>
  )
}
function PressureForm({ onDone }) {
  const kPa = useLab((s) => s.run).world.pressureKPa, dispatch = useLab((s) => s.dispatch)
  const [value, setValue] = useState(kPa)
  return <form className='space-y-3' onSubmit={(e) => { e.preventDefault(); if (dispatch({ type: 'setPressure', kPa: Number(value) })) onDone() }}><Field label='Pressure (60–110 kPa)'><input type='number' min='60' max='110' step='any' className={field} value={value} onChange={(e) => setValue(e.target.value)} /></Field><p className='text-sm text-muted-foreground'>Lower pressure lowers boiling points. Sea level is 101.3 kPa.</p><button className={primary}>Set pressure</button></form>
}
function SaveDialog({ onClose, onSaved }) {
  const [name, setName] = useState(''), [state, setState] = useState(null)
  const save = async (e) => {
    e.preventDefault(); setState('saving')
    try { await chemistryApi.save(name.trim(), useLab.getState().log); onSaved(name.trim()) } catch (x) { setState(x.message) }
  }
  return <Modal title='Save this workspace' onClose={onClose}><form onSubmit={save} className='space-y-3'><Field label='Name'><input required maxLength={120} className={field} value={name} onChange={(e) => setName(e.target.value)} /></Field><p className='text-xs text-muted-foreground'>A workspace with the same name is replaced.</p>{state && state !== 'saving' && <p role='alert' className='text-sm text-red-800'>{state}</p>}<button disabled={state === 'saving'} className={primary}>Save</button></form></Modal>
}

/** Accessible list of everything on the bench; the 3D view offers the same selection. */
function BenchList({ selected, onSelect }) {
  const { world } = useLab((s) => s.run)
  const stations = ['hotplate', 'mantle', 'waterbath', 'burner', 'titration']
  const NAMES = { hotplate: 'Hot plate', mantle: 'Heating mantle', waterbath: 'Water bath', burner: 'Bunsen burner', titration: 'Titration stirrer' }
  const button = (kind, id, text, extra) => <button key={id} type='button' aria-pressed={selected?.kind === kind && selected.id === id} onClick={() => onSelect({ kind, id })} className='rounded-md border bg-white px-2 py-1 text-xs hover:bg-accent aria-pressed:border-primary aria-pressed:bg-accent aria-pressed:font-semibold'>{text}{extra}</button>
  return (
    <div className='flex flex-wrap gap-1.5 border-t bg-white px-3 py-2' role='group' aria-label='On the bench'>
      {world.order.map((id) => button('vessel', id, world.vessels[id].label))}
      {stations.map((id) => button('station', id, NAMES[id], world.stations[id].on ? ` · ${Math.round(world.stations[id].tempC)} °C` : ''))}
    </div>
  )
}

/** Chemicals of the experiment, or the student's own shelf. Drag to a container, or press to choose an amount. */
function Shelf({ bottles, onPick, onDrag }) {
  const { ds } = useLab((s) => s.run)
  return (
    <div className='space-y-2'>
      <h2 className='text-sm font-semibold'>Chemicals</h2>
      <p className='text-xs text-muted-foreground'>Drag onto a container, or select to choose an amount.</p>
      <ul className='grid grid-cols-[minmax(0,1fr)] gap-1'>{bottles.map((b) => (
        <li key={b.id}><button type='button' draggable onClick={() => onPick(b.id)} onDragStart={(e) => { e.dataTransfer.setData(CHEMICAL_MIME, b.id); e.dataTransfer.effectAllowed = 'copy'; onDrag(b.id) }} onDragEnd={() => onDrag(null)} className='flex w-full cursor-grab items-center gap-2 rounded-md border bg-white px-2 py-1.5 text-left text-sm hover:bg-accent'>
          <span className='h-5 w-5 shrink-0 rounded border border-slate-400' style={{ background: b.tint || b.color }} /><span className='min-w-0 flex-1 truncate'>{ds.chemicalById[b.id].name}</span><span className='text-xs text-muted-foreground'>{b.detail}</span></button></li>
      ))}</ul>
    </div>
  )
}

function BenchView({ bottles }) {
  const run = useLab((s) => s.run), selected = useLab((s) => s.selected), fx = useLab((s) => s.fx), pick = useLab((s) => s.pick)
  const { select, dispatch, notify, setPick, dismiss } = useLab.getState()
  const [dialog, setDialog] = useState(null) // { kind: 'add' | 'pour', ... }
  const [dragChemical, setDragChemical] = useState(null)
  const [tab, setTab] = useState('controls')
  const { world, experiment } = run
  const current = selected?.kind === 'vessel' && !world.vessels[selected.id] ? null : selected
  const close = () => { setDialog(null); dismiss() }
  useEffect(() => { if (pick) { setDialog({ kind: 'add', chemicalId: pick }); setPick(null) } }, [pick, setPick])
  const addChemical = (chemicalId, vesselId) => {
    // Pressing a bottle on an empty bench brings a beaker, so the next step is always possible.
    if (!world.order.length) { const r = dispatch({ type: 'addVessel', vesselType: 'beaker100' }); if (!r) return; vesselId = r.vesselId }
    setDialog({ kind: 'add', chemicalId, vesselId: vesselId || (current?.kind === 'vessel' ? current.id : undefined) })
  }
  const dropVessel = (id, t) => {
    if (t.vesselId) { select({ kind: 'vessel', id }); setDialog({ kind: 'pour', fromId: id, toId: t.vesselId }); return }
    dispatch(t.station ? { type: 'moveVessel', vesselId: id, station: t.station } : { type: 'moveVessel', vesselId: id, station: 'bench', x: t.x, z: t.z })
    select({ kind: 'vessel', id })
  }
  return (
    <div className='grid min-h-0 flex-1 auto-rows-max overflow-y-auto lg:auto-rows-[minmax(0,1fr)] lg:grid-cols-[270px_minmax(0,1fr)_340px] lg:overflow-hidden'>
      <aside className='order-2 space-y-5 border-r p-3 lg:order-none lg:min-w-0 lg:overflow-y-auto'>{experiment.id && <Guide />}<Shelf bottles={bottles} onPick={(id) => addChemical(id)} onDrag={setDragChemical} /></aside>
      <div className='order-1 flex min-h-0 flex-col lg:order-none'>
        <div className='relative h-[48vh] min-h-72 lg:h-auto lg:flex-1'>
          <Notice />
          <Suspense fallback={<Loading>Preparing the bench…</Loading>}>
            <Bench run={run} selected={current} fx={fx} bottles={bottles} dragChemical={dragChemical} onSelect={select} onPickChemical={(id) => addChemical(id)} onDropChemical={(c, v) => addChemical(c, v)} onDropVessel={dropVessel} onWear={() => dispatch({ type: 'putOnSafety' })} onRefuse={(m) => notify('invalid', m)} />
          </Suspense>
          {!world.order.length && <p className='pointer-events-none absolute inset-x-0 bottom-16 mx-auto w-fit rounded-md border bg-white/95 px-3 py-2 text-sm shadow'>Add glassware above, then drag a chemical into it.</p>}
        </div>
        <BenchList selected={current} onSelect={select} />
      </div>
      <aside className='order-3 border-l p-3 lg:order-none lg:overflow-y-auto'>
        {!current ? <><p className='mb-3 text-sm text-muted-foreground'>Select a container or a station.</p><ReactionReport report={world.lastReport} /></> : current.kind === 'station' ? <StationPanel id={current.id} /> : (
          <>
            <h2 className='mb-2 font-semibold'>{world.vessels[current.id].label}</h2>
            <div className='mb-3 flex gap-1 rounded-md bg-muted p-1' role='tablist'>{[['controls', 'Controls'], ['observe', 'Observations']].map(([k, t]) => <button key={k} type='button' role='tab' aria-selected={tab === k} onClick={() => setTab(k)} className='flex-1 rounded px-2 py-1.5 text-sm aria-selected:bg-white aria-selected:font-semibold aria-selected:shadow-sm'>{t}</button>)}</div>
            {tab === 'controls' ? <VesselControls key={current.id} id={current.id} /> : <div className='space-y-4'><Observation id={current.id} />{world.lastReport?.vesselId === current.id && <div className='border-t pt-3'><h3 className='mb-1.5 text-sm font-semibold'>Last operation</h3><ReactionReport report={world.lastReport} /></div>}</div>}
          </>
        )}
      </aside>
      {dialog?.kind === 'add' && <Modal title='Add a chemical' onClose={close}><AddChemical chemicalId={dialog.chemicalId} vesselId={dialog.vesselId} onDone={() => { setDialog(null); setTab('observe') }} /></Modal>}
      {dialog?.kind === 'pour' && world.vessels[dialog.fromId] && <Modal title={`Pour from ${world.vessels[dialog.fromId].label}`} onClose={close}><Transfer fromId={dialog.fromId} toId={dialog.toId} onDone={() => { setDialog(null); select({ kind: 'vessel', id: dialog.toId }); setTab('observe') }} /></Modal>}
    </div>
  )
}
const StationPanel = ({ id }) => ['hotplate', 'mantle', 'waterbath', 'burner', 'icebath', 'titration'].includes(id) ? <StationControls key={id} id={id} /> : <p className='text-sm'>Select a container and choose its position to use this equipment.</p>

function SpecialView({ workspace }) {
  const View = SPECIAL[workspace]
  return (
    <div className='grid min-h-0 flex-1 auto-rows-max overflow-y-auto lg:auto-rows-[minmax(0,1fr)] lg:grid-cols-[270px_minmax(0,1fr)] lg:overflow-hidden'>
      <aside className='order-2 border-r p-3 lg:order-none lg:overflow-y-auto'><Guide /></aside>
      <div className='relative order-1 min-h-0 lg:order-none'><Notice /><View /></div>
    </div>
  )
}

export default function Workspace({ experimentId, savedId, onReport }) {
  const { error, retry } = useSession(experimentId, savedId)
  useClock()
  const run = useLab((s) => s.run), tray = useLab((s) => s.tray)
  const [tab, setTab] = useState('lab')
  const ds = run?.ds, own = run?.experiment
  const bottles = useMemo(() => (ds ? (own.id ? own.chemicals : tray).map((id) => bottleOf(ds, id)).filter(Boolean) : []), [ds, own, tray])
  if (error) return <Failed onRetry={retry}>{error}</Failed>
  if (!run) return <Loading>Opening the laboratory…</Loading>
  const e = run.experiment
  const tabs = [['lab', 'Laboratory'], ...(e.id ? [['theory', 'Theory']] : []), ['results', e.id ? 'Results and submission' : 'Readings']]
  return (
    <div className='flex h-full min-h-0 flex-col'>
      <div className='flex flex-wrap items-center gap-x-4 border-b bg-white px-3'>
        <h1 className='py-2 font-semibold'>{e.id ? `${e.number}. ${e.title}` : e.title}</h1>
        <div role='tablist' className='flex'>{tabs.map(([k, t]) => <button key={k} type='button' role='tab' aria-selected={tab === k} onClick={() => setTab(k)} className='border-b-2 border-transparent px-3 py-2 text-sm aria-selected:border-primary aria-selected:font-semibold aria-selected:text-primary'>{t}</button>)}</div>
      </div>
      {tab === 'lab' && <><Toolbar onSelect={useLab.getState().select} />{e.workspace === 'bench' ? <BenchView bottles={bottles} /> : <SpecialView workspace={e.workspace} />}</>}
      {tab === 'theory' && <div className='min-h-0 flex-1 overflow-y-auto bg-muted'><Background /></div>}
      {tab === 'results' && <div className='min-h-0 flex-1 overflow-y-auto bg-muted'><Results onSubmitted={onReport} /></div>}
    </div>
  )
}
