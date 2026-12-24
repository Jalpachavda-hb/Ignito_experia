import { cn } from '@/lib/utils'
import type { LabAccessType } from '../data/schema'

/** FREE (green) / PAID badge for the Owner lab listings. */
export function LabAccessBadge({ accessType, className }: { accessType?: LabAccessType | string; className?: string }) {
  const isFree = accessType === 'FREE'
  return (
    <span
      className={cn(
        'inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-bold tracking-wide',
        isFree
          ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
          : 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800/90 dark:text-slate-200 dark:border-slate-700',
        className
      )}
      title={isFree ? 'Free lab: students start it without tokens' : 'Paid lab: students need tokens'}
    >
      {isFree ? 'FREE' : 'PAID'}
    </span>
  )
}
