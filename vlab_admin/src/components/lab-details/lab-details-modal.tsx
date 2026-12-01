import type { ReactNode } from 'react'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { LabDetailsBody } from './lab-details-body'

interface LabDetailsModalProps {
  /** null = no Owner details to load (e.g. AWS console labs, which are not in the owner catalog). */
  labId: string | null
  title: string
  subtitle?: string
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Dashboard-specific info under the title (price, tokens, badges). */
  headerExtra?: ReactNode
  /** Dashboard-specific content above the Owner details (e.g. the student catalog info). */
  children?: ReactNode
  /** Dashboard-specific actions (e.g. Start Lab, using the existing launch flow). */
  actions?: ReactNode
}

/** Read More modal shared by the student and tenant admin dashboards. */
export function LabDetailsModal({ labId, title, subtitle, open, onOpenChange, headerExtra, children, actions }: LabDetailsModalProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className='flex max-h-[90vh] w-[calc(100vw-2rem)] max-w-2xl flex-col gap-0 p-0'>
        <DialogHeader className='border-b px-6 pb-4 pt-6 text-left'>
          <DialogTitle className='pr-6 text-xl'>{title}</DialogTitle>
          {subtitle ? <DialogDescription>{subtitle}</DialogDescription> : <DialogDescription className='sr-only'>Lab details</DialogDescription>}
          {headerExtra}
        </DialogHeader>
        <div className='flex-1 space-y-5 overflow-y-auto px-6 py-5'>
          {children}
          {labId && <LabDetailsBody labId={labId} />}
        </div>
        <DialogFooter className='gap-2 border-t px-6 py-4 sm:gap-2'>
          <Button type='button' variant='outline' onClick={() => onOpenChange(false)}>Close</Button>
          {actions}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
