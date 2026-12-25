/** Experiment browser for one subject: categories, search and experiment cards. */
import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, Atom, FlaskConical, Search } from 'lucide-react'
import type { Subject } from './registry'
import { useAuthStore } from '@/stores/auth-store'
import { DEFINITIONS, SUBJECT_LIST } from './registry'
import { scienceApi, type SimSetting } from './api'

const MODEL: Record<string, string> = { exact: 'Exact model', numerical: 'Numerical model', empirical: 'Measured data', conceptual: 'Educational model' }

export function useSimSettings() {
  const [settings, setSettings] = useState<Record<string, SimSetting> | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    scienceApi.settings().then((s) => live && setSettings(s)).catch((e) => {
      // Availability is an owner override on top of the catalogue: if it cannot be read, every
      // catalogue experiment stays visible (the documented default) and the reason is shown.
      if (live) { setSettings({}); setError(e?.message || 'Could not load experiment availability') }
    })
    return () => { live = false }
  }, [])
  return { settings, error }
}

export function canPreview(role?: string | null) {
  return Boolean(role) && !/student/i.test(String(role))
}

export default function ScienceCatalog({ subject, onOpen, onSubject, onBack, category: initialCategory }: { subject: Subject; onOpen: (id: string) => void; onSubject: (s: Subject) => void; onBack?: () => void; category?: string }) {
  const [q, setQ] = useState('')
  const [category, setCategory] = useState(initialCategory ?? 'all')
  const { settings, error } = useSimSettings()
  const role = useAuthStore((s) => s.auth.user?.role)
  const preview = canPreview(role)
  const meta = SUBJECT_LIST.find((s) => s.id === subject)!
  useEffect(() => { setCategory(initialCategory ?? 'all') }, [subject, initialCategory])

  const list = useMemo(() => DEFINITIONS.filter((d) => d.subject === subject)
    .filter((d) => preview || settings?.[d.id]?.isActive !== false)
    .filter((d) => category === 'all' || d.category === category)
    .filter((d) => !q.trim() || `${d.title} ${d.summary} ${d.covers.join(' ')}`.toLowerCase().includes(q.trim().toLowerCase())), [subject, settings, category, q, preview])
  const counts = useMemo(() => Object.fromEntries(meta.categories.map((c) => [c.id, DEFINITIONS.filter((d) => d.subject === subject && d.category === c.id && (preview || settings?.[d.id]?.isActive !== false)).length])), [meta, subject, settings, preview])

  return (
    <div className='flex h-full min-h-0 flex-col bg-slate-50'>
      <header className='flex flex-wrap items-center gap-3 border-b border-slate-200 bg-white px-4 py-3'>
        {onBack && <button type='button' onClick={onBack} className='inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100'><ArrowLeft className='h-4 w-4' />Back to lab</button>}
        <div className='flex-1'>
          <h1 className='text-lg font-semibold text-slate-900'>{subject === 'mathematics' ? 'Mathematics Virtual Laboratory' : `${meta.name} 3D Experiments`}</h1>
          <p className='text-xs text-slate-500'>{subject === 'mathematics'
            ? 'Interactive 3D models driven by the mathematics itself: change a value and the geometry, distribution or queue responds.'
            : 'Interactive simulations calculated from scientific laws and reference data. No tests or scores — explore freely.'}</p>
        </div>
        {subject !== 'mathematics' && <div className='flex rounded-lg bg-slate-100 p-0.5'>
          {SUBJECT_LIST.filter((s) => s.id === 'chemistry' || subject === 'physics').map((s) => <button key={s.id} type='button' onClick={() => onSubject(s.id)} className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-xs font-medium ${s.id === subject ? 'bg-white text-teal-700 shadow-sm' : 'text-slate-600'}`}>{s.id === 'chemistry' ? <FlaskConical className='h-3.5 w-3.5' /> : <Atom className='h-3.5 w-3.5' />}{s.name}</button>)}
        </div>}
        <label className='relative'>
          <Search className='absolute top-2 left-2 h-4 w-4 text-slate-400' />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder='Search experiments or topics' className='w-64 rounded-md border border-slate-200 py-1.5 pr-2 pl-8 text-sm focus:border-teal-500 focus:outline-none' />
        </label>
      </header>
      <div className='grid min-h-0 flex-1 md:grid-cols-[230px_1fr]'>
        <nav aria-label='Categories' className='overflow-y-auto border-r border-slate-200 bg-white p-2'>
          <button type='button' onClick={() => setCategory('all')} className={`flex w-full justify-between rounded-md px-3 py-2 text-left text-sm ${category === 'all' ? 'bg-teal-50 font-medium text-teal-800' : 'text-slate-700 hover:bg-slate-50'}`}>All experiments<span className='text-xs text-slate-400'>{Object.values(counts).reduce((a, b) => a + b, 0)}</span></button>
          {meta.categories.map((c) => (
            <button key={c.id} type='button' disabled={!counts[c.id]} onClick={() => setCategory(c.id)} title={c.description}
              className={`flex w-full justify-between rounded-md px-3 py-2 text-left text-sm disabled:opacity-40 ${category === c.id ? 'bg-teal-50 font-medium text-teal-800' : 'text-slate-700 hover:bg-slate-50'}`}>{c.name}<span className='text-xs text-slate-400'>{counts[c.id] || 0}</span></button>
          ))}
        </nav>
        <main className='overflow-y-auto p-4'>
          {error && <p className='mb-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900'>Experiment availability could not be loaded ({error}); showing the full catalogue.</p>}
          {list.length === 0 ? <p className='p-8 text-center text-sm text-slate-500'>No experiments match.</p> : (
            <ul className='grid gap-3 sm:grid-cols-2 xl:grid-cols-3'>
              {list.map((d) => {
                const inactive = settings?.[d.id]?.isActive === false
                return (
                  <li key={d.id}>
                    <button type='button' onClick={() => onOpen(d.id)} className='flex h-full w-full flex-col gap-2 rounded-xl border border-slate-200 bg-white p-4 text-left shadow-xs transition hover:-translate-y-0.5 hover:border-teal-400 hover:shadow-md'>
                      <div className='flex items-center gap-2 text-[10px] font-semibold tracking-wide text-slate-500 uppercase'>
                        <span>{meta.categories.find((c) => c.id === d.category)?.name}</span>
                        <span className='ml-auto rounded border border-slate-200 px-1.5 py-0.5 normal-case'>{MODEL[d.modelType]}</span>
                        {inactive && <span className='rounded bg-amber-100 px-1.5 py-0.5 text-amber-800 normal-case'>Inactive · preview</span>}
                      </div>
                      <h2 className='text-sm font-semibold text-slate-900'>{d.title}</h2>
                      <p className='line-clamp-3 text-xs text-slate-600'>{settings?.[d.id]?.description || d.summary}</p>
                      {subject === 'mathematics' && d.instructions.length > 0 && (
                        <div className='rounded-lg bg-slate-50 p-2.5 text-xs text-slate-600'>
                          <p className='mb-1 font-semibold text-slate-800'>Tasks ({d.instructions.length})</p>
                          <ol className='list-decimal space-y-0.5 pl-4'>{d.instructions.map((task) => <li key={task}>{task}</li>)}</ol>
                        </div>
                      )}
                      <ul className='mt-auto flex flex-wrap gap-1'>{d.covers.slice(0, 5).map((c) => <li key={c} className='rounded-full bg-slate-100 px-2 py-0.5 text-[10px] text-slate-600'>{c}</li>)}{d.covers.length > 5 && <li className='text-[10px] text-slate-400'>+{d.covers.length - 5} more</li>}</ul>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </main>
      </div>
    </div>
  )
}
