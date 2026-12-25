import { useState } from 'react'
import { AlertTriangle, ChevronDown, Clock, ListChecks, ArrowRight, Zap, Coins } from 'lucide-react'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Button } from '@/components/ui/button'
import { LabDetailsModal } from '@/components/lab-details/lab-details-modal'
import type { Lab } from '../types'
import { LabCatalogRibbon, LabLevelBadge } from './lab-catalog-badges'

interface Props {
  lab: Lab | null
  allLabs: Lab[]
  completedLabIds: Set<string>
  open: boolean
  onOpenChange: (open: boolean) => void
  onSelectLab: (labId: string) => void
  /** Start Lab through the dashboard's existing launch flow (same handler as the card button). */
  onStart?: (labId: string) => void
  /** Purchase tokens through the existing flow when the lab has no tokens. */
  onPurchase?: (labId: string) => void
  isStarting?: boolean
  hasActiveSession?: boolean
}

const labName = (labs: Lab[], id: string) => {
  const found = labs.find((l) => l.id === id)
  return found?.title || found?.name || id
}

const labIdOf = (lab: Lab) => String(lab.id || lab.labId || lab.LabId || lab.labCode || lab.LabCode || lab._id || '')

const tokensOf = (lab: Lab) => {
  for (const v of [lab.remainingTokens, lab.tokens, lab.availableTokens]) {
    if (v !== undefined && Number(v) > 0) return Number(v)
  }
  return 0
}

/**
 * Read More: Owner-managed lab details (description, formatted content, supporting material)
 * plus the catalog info (what you'll practise, recommended before, continue with, duration).
 */
export function LabDetailsDialog({ lab, allLabs, completedLabIds, open, onOpenChange, onSelectLab, onStart, onPurchase, isStarting, hasActiveSession }: Props) {
  const [showNotCovered, setShowNotCovered] = useState(false)
  if (!lab) return null

  const labId = labIdOf(lab)
  const topics = lab.topics || []
  const notCovered = lab.notCovered || []
  const prerequisites = lab.prerequisites || []
  const nextLabs = lab.nextLabs || []
  const missingPrereqs = prerequisites.filter((id) => !completedLabIds.has(id))
  const duration = lab.durationMinutes ?? lab.duration
  const tokens = tokensOf(lab)
  const isAwsConsole = lab.kind === 'aws-console'
  // Runs in the browser: free, and its description comes with the lab record.
  const isChemistry = lab.kind === 'chemistry-virtual'
  // FREE lab (Owner setting): no tokens, Start Lab directly.
  const isFree = Boolean(lab.isFree)

  const headerExtra = (
    <div className='flex flex-wrap items-center gap-2 pt-2'>
      <LabLevelBadge lab={lab} />
      <LabCatalogRibbon lab={lab} />
      {lab.category && <span className='text-xs font-semibold text-muted-foreground'>{lab.category}</span>}
      {isFree ? (
        <span className='rounded-full border border-emerald-600 bg-emerald-500 px-2 py-0.5 text-[11px] font-bold text-white'>FREE ACCESS • No Tokens Required</span>
      ) : isChemistry ? (
        <span className='rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-blue-700'>No tokens needed</span>
      ) : tokens > 0 ? (
        <span className='inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'>
          <Zap className='h-3 w-3 fill-emerald-500 text-emerald-600' /> {tokens} Tokens • {tokens} Mins Runtime
        </span>
      ) : (
        <span className='inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-700 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300'>
          <Coins className='h-3 w-3' /> Tokens Required
        </span>
      )}
      {duration ? (
        <span className='inline-flex items-center gap-1 text-xs text-muted-foreground'>
          <Clock className='h-3.5 w-3.5' /> {duration} minutes
        </span>
      ) : null}
    </div>
  )

  // Start Lab inside the modal uses exactly the card's handlers; nothing new is launched here.
  let actions = null
  if (!hasActiveSession && onStart && (tokens > 0 || isChemistry || isFree)) {
    actions = (
      <Button type='button' disabled={isStarting} onClick={() => { onOpenChange(false); onStart(labId) }}>
        {isStarting ? 'Starting...' : 'Start Lab'} <ArrowRight className='ml-1 h-4 w-4' />
      </Button>
    )
  } else if (!hasActiveSession && tokens === 0 && onPurchase && !isAwsConsole && !isChemistry && !isFree) {
    actions = (
      <Button type='button' variant='outline' onClick={() => { onOpenChange(false); onPurchase(labId) }}>
        <Coins className='mr-1 h-4 w-4' /> Purchase Tokens
      </Button>
    )
  }

  const hasCatalogInfo = Boolean(lab.levelNote || missingPrereqs.length || topics.length || notCovered.length || prerequisites.length || nextLabs.length)

  return (
    <LabDetailsModal
      labId={isAwsConsole || isChemistry ? null : labId}
      title={lab.title || lab.name || 'Lab'}
      subtitle={lab.subtitle || undefined}
      open={open}
      onOpenChange={onOpenChange}
      headerExtra={headerExtra}
      actions={actions}
    >
      {(isAwsConsole || isChemistry) && lab.description && <p className='text-sm text-muted-foreground'>{lab.description}</p>}
      {hasCatalogInfo && (
        <div className='space-y-5 text-sm'>
          {lab.levelNote && <p className='text-muted-foreground'>{lab.levelNote}</p>}

          {missingPrereqs.length > 0 && (
            <div className='flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200'>
              <AlertTriangle className='mt-0.5 h-4 w-4 shrink-0' />
              <p>
                We recommend finishing {missingPrereqs.map((id) => labName(allLabs, id)).join(', ')} first. You can
                still start this lab.
              </p>
            </div>
          )}

          {topics.length > 0 && (
            <section>
              <h3 className='mb-2 flex items-center gap-2 font-semibold'>
                <ListChecks className='h-4 w-4' /> What you'll practise
              </h3>
              <ul className='list-disc space-y-1 pl-5'>
                {topics.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </section>
          )}

          {notCovered.length > 0 && (
            <Collapsible open={showNotCovered} onOpenChange={setShowNotCovered}>
              <CollapsibleTrigger className='flex items-center gap-1 font-semibold'>
                Not included in this lab
                <ChevronDown className={`h-4 w-4 transition-transform ${showNotCovered ? 'rotate-180' : ''}`} />
              </CollapsibleTrigger>
              <CollapsibleContent>
                <ul className='mt-2 list-disc space-y-1 pl-5 text-muted-foreground'>
                  {notCovered.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
              </CollapsibleContent>
            </Collapsible>
          )}

          {prerequisites.length > 0 && (
            <section>
              <h3 className='mb-2 font-semibold'>Recommended before</h3>
              <div className='flex flex-wrap gap-2'>
                {prerequisites.map((id) => (
                  <button
                    key={id}
                    type='button'
                    onClick={() => onSelectLab(id)}
                    className='rounded-full border px-3 py-1 text-xs font-semibold hover:border-slate-400'
                  >
                    {completedLabIds.has(id) ? '✓ ' : ''}
                    {labName(allLabs, id)}
                  </button>
                ))}
              </div>
            </section>
          )}

          {nextLabs.length > 0 && (
            <section>
              <h3 className='mb-2 font-semibold'>Continue with</h3>
              <div className='flex flex-wrap gap-2'>
                {nextLabs.map((id) => (
                  <button
                    key={id}
                    type='button'
                    onClick={() => onSelectLab(id)}
                    className='inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-semibold hover:border-slate-400'
                  >
                    {labName(allLabs, id)} <ArrowRight className='h-3 w-3' />
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </LabDetailsModal>
  )
}
