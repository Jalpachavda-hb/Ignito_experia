/** Benches with their own apparatus: electrochemical cell, flame test, melting point and periodic table. */
import { useEffect, useState } from 'react'
import { ELECTRODES } from '@chemistry/data/species.js'
import { cellReady, cellVoltage, evaluateCell } from '@chemistry/engine/ElectrochemistryEngine.js'
import { Stage } from '../scene/Stage'
import { CellRig, FlameRig, MeltingRig } from '../scene/Rigs'
import { useLab } from '../store'
import { Facts, Field, Panel, field, num } from '../ui'
import { PeriodicTable } from './PeriodicTable'
import { primary, secondary } from './forms'

const Split = ({ scene, children }) => <div className='grid h-full min-h-0 lg:grid-cols-[minmax(0,1fr)_340px]'><div className='h-[45vh] min-h-72 lg:h-full'>{scene}</div><div className='space-y-3 overflow-y-auto border-l p-3'>{children}</div></div>
const LOADS = [['', 'Open circuit (voltmeter only)'], ['10', '10 Ω'], ['100', '100 Ω'], ['1000', '1000 Ω']]

function CellBench() {
  const { cell } = useLab((s) => s.run).world, dispatch = useLab((s) => s.dispatch)
  const set = (values) => dispatch({ type: 'setCell', ...values })
  const e = cell.left.inserted && cell.right.inserted ? evaluateCell(cell) : null
  const ready = cellReady(cell)
  const current = ready && cell.loadOhm ? Math.abs(cellVoltage(cell)) / cell.loadOhm : 0
  return (
    <Split scene={<Stage camera={[0, 2.8, 8]} target={[0, 1.6, 0]} label={`Electrochemical cell: ${cell.left.electrode} and ${cell.right.electrode} half-cells`}><CellRig cell={cell} result={e} /></Stage>}>
      {['left', 'right'].map((side) => (
        <Panel key={side} title={side === 'left' ? 'Left half-cell' : 'Right half-cell'}>
          <div className='grid grid-cols-2 gap-2'>
            <Field label='Electrode'><select className={field} value={cell[side].electrode} onChange={(x) => set({ [side]: { electrode: x.target.value } })}>{Object.values(ELECTRODES).map((m) => <option key={m.metal} value={m.metal}>{m.metal} in {m.ion}</option>)}</select></Field>
            <Concentration key={cell[side].conc} value={cell[side].conc} onSet={(conc) => set({ [side]: { conc } })} />
          </div>
          <button type='button' aria-pressed={cell[side].inserted} className={`${secondary} mt-2 w-full`} onClick={() => set({ [side]: { inserted: !cell[side].inserted } })}>{cell[side].inserted ? 'Take the electrode out' : 'Insert the electrode'}</button>
          <p className='mt-1.5 text-xs text-muted-foreground'>Electrode mass {cell[side].massG.toFixed(3)} g</p>
        </Panel>
      ))}
      <Panel title='Circuit'>
        <div className='flex flex-wrap gap-1.5'>
          <button type='button' aria-pressed={cell.saltBridge} className={secondary} onClick={() => set({ saltBridge: !cell.saltBridge })}>{cell.saltBridge ? 'Remove salt bridge' : 'Add salt bridge'}</button>
          <button type='button' aria-pressed={cell.wired} className={secondary} onClick={() => set({ wired: !cell.wired })}>{cell.wired ? 'Disconnect wires' : 'Connect voltmeter'}</button>
        </div>
        <Field label='Load' className='mt-2'><select className={field} value={cell.loadOhm ?? ''} onChange={(x) => set({ loadOhm: x.target.value ? Number(x.target.value) : null })}>{LOADS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></Field>
        <button type='button' className={`${primary} mt-3 w-full`} onClick={() => dispatch({ type: 'measure', instrument: 'voltmeter' })}>Record the voltage</button>
      </Panel>
      {ready && e && <Panel title='Cell analysis'><Facts rows={[['Voltage (right − left)', `${cellVoltage(cell).toFixed(3)} V`], ['Standard voltage', `${e.E0.toFixed(3)} V`], ['Anode', e.anode], ['Cathode', e.cathode], ['Electron flow', e.electronFlow], ['Reaction quotient Q', num(e.Q)], ['Current', current ? `${num(current * 1000)} mA` : 'none'], ['ΔG', `${e.dG.toFixed(1)} kJ/mol`]]} /><p className='mt-2 text-sm'>{e.halfReactions.anode}<br />{e.halfReactions.cathode}<br /><b>{e.equation}</b></p></Panel>}
    </Split>
  )
}
function Concentration({ value, onSet }) {
  const [text, setText] = useState(String(Number(value.toPrecision(4))))
  const send = () => { if (Number(text) !== Number(value.toPrecision(4))) onSet(Number(text)) }
  return <Field label='Ion (mol/L)'><input type='number' step='any' min='0.0001' max='2' className={field} value={text} onChange={(e) => setText(e.target.value)} onBlur={send} onKeyDown={(e) => { if (e.key === 'Enter') send() }} /></Field>
}

function FlameBench() {
  const run = useLab((s) => s.run), dispatch = useLab((s) => s.dispatch), fx = useLab((s) => s.fx)
  const [cleared, setCleared] = useState(0)
  const { flame } = run.world
  useEffect(() => { if (fx?.kind !== 'flame') return undefined; const t = setTimeout(() => setCleared(fx.id), 6000); return () => clearTimeout(t) }, [fx])
  const burning = fx?.kind === 'flame' && fx.id !== cleared
  const own = run.experiment.chemicals
  return (
    <Split scene={<Stage camera={[0, 2.2, 6]} target={[0, 1.4, 0]} label={burning ? `Flame colour: ${flame.colorName || 'no characteristic colour'}` : 'Burner with a clean loop'}><FlameRig flame={flame} burning={burning} /></Stage>}>
      <Panel title='Dip the loop in a sample'><div className='grid gap-1.5'>{own.map((id) => <button key={id} type='button' className={secondary} onClick={() => dispatch({ type: 'flameTest', chemicalId: id })}>{run.ds.chemicalById[id].name}</button>)}</div><p className='mt-2 text-xs text-muted-foreground'>The loop is cleaned in acid between samples.</p></Panel>
      {flame && <Panel title='Last observation'><Facts rows={[['Sample', flame.name], ['Flame colour', flame.colorName || 'none'], ['Emission lines', run.ds.chemicalById[flame.chemicalId]?.unknown ? null : flame.lines && `${flame.lines.join(', ')} nm`]]} /></Panel>}
    </Split>
  )
}

const RAMP_MS = 5000
function MeltingBench() {
  const run = useLab((s) => s.run), dispatch = useLab((s) => s.dispatch), fx = useLab((s) => s.fx)
  const own = run.experiment.chemicals
  const [chemicalId, setChemical] = useState(own[0]), [impurity, setImpurity] = useState('0')
  const [now, setNow] = useState(RAMP_MS)
  const { melting: m } = run.world
  useEffect(() => {
    if (fx?.kind !== 'melting') return undefined
    const t = setInterval(() => { const dt = performance.now() - fx.at; setNow(dt); if (dt > RAMP_MS) clearInterval(t) }, 60)
    return () => clearInterval(t)
  }, [fx])
  // The block is shown heating from 30 °C below the onset to 2 °C above the clear point.
  const from = m ? m.onsetC - 30 : 25, tempC = m ? from + (m.clearC + 2 - from) * Math.min(1, now / RAMP_MS) : 25
  const melted = m ? Math.max(0, Math.min(1, (tempC - m.onsetC) / Math.max(0.1, m.clearC - m.onsetC))) : 0
  const done = m && now >= RAMP_MS
  return (
    <Split scene={<Stage camera={[0, 2.4, 6.4]} target={[0, 1.6, 0]} label='Melting point apparatus'><MeltingRig tempC={tempC} melted={melted} /></Stage>}>
      <Panel title='Load a sample'>
        <Field label='Solid'><select className={field} value={chemicalId} onChange={(e) => setChemical(e.target.value)}>{own.map((id) => <option key={id} value={id}>{run.ds.chemicalById[id].name}</option>)}</select></Field>
        <Field label='Impurity mixed in' className='mt-2'><select className={field} value={impurity} onChange={(e) => setImpurity(e.target.value)}>{[['0', 'none (pure)'], ['0.02', '2 mol%'], ['0.05', '5 mol%'], ['0.1', '10 mol%']].map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></Field>
        <button type='button' className={`${primary} mt-3 w-full`} onClick={() => dispatch({ type: 'meltingPoint', chemicalId, impurity: Number(impurity) })}>Heat and record the range</button>
      </Panel>
      {m && <Panel title='Melting range'>{done ? <Facts rows={[['Sample', m.name], ['First liquid', `${m.onsetC.toFixed(1)} °C`], ['Last crystal melts', `${m.clearC.toFixed(1)} °C`], ['Range', `${(m.clearC - m.onsetC).toFixed(1)} °C`]]} /> : <p className='text-sm'>Heating: {tempC.toFixed(1)} °C{melted > 0 && ', the sample is melting'}</p>}</Panel>}
    </Split>
  )
}

function PeriodicBench() {
  const run = useLab((s) => s.run), dispatch = useLab((s) => s.dispatch)
  return <div className='h-full overflow-y-auto p-4'><PeriodicTable trendOf={run.experiment.trend} onOpen={(e) => { if (!run.world.events[`element:${e.symbol}`]) dispatch({ type: 'inspect', kind: 'element', id: e.symbol }) }} /></div>
}

export const SPECIAL = { cell: CellBench, flame: FlameBench, melting: MeltingBench, periodic: PeriodicBench }
