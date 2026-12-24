/**
 * Physics Lab page for a laboratory experiment backed by a browser simulation (metadata.simId).
 * The theory, procedure and apparatus come from the experiment record; the 3D simulator is the science-lab simulation,
 * opened in the experiment's mode.
 */
import { useState, type ReactNode } from 'react'
import { ArrowLeft } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import SciencePlayer from '@/features/science-lab/Player'
import type { PhysicsExperimentDetail } from '../types'

type Tab = 'overview' | 'theory' | 'procedure' | 'simulator' | 'apparatus'
const TABS: { key: Tab; label: string }[] = [
  { key: 'overview', label: 'Overview' },
  { key: 'theory', label: 'Theory' },
  { key: 'procedure', label: 'Procedure' },
  { key: 'simulator', label: '3D Simulator' },
  { key: 'apparatus', label: 'Apparatus' },
]

export function LabSimulationView({ experiment, onBack }: { experiment: PhysicsExperimentDetail; onBack: () => void }) {
  const [tab, setTab] = useState<Tab>('simulator')
  const simId = experiment.metadata?.simId ?? ''
  const mode = experiment.metadata?.simMode ?? undefined
  const t = experiment.theory
  const instruments = experiment.metadata?.instruments ?? experiment.config?.instruments ?? []
  return (
    <div className='flex h-full min-h-[640px] flex-col gap-3'>
      <div className='flex flex-wrap items-center gap-2'>
        <Button variant='ghost' size='sm' className='h-8 px-2 text-xs' onClick={onBack}><ArrowLeft className='mr-1 h-3.5 w-3.5' />Experiments</Button>
        <Badge variant='outline' className='text-[10px]' style={{ borderColor: experiment.accentColor, color: experiment.accentColor }}>{experiment.categoryName}</Badge>
        <Badge variant='outline' className='text-[10px]'>{experiment.difficulty}</Badge>
        <Badge variant='outline' className='text-[10px]'>{experiment.durationMinutes} min</Badge>
        <div className='ml-auto inline-flex rounded-lg border border-border bg-card p-0.5' role='tablist'>
          {TABS.map((x) => <button key={x.key} type='button' role='tab' aria-selected={tab === x.key} onClick={() => setTab(x.key)} className={`rounded-md px-3 py-1.5 text-xs font-semibold ${tab === x.key ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'}`}>{x.label}</button>)}
        </div>
      </div>

      {tab === 'simulator' ? (
        <div className='min-h-[600px] flex-1 overflow-hidden rounded-xl border border-border bg-white' style={{ height: 'calc(100vh - 190px)' }}>
          <SciencePlayer simId={simId} mode={mode} onBack={onBack} />
        </div>
      ) : (
        <div className='space-y-4 rounded-xl border border-border bg-card p-5 text-sm leading-relaxed text-foreground'>
          {tab === 'overview' && <>
            <p>{t?.introduction || experiment.summary}</p>
            {t?.objective && <Section title='Objective'><p>{t.objective}</p></Section>}
            {t?.physicalLaws?.length ? <Section title='Topics covered'><div className='flex flex-wrap gap-1.5'>{t.physicalLaws.map((l) => <Badge key={l} variant='secondary' className='text-[11px]'>{l}</Badge>)}</div></Section> : null}
          </>}
          {tab === 'theory' && <>
            <p>{t?.theoryText}</p>
            {experiment.equations.length > 0 && <Section title='Equations'>
              <table className='w-full text-xs'><tbody>{experiment.equations.map((e) => <tr key={e.label} className='border-b border-border/60'><td className='py-1.5 pr-3 font-semibold'>{e.label}</td><td className='py-1.5 font-mono'>{e.formula}</td></tr>)}</tbody></table>
            </Section>}
            {t?.modelCaveats && <Section title='Model and limitations'><p className='text-muted-foreground'>{t.modelCaveats}</p></Section>}
          </>}
          {tab === 'procedure' && <ol className='list-decimal space-y-2 pl-5'>{experiment.steps.map((s) => <li key={s.stepNumber}>{s.instruction}</li>)}</ol>}
          {tab === 'apparatus' && <>
            <ul className='list-disc space-y-1 pl-5'>{instruments.map((i) => <li key={i}>{i}</li>)}</ul>
            {t?.measurementInstructions && <Section title='Measurements'><p>{t.measurementInstructions}</p></Section>}
          </>}
        </div>
      )}
    </div>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <div><h3 className='mb-1.5 text-xs font-bold uppercase tracking-wide text-muted-foreground'>{title}</h3>{children}</div>
}
