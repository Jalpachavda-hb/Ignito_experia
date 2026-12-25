import { useState } from 'react'
import { ArrowLeft, Printer, Trash2 } from 'lucide-react'
import { chemistryApi } from '../api'
import { ExperimentGraph, Failed, Loading, Page, clock, dateTime, num, ph, useLoad } from '../ui'

const Table = ({ head, children }) => <div className='overflow-x-auto rounded-lg border bg-white'><table className='w-full text-sm'><thead className='bg-muted text-left'><tr>{head.map((h) => <th key={h} scope='col' className='px-3 py-2 font-medium whitespace-nowrap'>{h}</th>)}</tr></thead><tbody className='divide-y'>{children}</tbody></table></div>
const Cell = ({ children, className = '' }) => <td className={`px-3 py-2 align-top ${className}`}>{children}</td>
const link = 'font-medium text-primary underline-offset-2 hover:underline'
export const STATUS = { IN_PROGRESS: 'In progress', SUBMITTED: 'Submitted', REVIEWED: 'Reviewed' }
const Empty = ({ children }) => <p className='rounded-lg border border-dashed bg-white p-8 text-center text-sm text-muted-foreground'>{children}</p>
export { Table, Cell }

/** mode "all" lists every attempt; "reports" only submitted ones. */
export function Attempts({ mode, onContinue, onReport, onBrowse }) {
  const { data, error, reload } = useLoad(chemistryApi.attempts, mode)
  const reports = mode === 'reports'
  return (
    <Page title={reports ? 'Experiment reports' : 'My experiments'} intro={reports ? 'Open a report to read it, print it or save it as PDF.' : 'Everything you have started, newest first.'}>
      {error ? <Failed onRetry={reload}>{error}</Failed> : !data ? <Loading /> : (() => {
        const list = reports ? data.filter((a) => a.status !== 'IN_PROGRESS') : data
        if (!list.length) return <Empty>{reports ? 'You have not submitted an experiment yet.' : 'You have not started an experiment yet.'} <button type='button' className={link} onClick={onBrowse}>Browse the experiment library</button></Empty>
        return (
          <Table head={['Experiment', 'Status', 'Score', reports ? 'Submitted' : 'Last worked on', '']}>
            {list.map((a) => (
              <tr key={a.id}>
                <Cell className='font-medium'>{a.number}. {a.title}</Cell><Cell>{STATUS[a.status]}</Cell>
                <Cell>{a.status === 'IN_PROGRESS' ? '–' : a.facultyScore != null ? `${Number(a.facultyScore)}% (reviewed)` : `${Number(a.score)}%`}</Cell>
                <Cell className='whitespace-nowrap'>{dateTime(reports ? a.submittedAt : a.updatedAt)}</Cell>
                <Cell className='text-right whitespace-nowrap'>{a.status === 'IN_PROGRESS' ? <button type='button' className={link} onClick={() => onContinue(a.experimentId)}>Continue</button> : <button type='button' className={link} onClick={() => onReport(a.id)}>Open report</button>}</Cell>
              </tr>
            ))}
          </Table>
        )
      })()}
    </Page>
  )
}

export function Saved({ onOpen, onContinue }) {
  const { data, error, reload } = useLoad(() => Promise.all([chemistryApi.saved(), chemistryApi.attempts()]))
  const [failure, setFailure] = useState(null)
  const remove = async (s) => {
    if (!window.confirm(`Delete the saved workspace "${s.name}"?`)) return
    try { await chemistryApi.deleteSaved(s.id); setFailure(null); reload() } catch (e) { setFailure(e.message) }
  }
  if (error) return <Failed onRetry={reload}>{error}</Failed>
  if (!data) return <Loading />
  const open = data[1].filter((a) => a.status === 'IN_PROGRESS')
  return (
    <Page title='Saved experiments' intro='Guided experiments are saved as you work. Free workspaces are kept when you save them with a name.'>
      {failure && <Failed>{failure}</Failed>}
      <h2 className='font-semibold'>Experiments in progress</h2>
      {!open.length ? <Empty>No experiment is in progress.</Empty> : <Table head={['Experiment', 'Last saved', '']}>{open.map((a) => <tr key={a.id}><Cell className='font-medium'>{a.number}. {a.title}</Cell><Cell>{dateTime(a.updatedAt)}</Cell><Cell className='text-right'><button type='button' className={link} onClick={() => onContinue(a.experimentId)}>Continue</button></Cell></tr>)}</Table>}
      <h2 className='font-semibold'>Saved workspaces</h2>
      {!data[0].length ? <Empty>No workspace is saved. Use Save in the free workspace.</Empty> : (
        <Table head={['Name', 'Saved', '']}>{data[0].map((s) => (
          <tr key={s.id}><Cell className='font-medium'>{s.name}</Cell><Cell>{dateTime(s.updatedAt)}</Cell>
            <Cell className='text-right whitespace-nowrap'><button type='button' className={link} onClick={() => onOpen(s.id)}>Open</button><button type='button' className='ml-3 align-middle text-red-700' aria-label={`Delete ${s.name}`} onClick={() => remove(s)}><Trash2 className='h-4 w-4' /></button></Cell></tr>
        ))}</Table>
      )}
    </Page>
  )
}

