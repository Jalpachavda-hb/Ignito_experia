import { useEffect } from 'react'
import { Link, useNavigate, useSearch } from '@tanstack/react-router'
import { ArrowLeft, Atom, BookOpen, Boxes, ClipboardList, FileText, FlaskConical, FlaskRound, GraduationCap, Home as HomeIcon, Save } from 'lucide-react'
import { chemistryApi } from './api'
import { useLab } from './store'
import { Failed, Loading, Page, useLoad } from './ui'
import { Inventory } from './views/Inventory'
import { Learn } from './views/Learn'
import { ExperimentLibrary, ReactionLibrary } from './views/Libraries'
import { PeriodicTable } from './views/PeriodicTable'
import { Attempts, Saved, StudentReport } from './views/Records'
import Workspace from './views/Workspace'
import './chemistry.css'

const NAV = [
  ['home', 'Home', HomeIcon], ['periodic', 'Periodic Table', Atom], ['inventory', 'Chemical Inventory', Boxes], ['workspace', 'Laboratory Workspace', FlaskConical], ['experiments', 'Experiment Library', BookOpen],
  ['reactions', 'Reaction Library', FlaskRound], ['attempts', 'My Experiments', ClipboardList], ['saved', 'Saved Experiments', Save], ['reports', 'Experiment Reports', FileText], ['learn', 'Learning Resources', GraduationCap],
]
const ABOUT = {
  periodic: 'Explore all 118 elements and their atomic structure.', inventory: 'Properties, hazards and stock of every substance.', workspace: 'Mix, heat, measure and observe freely in 3D.', experiments: 'Guided experiments with calculations and a report.',
  reactions: 'Balanced equations, conditions and observations.', learn: 'Molecular models and the sources of the data.',
}

function Home({ go }) {
  const { data, error, reload } = useLoad(chemistryApi.attempts)
  const open = data?.filter((a) => a.status === 'IN_PROGRESS').slice(0, 3) || []
  const finished = data?.filter((a) => a.status !== 'IN_PROGRESS') || []
  return (
    <Page title='Chemistry Virtual Laboratory' intro='Everything you do here is calculated from published constants. Volumes, colours, pH and temperatures follow from your own operations.'>
      {error && <Failed onRetry={reload}>{error}</Failed>}
      {open.length > 0 && <section className='space-y-2'><h2 className='font-semibold'>Continue</h2><ul className='grid gap-3 md:grid-cols-3'>{open.map((a) => <li key={a.id}><button type='button' onClick={() => go({ view: 'workspace', experiment: a.experimentId })} className='w-full rounded-lg border border-primary bg-accent p-4 text-left hover:opacity-90'><b>{a.title}</b><span className='block text-sm text-muted-foreground'>Continue where you stopped</span></button></li>)}</ul></section>}
      {finished.length > 0 && <p className='text-sm'>{new Set(finished.map((a) => a.experimentId)).size} experiments completed. <button type='button' className='font-medium text-primary underline' onClick={() => go({ view: 'reports' })}>See your reports</button></p>}
      <ul className='grid gap-3 sm:grid-cols-2 lg:grid-cols-3'>{NAV.filter(([id]) => ABOUT[id]).map(([id, name, Icon]) => <li key={id}><button type='button' onClick={() => go({ view: id })} className='flex h-full w-full items-start gap-3 rounded-lg border bg-white p-4 text-left hover:border-primary'><Icon className='mt-0.5 h-5 w-5 shrink-0 text-primary' /><span><b>{name}</b><span className='block text-sm text-muted-foreground'>{ABOUT[id]}</span></span></button></li>)}</ul>
    </Page>
  )
}

export default function ChemistryLab() {
  const search = useSearch({ strict: false }), navigate = useNavigate()
  const ds = useLab((s) => s.ds), loadError = useLab((s) => s.loadError), loadScience = useLab((s) => s.loadScience)
  useEffect(() => { loadScience() }, [loadScience])
  // The laboratory opens on the periodic table.
  const view = NAV.some(([id]) => id === search.view) ? search.view : 'periodic'
  const go = (s) => navigate({ to: '/student/chemistry', search: s })
  const start = (experiment) => go({ view: 'workspace', experiment })
  const addToShelf = (c) => {
    const s = useLab.getState()
    if (s.tray.includes(c.id) || s.toggleTray(c.id)) s.setPick(c.id)
    go({ view: 'workspace' })
  }
  const body = () => {
    switch (view) {
      case 'home': return <Home go={go} />
      case 'inventory': return <Inventory onUse={(id) => addToShelf({ id })} />
      case 'workspace': return <Workspace key={search.experiment || search.saved || 'free'} experimentId={search.experiment} savedId={search.saved} onReport={(id) => go({ view: 'reports', report: id })} />
      case 'experiments': return <ExperimentLibrary onStart={start} />
      case 'reactions': return <ReactionLibrary onUse={() => go({ view: 'workspace' })} />
      case 'attempts': return <Attempts mode='all' onContinue={start} onReport={(id) => go({ view: 'reports', report: id })} onBrowse={() => go({ view: 'experiments' })} />
      case 'saved': return <Saved onOpen={(id) => go({ view: 'workspace', saved: String(id) })} onContinue={start} />
      case 'reports': return search.report ? <StudentReport id={search.report} onBack={() => go({ view: 'reports' })} /> : <Attempts mode='reports' onContinue={start} onReport={(id) => go({ view: 'reports', report: id })} onBrowse={() => go({ view: 'experiments' })} />
      case 'learn': return <Learn />
      default: return <Page wide title='Periodic table' intro='Select an element to see its structure, properties and reactions.' action={<button type='button' onClick={() => go({ view: 'workspace' })} className='flex items-center gap-2 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:opacity-90'><FlaskConical className='h-4 w-4' />Open the laboratory workspace</button>}><PeriodicTable initial={search.element} onAdd={addToShelf} /></Page>
    }
  }
  return (
    <div className='chem chem-shell'>
      <header className='chem-noprint flex items-center gap-2 border-b bg-white px-3'>
        <Link to='/student/my-labs' className='flex shrink-0 items-center gap-1.5 rounded-md px-2 py-2 text-sm font-medium hover:bg-accent'><ArrowLeft className='h-4 w-4' /><span className='hidden sm:inline'>My labs</span></Link>
        <nav aria-label='Chemistry laboratory' className='flex min-w-0 flex-1 overflow-x-auto'>
          {NAV.map(([id, name, Icon]) => <button key={id} type='button' aria-current={view === id ? 'page' : undefined} onClick={() => go({ view: id })} className='flex shrink-0 items-center gap-1.5 border-b-2 border-transparent px-2 py-3 text-[13px] whitespace-nowrap hover:text-primary aria-[current=page]:border-primary aria-[current=page]:font-semibold aria-[current=page]:text-primary'><Icon className='hidden h-4 w-4 min-[1700px]:block' aria-hidden='true' />{name}</button>)}
        </nav>
        <Link to='/student/science-lab' search={{ subject: 'chemistry' }} className='flex shrink-0 items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-[13px] font-semibold text-primary-foreground hover:opacity-90'><Atom className='h-4 w-4' aria-hidden='true' />3D Simulations</Link>
      </header>
      <main className={view === 'workspace' ? 'min-h-0 overflow-hidden' : 'overflow-y-auto bg-muted'}>
        {loadError ? <Failed onRetry={loadScience}>{loadError}</Failed> : !ds ? <Loading>Loading the laboratory data…</Loading> : body()}
      </main>
    </div>
  )
}
