import { useState } from 'react'
import { Check, Circle, Eye } from 'lucide-react'
import { graphData } from '@chemistry/engine/ExperimentResultEngine.js'
import { REFERENCES } from '@chemistry/data/references.js'
import { chemistryApi } from '../api'
import { useLab } from '../store'
import { Accuracy, ExperimentGraph, Field, Graph, Panel, clock, field } from '../ui'
import { Readings } from './Records'
import { primary, secondary } from './forms'

/** Procedure with live progress. "Show me" performs a step and is recorded as assisted. */
export function Guide() {
  const run = useLab((s) => s.run), busy = useLab((s) => s.busy), showStep = useLab((s) => s.showStep)
  const { experiment: e, done } = run
  const next = done.indexOf(false)
  return (
    <div className='space-y-3 text-sm'>
      <div className='flex items-center justify-between'><h2 className='font-semibold'>Procedure</h2><span className='text-muted-foreground'>{done.filter(Boolean).length} of {done.length} done</span></div>
      <ol className='space-y-2'>
        {e.steps.map((s, i) => (
          <li key={i} className={`rounded-md border p-2.5 ${i === next ? 'border-primary bg-accent' : 'bg-white'}`} aria-current={i === next ? 'step' : undefined}>
            <div className='flex gap-2'>{done[i] ? <Check className='mt-0.5 h-4 w-4 shrink-0 text-emerald-700' aria-label='Done' /> : <Circle className='mt-0.5 h-4 w-4 shrink-0 text-muted-foreground' aria-label='To do' />}<p>{i + 1}. {s.text}</p></div>
            {i === next && s.do?.length > 0 && <button type='button' disabled={Boolean(busy)} onClick={() => showStep(i)} className={`${secondary} mt-2 ml-6 flex items-center gap-1.5`}><Eye className='h-3.5 w-3.5' />Show me</button>}
          </li>
        ))}
      </ol>
      <div className='rounded-md border border-amber-300 bg-amber-50 p-2.5 text-amber-950'><p className='font-semibold'>Safety</p><ul className='list-disc pl-4'>{e.safety.map((s) => <li key={s}>{s}</li>)}</ul></div>
    </div>
  )
}

export function Background() {
  const { experiment: e, ds } = useLab((s) => s.run)
  return (
    <div className='mx-auto grid w-full max-w-5xl gap-4 p-4 md:grid-cols-2'>
      <Panel title='Objective' className='md:col-span-2' action={<Accuracy level={e.accuracy} />}><p className='text-sm'>{e.objective}</p></Panel>
      <Panel title='Theory' className='md:col-span-2'><div className='space-y-2 text-sm leading-relaxed'>{e.theory.map((t) => <p key={t}>{t}</p>)}</div>{e.equations?.length > 0 && <ul className='mt-3 space-y-1 rounded-md bg-muted p-3'>{e.equations.map((q) => <li key={q}>{q}</li>)}</ul>}</Panel>
      <Panel title='Chemicals'><ul className='space-y-1 text-sm'>{e.chemicals.map((id) => <li key={id}>{ds.chemicalById[id]?.name || id} {ds.chemicalById[id]?.hazard && <span className='text-muted-foreground'>· {ds.chemicalById[id].hazard}</span>}</li>)}{!e.chemicals.length && <li>None</li>}</ul></Panel>
      <Panel title='Expected result'><p className='text-sm'>{e.expected}</p></Panel>
      {e.refs?.length > 0 && <Panel title='Sources' className='md:col-span-2'><ul className='list-disc pl-5 text-sm text-muted-foreground'>{e.refs.map((k) => REFERENCES[k]).filter(Boolean).map((r) => <li key={r}>{r}</li>)}</ul></Panel>}
    </div>
  )
}

function Notebook() {
  const attempt = useLab((s) => s.attempt), setNotes = useLab((s) => s.setNotes), run = useLab((s) => s.run)
  const [text, setText] = useState(''), [state, setState] = useState(null)
  const add = async (e) => {
    e.preventDefault()
    setState('saving')
    try { setNotes(await chemistryApi.addNote({ attemptId: attempt.id, note: text, simulationTime: run.world.time })); setText(''); setState(null) } catch (x) { setState(x.message) }
  }
  return (
    <Panel title='Notebook'>
      <ul className='mb-2 space-y-1 text-sm'>{attempt.notes.map((n) => <li key={n.id}><span className='text-muted-foreground tabular-nums'>{clock(n.t)}</span> {n.note}</li>)}</ul>
      <form onSubmit={add} className='flex gap-2'><input aria-label='Observation' required maxLength={1000} className={field} placeholder='Write what you observe' value={text} onChange={(e) => setText(e.target.value)} /><button disabled={state === 'saving'} className={secondary}>Add</button></form>
      {state && state !== 'saving' && <p role='alert' className='mt-1 text-sm text-red-800'>{state}</p>}
    </Panel>
  )
}