const Section = ({ title, children }) => <section className='space-y-1.5'><h2 className='border-b pb-1 text-lg font-semibold'>{title}</h2>{children}</section>
const Verdict = ({ ok }) => <span className={ok ? 'text-emerald-800' : 'text-red-800'}>{ok ? '✓ Correct' : '✗ Not correct'}</span>
const pct = (x) => `${Math.round(x * 100)}%`

/** Complete laboratory report, laid out for screen and paper. */
export function ReportBody({ report: r }) {
  const e = r.experiment
  const show = (v) => (typeof v === 'number' ? num(v, 4) : v ?? '–')
  return (
    <article className='chem-print space-y-5 rounded-lg border bg-white p-6 text-sm leading-relaxed'>
      <header className='flex flex-wrap items-start justify-between gap-4'>
        <div><p className='text-muted-foreground'>Chemistry Virtual Laboratory · laboratory report</p><h1 className='text-2xl font-bold'>{e.number}. {e.title}</h1></div>
        <div className='text-right'><p className='text-3xl font-bold'>{r.facultyScore ?? r.score}%</p><p className='text-muted-foreground'>{r.facultyScore != null ? `Faculty score (automatic ${r.score}%)` : 'Automatic score'}</p></div>
      </header>
      <dl className='grid gap-x-8 gap-y-1 sm:grid-cols-2'>
        {[['Student', r.student?.name], ['Student number', r.student?.number], ['Submitted', dateTime(r.submittedAt)], ['Completion time', r.durationSeconds != null && clock(r.durationSeconds)], ['Laboratory time simulated', clock(r.simulatedSeconds)], ['Procedure steps completed', `${r.stepsDone} of ${r.stepsTotal}`], ['Steps shown by the assistant', r.assistedActions ? `${r.assistedActions} actions` : 'none'], ['Level', e.level]].filter(([, v]) => v).map(([k, v]) => <div key={k} className='flex justify-between gap-3 border-b border-dashed py-0.5'><dt className='text-muted-foreground'>{k}</dt><dd className='text-right font-medium'>{v}</dd></div>)}
      </dl>
      {r.feedback && <Section title='Faculty feedback'><p className='whitespace-pre-wrap'>{r.feedback}</p></Section>}
      <Section title='Objective'><p>{e.objective}</p></Section>
      <Section title='Chemicals and equipment'><p><b>Chemicals:</b> {r.chemicals.map((c) => `${c.name}${c.formula ? ` (${c.formula})` : ''}`).join(', ') || 'none'}</p><p><b>Equipment:</b> {r.equipment.join(', ') || 'none'}</p></Section>
      <Section title='Procedure'><ol className='list-decimal space-y-1 pl-5'>{r.procedure.map((s, i) => <li key={i}>{s.text} <span className={s.done ? 'text-emerald-800' : 'text-red-800'}>({s.done ? 'done' : 'not completed'})</span></li>)}</ol></Section>
      <Section title={e.table?.title || 'Observations'}>
        <Readings readings={r.readings} />
        {r.notes?.length > 0 && <ul className='list-disc space-y-0.5 pl-5'>{r.notes.map((n) => <li key={n.id}>[{clock(n.t)}] {n.note}</li>)}</ul>}
      </Section>
      {r.reactions.length > 0 && <Section title='Chemical equations'><ul className='space-y-1'>{[...new Map(r.reactions.map((x) => [x.equation, x])).values()].map((x) => <li key={x.equation}><b>{x.name}:</b> {x.equation}</li>)}</ul></Section>}
      {r.graph?.points?.length > 0 && <Section title={r.graph.title}><ExperimentGraph graph={r.graph} height={280} /></Section>}
      {r.calculations.length > 0 && (
        <Section title='Calculations'>
          {e.equations?.length > 0 && <p className='text-muted-foreground'>{e.equations.join('   ·   ')}</p>}
          <Table head={['Quantity', 'Your answer', 'Expected from your data', 'Error', 'Result']}>{r.calculations.map((c) => <tr key={c.id}><Cell>{c.prompt}</Cell><Cell>{show(c.given)} {c.given != null && c.unit}</Cell><Cell>{c.evaluated ? `${show(c.expected)} ${c.unit}` : 'data not recorded'}</Cell><Cell>{c.errorPct != null ? `${c.errorPct.toFixed(1)}%` : '–'}</Cell><Cell className='whitespace-nowrap'><Verdict ok={c.correct} /></Cell></tr>)}</Table>
        </Section>
      )}
      {r.unknowns.length > 0 && <Section title='Unknown samples'><ul>{r.unknowns.map((u) => <li key={u.name}>{u.name}: {u.identity}{u.concentration != null ? `, ${u.concentration} mol/L` : ''}</li>)}</ul></Section>}
      <Section title='Expected result'><p>{e.expected}</p></Section>
      <Section title='Conclusion'><p className='whitespace-pre-wrap'>{r.conclusion}</p></Section>
      <Section title='Assessment questions'><ol className='list-decimal space-y-2 pl-5'>{r.quiz.map((q) => <li key={q.index}><p className='font-medium'>{q.question}</p><p>{q.given ?? 'No answer'} · <Verdict ok={q.correct} /></p>{!q.correct && <p>Correct answer: {q.correctAnswer}</p>}<p className='text-muted-foreground'>{q.why}</p></li>)}</ol></Section>
      <Section title='Score'><p>Calculations {pct(r.parts.calculations)} (weight {r.weights.calculations}), assessment {pct(r.parts.quiz)} (weight {r.weights.quiz}), procedure {pct(r.parts.steps)} (weight {r.weights.steps}).</p></Section>
      {e.references?.length > 0 && <Section title='References'><ul className='list-disc pl-5 text-muted-foreground'>{e.references.map((x) => <li key={x}>{x}</li>)}</ul></Section>}
      <p className='text-xs text-muted-foreground'>All values come from an educational simulation, recalculated on the server from the recorded operations. They are not measurements of real samples.</p>
    </article>
  )
}

