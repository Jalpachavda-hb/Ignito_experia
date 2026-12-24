/** Faculty review of chemistry submissions, always limited to the signed-in university by the API. */
import { useState } from 'react'
import { ArrowLeft, Printer } from 'lucide-react'
import { Header } from '@/components/layout/header'
import { Main } from '@/components/layout/main'
import { chemistryApi } from './api'
import { Failed, Field, Loading, Panel, dateTime, field, fieldAuto, useLoad } from './ui'
import { Cell, ReportBody, STATUS, Table } from './views/Records'
import { primary, secondary } from './views/forms'
import './chemistry.css'

const score = (r) => (r.facultyScore != null ? `${Number(r.facultyScore)}%` : `${Number(r.score)}% (automatic)`)

function Review({ report, onSaved }) {
  const [value, setValue] = useState(String(report.facultyScore ?? report.score)), [feedback, setFeedback] = useState(report.feedback || ''), [state, setState] = useState(null)
  const save = async (e) => {
    e.preventDefault(); setState('saving')
    try { onSaved(await chemistryApi.faculty.review(report.id, { score: Number(value), feedback })); setState('saved') } catch (x) { setState(x.message) }
  }
  return (
    <Panel title='Review' className='chem-noprint'>
      <form onSubmit={save} className='space-y-3'>
        <Field label={`Score (automatic score ${report.score}%)`}><input required type='number' min='0' max='100' step='0.5' className={`${field} max-w-32`} value={value} onChange={(e) => setValue(e.target.value)} /></Field>
        <Field label='Feedback to the student'><textarea rows={4} maxLength={2000} className={`${field} h-auto py-2`} value={feedback} onChange={(e) => setFeedback(e.target.value)} /></Field>
        <div className='flex items-center gap-3'><button disabled={state === 'saving'} className={primary}>Save review</button>{state === 'saved' && <span role='status' className='text-sm text-emerald-800'>Review saved.</span>}{state && !['saving', 'saved'].includes(state) && <span role='alert' className='text-sm text-red-800'>{state}</span>}</div>
      </form>
    </Panel>
  )
}

function OneReport({ id, onBack }) {
  const [saved, setSaved] = useState(null)
  const { data, error, reload } = useLoad(() => chemistryApi.faculty.report(id), id)
  return (
    <div className='space-y-4'>
      <div className='chem-noprint flex justify-between'><button type='button' onClick={onBack} className='flex items-center gap-1.5 text-sm font-medium hover:underline'><ArrowLeft className='h-4 w-4' />All submissions</button><button type='button' onClick={() => window.print()} className={`${secondary} flex items-center gap-1.5`}><Printer className='h-4 w-4' />Print</button></div>
      {error ? <Failed onRetry={reload}>{error}</Failed> : !data ? <Loading /> : <><Review report={data} onSaved={setSaved} /><ReportBody report={saved || data} /></>}
    </div>
  )
}

function Submissions({ student, onClear, onOpen }) {
  const [status, setStatus] = useState(student ? '' : 'SUBMITTED')
  const { data, error, reload } = useLoad(() => chemistryApi.faculty.results({ status, userId: student?.userId }), `${status}${student?.userId || ''}`)
  return (
    <div className='space-y-3'>
      <div className='flex flex-wrap items-center gap-2'>
        <select aria-label='Status' className={fieldAuto} value={status} onChange={(e) => setStatus(e.target.value)}><option value='SUBMITTED'>Waiting for review</option><option value='REVIEWED'>Reviewed</option><option value=''>All submissions</option></select>
        {student && <button type='button' className={secondary} onClick={onClear}>Only {student.name} · show all students</button>}
      </div>
      {error ? <Failed onRetry={reload}>{error}</Failed> : !data ? <Loading /> : !data.length ? <p className='rounded-lg border border-dashed bg-white p-8 text-center text-sm text-muted-foreground'>No submission in this list.</p> : (
        <Table head={['Student', 'Experiment', 'Steps', 'Score', 'Status', 'Submitted', '']}>{data.map((r) => (
          <tr key={r.id}><Cell><b className='font-medium'>{r.studentName}</b>{r.studentNumber && <span className='block text-xs text-muted-foreground'>{r.studentNumber}</span>}</Cell><Cell>{r.title}</Cell><Cell>{r.stepsDone} of {r.stepsTotal}{r.assistedActions > 0 && <span className='block text-xs text-muted-foreground'>used “Show me”</span>}</Cell><Cell>{score(r)}</Cell><Cell>{STATUS[r.status]}</Cell><Cell className='whitespace-nowrap'>{dateTime(r.submittedAt)}</Cell><Cell><button type='button' className='font-medium text-primary hover:underline' onClick={() => onOpen(r.id)}>Open</button></Cell></tr>
        ))}</Table>
      )}
    </div>
  )
}