/** Recorded data, graph, and in an experiment the calculations, questions, conclusion and submission. */
export function Results({ onSubmitted }) {
  const run = useLab((s) => s.run), attempt = useLab((s) => s.attempt), answers = useLab((s) => s.answers), setAnswer = useLab((s) => s.setAnswer), submit = useLab((s) => s.submit), spectrum = useLab((s) => s.spectrum), busy = useLab((s) => s.busy)
  const [state, setState] = useState(null) // null | 'sending' | error text
  const { experiment: e, world, done } = run
  const graph = e.graph ? graphData(e, world) : null
  const send = async () => {
    const open = done.filter((d) => !d).length, blank = e.calculations.filter((c) => !String(answers.calculations[c.id] ?? '').trim()).length + e.questions.filter((_, i) => answers.quiz[i] == null).length
    const gaps = [open && `${open} procedure step${open > 1 ? 's are' : ' is'} not complete`, blank && `${blank} answer${blank > 1 ? 's are' : ' is'} missing`].filter(Boolean)
    if (!window.confirm(`${gaps.length ? `${gaps.join(' and ')}. ` : ''}Submit this experiment? You cannot change it afterwards.`)) return
    setState('sending')
    try { onSubmitted((await submit()).id) } catch (x) { setState(x.message || 'The report could not be submitted. Your work is kept; try again.') }
  }
  return (
    <div className='mx-auto w-full max-w-5xl space-y-4 p-4'>
      <Panel title={e.table?.title || 'Readings'}><Readings readings={world.readings} /></Panel>
      {spectrum && <Panel title={`Spectrum of ${spectrum.label}`}><Graph points={spectrum.rows.map((r) => ({ x: r.wavelength, y: r.absorbance }))} xLabel='Wavelength (nm)' yLabel='Absorbance' dots={false} /></Panel>}
      {graph && <Panel title={graph.title}><ExperimentGraph graph={graph} height={300} /></Panel>}
      {attempt && (
        <>
          <Notebook />
          {e.calculations.length > 0 && (
            <Panel title='Calculations'>
              {e.equations?.length > 0 && <p className='mb-3 rounded-md bg-muted p-2.5 text-sm'>{e.equations.join('   ·   ')}</p>}
              <div className='grid gap-3 md:grid-cols-2'>{e.calculations.map((c) => (
                <Field key={c.id} label={`${c.prompt}${c.unit ? ` (${c.unit})` : ''}`}>
                  {c.choices ? <select className={field} value={answers.calculations[c.id] ?? ''} onChange={(x) => setAnswer('calculations', c.id, x.target.value)}><option value=''>Choose…</option>{c.choices.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
                    : <input type='number' step='any' className={field} value={answers.calculations[c.id] ?? ''} onChange={(x) => setAnswer('calculations', c.id, x.target.value)} />}
                  {c.hint && <span className='block text-xs text-muted-foreground'>{c.hint}</span>}
                </Field>
              ))}</div>
            </Panel>
          )}
          <Panel title='Assessment questions'><div className='space-y-4'>{e.questions.map((q, i) => (
            <fieldset key={q.q} className='text-sm'><legend className='mb-1 font-medium'>{i + 1}. {q.q}</legend>{q.options.map((o, k) => <label key={o} className='flex items-center gap-2 py-0.5'><input type='radio' name={`q${i}`} checked={answers.quiz[i] === k} onChange={() => setAnswer('quiz', i, k)} />{o}</label>)}</fieldset>
          ))}</div></Panel>
          <Panel title='Conclusion'>
            <Field label={e.conclusion || 'What do your results show?'}><textarea rows={5} maxLength={4000} className={`${field} h-auto py-2`} value={answers.conclusion} onChange={(x) => setAnswer('conclusion', null, x.target.value)} /></Field>
            {state && state !== 'sending' && <p role='alert' className='mt-2 text-sm text-red-800'>{state}</p>}
            <button type='button' disabled={state === 'sending' || Boolean(busy) || !answers.conclusion.trim()} onClick={send} className={`${primary} mt-3`}>{state === 'sending' ? 'Checking and submitting…' : 'Submit experiment'}</button>
            {!answers.conclusion.trim() && <p className='mt-1 text-xs text-muted-foreground'>Write a conclusion to submit.</p>}
          </Panel>
        </>
      )}
    </div>
  )
}