export function Readings({ readings }) {
  const NAMES = { ph: 'pH meter', thermometer: 'Thermometer', conductivity: 'Conductivity', spectro: 'Spectrophotometer', scan: 'Spectrum', balance: 'Balance', volume: 'Volume', gas: 'Gas volume', observe: 'Observation', voltmeter: 'Voltmeter', flame: 'Flame test', melting: 'Melting range' }
  if (!readings.length) return <p className='text-muted-foreground'>No reading was recorded.</p>
  return (
    <Table head={['Time', 'Instrument', 'Sample', 'Reading', 'Details']}>{readings.map((x, i) => (
      <tr key={i}><Cell className='tabular-nums'>{clock(x.t)}</Cell><Cell className='whitespace-nowrap'>{NAMES[x.instrument] || x.instrument}</Cell><Cell>{x.label}</Cell>
        <Cell className='tabular-nums'>{x.value != null ? `${x.saturated ? '> ' : ''}${x.instrument === 'ph' ? ph(x.value) : x.value} ${x.unit === 'pH' ? '' : x.unit}` : x.text}</Cell>
        <Cell>{[x.value != null && x.text, x.meta?.wavelength && `${x.meta.wavelength} nm`, x.meta?.titrantMl > 0 && `${x.meta.titrantMl} mL titrant`, x.meta?.calibrated === false && 'meter not calibrated'].filter(Boolean).join(', ')}</Cell></tr>
    ))}</Table>
  )
}

export function StudentReport({ id, onBack }) {
  const { data, error, reload } = useLoad(() => chemistryApi.report(id), id)
  return (
    <div className='mx-auto w-full max-w-5xl space-y-4 p-4 sm:p-6'>
      <div className='chem-noprint flex justify-between'>
        <button type='button' onClick={onBack} className='flex items-center gap-1.5 text-sm font-medium hover:underline'><ArrowLeft className='h-4 w-4' />All reports</button>
        {data && <button type='button' onClick={() => window.print()} className='flex items-center gap-2 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:opacity-90'><Printer className='h-4 w-4' />Print or save as PDF</button>}
      </div>
      {error ? <Failed onRetry={reload}>{error}</Failed> : data ? <ReportBody report={data} /> : <Loading>Opening the report…</Loading>}
    </div>
  )
}
