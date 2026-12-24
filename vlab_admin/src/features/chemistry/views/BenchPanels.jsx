import { useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import { STATIONS, VESSELS } from '@chemistry/data/equipment.js'
import { stationsFor } from '@chemistry/engine/EquipmentInteractionEngine.js'
import { observe } from '@chemistry/engine/ObservationEngine.js'
import { hidesComposition, useLab } from '../store'
import { USABLE_STATIONS } from '../scene/layout'
import { Accuracy, Facts, Graph, clock, field, num, ph, tint } from '../ui'
import { AddChemical, Transfer, secondary } from './forms'

const Fold = ({ title, children, open = false }) => <details open={open} className='group border-t pt-2'><summary className='cursor-pointer py-1 text-sm font-semibold'>{title}</summary><div className='space-y-2.5 pt-1 pb-2'>{children}</div></details>

/** Heater and stirrer controls. */
export function StationControls({ id }) {
  const world = useLab((s) => s.run).world, dispatch = useLab((s) => s.dispatch)
  const s = STATIONS[id], st = world.stations[id]
  const [draft, setDraft] = useState(null) // { key, value } while a slider moves
  const vessel = world.vessels[st.vesselId]
  const set = (values) => dispatch({ type: 'setStation', station: id, ...values })
  // A slider sends one operation when it is released, not one for every step it passes.
  const slider = (key, label, min, max, step, value, unit) => (
    <label className='block text-sm'><span className='flex justify-between'><span>{label}</span><b className='tabular-nums'>{draft?.key === key ? draft.value : value} {unit}</b></span>
      <input type='range' className='w-full accent-[#1b5fbe]' min={min} max={max} step={step} value={draft?.key === key ? draft.value : value} onChange={(e) => setDraft({ key, value: Number(e.target.value) })}
        onPointerUp={() => { if (draft) set({ [key]: draft.value }); setDraft(null) }} onKeyUp={() => { if (draft) set({ [key]: draft.value }); setDraft(null) }} onBlur={() => { if (draft) set({ [key]: draft.value }); setDraft(null) }} /></label>
  )
  return (
    <div className='space-y-2.5 rounded-md border bg-muted p-3'>
      <p className='text-sm font-semibold'>{s.name}</p>
      <Facts rows={[['Container', vessel?.label || 'none'], (s.max || s.fixed != null) && ['Surface temperature', `${st.tempC.toFixed(0)} °C`], vessel && ['Liquid temperature', `${vessel.tempC.toFixed(1)} °C`], s.max && ['Heating power', st.on ? `${Math.round(Math.max(0, Math.min(1, (st.setC - 25) / (s.max - 25))) * 100)}%` : 'off']].filter(Boolean)} />
      {s.max && (
        <>
          <div className='flex gap-1.5'>
            <button type='button' aria-pressed={st.on} onClick={() => set({ on: !st.on })} className={`flex-1 rounded-md px-3 py-2 text-sm font-semibold text-white transition-colors ${st.on ? 'bg-red-700 hover:bg-red-800' : 'bg-emerald-700 hover:bg-emerald-800'}`}>{st.on ? 'Switch heating off' : 'Switch heating on'}</button>
            {st.on && <button type='button' onClick={() => set({ on: false })} className='rounded-md border bg-white px-3 py-2 text-xs font-semibold text-sky-800 hover:bg-sky-50'>Cool</button>}
          </div>
          {slider('setC', 'Target temperature', s.min, s.max, 5, st.setC, '°C')}
        </>
      )}
      {s.flame && (
        <div className='space-y-1'>
          <span className='block text-xs font-medium text-muted-foreground'>Bunsen air-collar flame</span>
          <div className='grid grid-cols-2 gap-1.5'>
            <button
              type='button'
              aria-pressed={(st.flameMode || 'non-luminous') === 'non-luminous'}
              onClick={() => set({ flameMode: 'non-luminous' })}
              className={`rounded-md border px-2 py-1.5 text-xs font-semibold transition-colors ${(st.flameMode || 'non-luminous') === 'non-luminous' ? 'border-blue-600 bg-blue-50 text-blue-800' : 'bg-white text-muted-foreground hover:bg-accent'}`}
            >
              Blue (Non-luminous)
            </button>
            <button
              type='button'
              aria-pressed={st.flameMode === 'luminous'}
              onClick={() => set({ flameMode: 'luminous' })}
              className={`rounded-md border px-2 py-1.5 text-xs font-semibold transition-colors ${st.flameMode === 'luminous' ? 'border-amber-500 bg-amber-50 text-amber-900' : 'bg-white text-muted-foreground hover:bg-accent'}`}
            >
              Yellow (Luminous)
            </button>
          </div>
        </div>
      )}
      {s.stir && slider('rpm', 'Stirring speed', 0, 1200, 50, st.rpm, 'rpm')}
      {s.stir && vessel && !vessel.stirBar && <p className='text-xs text-muted-foreground'>The stirrer needs a stir bar in the container.</p>}
      {s.fixed != null && <p className='text-xs text-muted-foreground'>Ice and water at 0 °C.</p>}
    </div>
  )
}

const INSTRUMENTS = [['ph', 'pH meter'], ['thermometer', 'Thermometer'], ['conductivity', 'Conductivity'], ['balance', 'Weigh contents'], ['volume', 'Read volume'], ['gas', 'Gas volume'], ['observe', 'Note appearance']]

export function VesselControls({ id }) {
  const run = useLab((s) => s.run), dispatch = useLab((s) => s.dispatch), select = useLab((s) => s.select)
  const [wavelength, setWavelength] = useState(run.experiment.graph?.wavelength || 525)
  const { world } = run, v = world.vessels[id]
  const act = (type, extra = {}) => dispatch({ type, vesselId: id, ...extra })
  const measure = (instrument, extra) => act('measure', { instrument, ...extra })
  const places = stationsFor(world, id).filter((s) => USABLE_STATIONS.includes(s.id))
  return (
    <div className='space-y-2.5'>
      <label className='block text-sm'><span className='font-medium'>Position</span>
        <select className={field} value={v.station} onChange={(e) => act('moveVessel', { station: e.target.value })}><option value='bench'>On the bench</option>{places.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      {STATIONS[v.station] && (STATIONS[v.station].max || STATIONS[v.station].stir) && <StationControls key={v.station} id={v.station} />}
      <Fold title='Add a chemical' open><AddChemical key={id} vesselId={id} /></Fold>
      <Fold title={v.type === 'burette' ? 'Run the burette' : 'Pour, pipette or filter'} open={v.type === 'burette'}><Transfer key={id} fromId={id} inline /></Fold>
      <Fold title='Measure' open>
        <div className='flex flex-wrap gap-1.5'>{INSTRUMENTS.map(([k, label]) => <button key={k} type='button' className={secondary} onClick={() => measure(k)}>{label}</button>)}</div>
        <div className='flex items-end gap-1.5'><label className='text-sm'><span>Wavelength (nm)</span><input type='number' min='350' max='800' className={field} value={wavelength} onChange={(e) => setWavelength(e.target.value)} /></label><button type='button' className={secondary} onClick={() => measure('spectro', { wavelength: Number(wavelength) })}>Absorbance</button><button type='button' className={secondary} onClick={() => act('scan')}>Scan spectrum</button></div>
        {!world.meters.ph.calibrated && <p className='text-xs text-amber-900'>The pH meter is not calibrated.</p>}
        <button type='button' className={secondary} onClick={() => act('calibratePh')}>Calibrate pH meter in this buffer</button>
      </Fold>
      <Fold title='Stir, fit and clear'>
        <div className='flex flex-wrap gap-1.5'>
          <button type='button' className={secondary} onClick={() => act('handStir')}>Stir with glass rod</button>
          {!v.stirBar && <button type='button' className={secondary} onClick={() => act('addStirBar')}>Add stir bar</button>}
          {v.type === 'roundFlask' && <button type='button' className={secondary} onClick={() => act('fitCondenser', { on: !v.reflux })}>{v.reflux ? 'Remove condenser' : 'Fit reflux condenser'}</button>}
          {['crucible', 'watchGlass'].includes(v.type) && <button type='button' className={secondary} onClick={() => act('ignite')}>Ignite</button>}
          <button type='button' className={secondary} onClick={() => act('emptyVessel')}>Empty and rinse</button>
          <button type='button' className={`${secondary} text-red-800`} onClick={() => { if (act('removeVessel')) select(null) }}>Remove</button>
        </div>
      </Fold>
    </div>
  )
}

const mmol = (n) => `${num(n * 1000)} mmol`
/** Outcome of the last mixing step, straight from the reaction calculation. */
export function ReactionReport({ report }) {
  if (!report) return null
  return (
    <div className='space-y-2.5 text-sm'>
      <p className='font-medium'>{report.title}</p>
      {report.message && <p>{report.message}</p>}
      {report.reactions.map((r) => (
        <div key={r.id} className='space-y-1.5 rounded-md border p-2.5'>
          <div className='flex flex-wrap items-start justify-between gap-1'><b>{r.name}</b><Accuracy level={r.accuracy} /></div>
          <p>{r.molecular || r.equation}</p>{r.net && r.net !== (r.molecular || r.equation) && <p className='text-muted-foreground'>Net: {r.net}</p>}
          <table className='w-full text-xs'><thead><tr className='text-left text-muted-foreground'><th scope='col'>Species</th><th scope='col' className='text-right'>Ratio</th><th scope='col' className='text-right'>Used / made</th><th scope='col' className='text-right'>Left</th></tr></thead><tbody>
            {r.reactants.map((x) => <tr key={x.label}><td>{x.label}{x.label === r.limiting && ' (limiting)'}</td><td className='text-right'>{x.ratio}</td><td className='text-right'>−{mmol(x.consumedMol)}</td><td className='text-right'>{x.remainingMol != null ? mmol(x.remainingMol) : '–'}</td></tr>)}
            {r.products.map((x) => <tr key={x.label}><td>{x.label}</td><td className='text-right'>{x.ratio}</td><td className='text-right'>+{mmol(x.producedMol)}</td><td className='text-right'>–</td></tr>)}
          </tbody></table>
          <p className='text-xs text-muted-foreground'>{r.status}{r.completionPct != null && ` · ${r.completionPct.toFixed(1)}% of the limiting reagent`}</p>
        </div>
      ))}
      <Facts rows={[['Temperature change', Math.abs(report.deltaT) >= 0.05 ? `${report.deltaT > 0 ? '+' : ''}${report.deltaT.toFixed(1)} °C` : 'none'], report.pHBefore != null && report.pHAfter != null ? ['pH', `${ph(report.pHBefore)} → ${ph(report.pHAfter)}`] : ['pH', null]]} />
    </div>
  )
}

/** Live observations of one container. The same calculated state drives the 3D view. */
export function Observation({ id }) {
  const run = useLab((s) => s.run), history = useLab((s) => s.temps[id])
  const o = observe(run.world, id, run.ds)
  if (!o) return null
  const hidden = hidesComposition(run, id)
  return (
    <div className='space-y-2.5 text-sm'>
      <div className='flex items-center gap-2'><span className='h-8 w-8 shrink-0 rounded-md border' style={{ background: o.volumeMl > 0 ? tint(o.color.hex, o.color.colorless ? 0.3 : Math.min(0.94, 0.35 + 0.6 * o.color.strength)) : '#fff' }} aria-hidden='true' /><div><p className='font-medium first-letter:uppercase'>{o.summary}</p><p className='text-xs text-muted-foreground'>{o.status}</p></div></div>
      <Facts rows={[
        ['Volume', `${o.volumeMl.toFixed(2)} mL of ${run.world.vessels[id].capacityMl} mL`], ['Temperature', `${o.tempC.toFixed(1)} °C`], ['pH (meter)', o.meterPh != null ? ph(o.meterPh) : null], ['Colour', o.volumeMl > 0 ? o.color.name : null], ['Boiling point now', o.boilingPoint && `${o.boilingPoint.toFixed(1)} °C`],
        ['Gas released', o.gases.length ? o.gases.map((g) => `${g.label} ${g.volumeMl.toFixed(1)} mL`).join(', ') : null], ['Gas test', o.gases.length ? o.gases.map((g) => `${g.name}: ${g.test}`).join('; ') : null], ['Solid', hidden ? null : o.solids.map((s) => `${s.label} ${num(s.grams)} g`).join(', ')],
        ['Separate layer', o.layers.map((l) => l.name).join(', ')], ['Elapsed time', clock(run.world.time)],
      ].map(([k, v]) => [k, v || null])} />
      {o.ongoing.map((r) => <p key={r.id} className='rounded-md bg-accent p-2'><b>{r.name}</b> in progress<br />{r.equation}</p>)}
      {hidden ? <p className='text-muted-foreground'>The composition is hidden because this container holds an unknown sample.</p> : o.composition.length > 0 && (
        <details><summary className='cursor-pointer font-medium'>Composition at equilibrium</summary><table className='mt-1 w-full text-xs'><thead><tr className='text-left text-muted-foreground'><th scope='col'>Species</th><th scope='col' className='text-right'>mol/L</th><th scope='col' className='text-right'>mmol</th></tr></thead><tbody>{o.composition.map((c) => <tr key={c.label}><td>{c.label}</td><td className='text-right'>{num(c.conc)}</td><td className='text-right'>{num(c.mol * 1000)}</td></tr>)}</tbody></table></details>
      )}
      {history?.length > 1 && <div><p className='font-medium'>Temperature against time</p><Graph points={history.map(([x, y]) => ({ x, y }))} xLabel='Time (s)' yLabel='Temperature (°C)' height={170} dots={false} /></div>}
    </div>
  )
}

export function EquipmentPicker({ onAdded }) {
  const dispatch = useLab((s) => s.dispatch)
  const [type, setType] = useState('beaker100')
  const add = () => {
    const w = useLab.getState().run.world
    const station = type === 'burette' && !w.stations.burette.vesselId ? 'burette' : undefined
    const r = dispatch({ type: 'addVessel', vesselType: type, ...(station ? { station } : {}) })
    if (r) onAdded({ kind: 'vessel', id: r.vesselId })
  }
  return <span className='flex'><select aria-label='Glassware' className='h-9 max-w-44 rounded-l-md border border-input bg-white px-2 text-sm' value={type} onChange={(e) => setType(e.target.value)}>{Object.entries(VESSELS).map(([k, v]) => <option key={k} value={k}>{v.name}</option>)}</select><button type='button' onClick={add} className='h-9 rounded-r-md bg-primary px-3 text-sm font-medium text-primary-foreground'>Add</button></span>
}

export function Notice() {
  const notice = useLab((s) => s.notice), dismiss = useLab((s) => s.dismiss), dispatch = useLab((s) => s.dispatch)
  if (!notice) return null
  const TITLE = { blocked: 'Unsafe: stopped', unsupported: 'Outside the validated model', safety: 'Protection first' }
  return (
    <div role='alert' className='absolute inset-x-3 top-3 z-20 mx-auto flex max-w-xl items-start gap-2 rounded-md border border-amber-400 bg-amber-50 p-3 text-sm text-amber-950 shadow-md'>
      <AlertTriangle className='mt-0.5 h-4 w-4 shrink-0' /><p className='flex-1'>{TITLE[notice.level] && <b>{TITLE[notice.level]}. </b>}{notice.message}</p>
      {notice.level === 'safety' && <button type='button' className='font-semibold underline' onClick={() => dispatch({ type: 'putOnSafety' })}>Put them on</button>}
      <button type='button' className='font-semibold' onClick={dismiss}>Close</button>
    </div>
  )
}