function Students({ onPick }) {
  const { data, error, reload } = useLoad(chemistryApi.faculty.students)
  if (error) return <Failed onRetry={reload}>{error}</Failed>
  if (!data) return <Loading />
  if (!data.length) return <p className='rounded-lg border border-dashed bg-white p-8 text-center text-sm text-muted-foreground'>No student is registered yet.</p>
  return (
    <Table head={['Student', 'Attempts', 'Experiments completed', 'Average score', 'Last activity', '']}>{data.map((s) => (
      <tr key={s.userId}><Cell><b className='font-medium'>{s.name}</b>{s.studentNumber && <span className='block text-xs text-muted-foreground'>{s.studentNumber}</span>}</Cell><Cell>{s.attempts}</Cell><Cell>{s.completed}</Cell><Cell>{s.averageScore != null ? `${Math.round(s.averageScore)}%` : '–'}</Cell><Cell>{dateTime(s.lastActivity)}</Cell><Cell>{s.completed > 0 && <button type='button' className='font-medium text-primary hover:underline' onClick={() => onPick(s)}>Submissions</button>}</Cell></tr>
    ))}</Table>
  )
}

function Overview() {
  const { data, error, reload } = useLoad(chemistryApi.faculty.summary)
  if (error) return <Failed onRetry={reload}>{error}</Failed>
  if (!data) return null
  return <dl className='grid grid-cols-2 gap-3 md:grid-cols-4'>{[['Active students', data.students], ['Submitted', data.submitted], ['Waiting for review', data.awaitingReview], ['Average score', data.averageScore != null ? `${Math.round(data.averageScore)}%` : '–']].map(([k, v]) => <div key={k} className='rounded-lg border bg-white p-4'><dt className='text-sm text-muted-foreground'>{k}</dt><dd className='text-2xl font-semibold'>{v}</dd></div>)}</dl>
}

export default function ChemistryReview() {
  const [tab, setTab] = useState('submissions'), [open, setOpen] = useState(null), [student, setStudent] = useState(null)
  return (
    <>
      <Header><h1 className='text-lg font-semibold'>Chemistry Lab Review</h1></Header>
      <Main className='bg-muted/40'>
        <div className='chem mx-auto max-w-6xl space-y-4 !bg-transparent'>
          {open ? <OneReport id={open} onBack={() => setOpen(null)} /> : (
            <>
              <Overview />
              <div role='tablist' className='flex border-b'>{[['submissions', 'Submissions'], ['students', 'Students']].map(([k, t]) => <button key={k} type='button' role='tab' aria-selected={tab === k} onClick={() => setTab(k)} className='border-b-2 border-transparent px-4 py-2 text-sm aria-selected:border-primary aria-selected:font-semibold aria-selected:text-primary'>{t}</button>)}</div>
              {tab === 'students' ? <Students onPick={(s) => { setStudent(s); setTab('submissions') }} /> : <Submissions key={student?.userId || 'all'} student={student} onClear={() => setStudent(null)} onOpen={setOpen} />}
            </>
          )}
        </div>
      </Main>
    </>
  )
}
