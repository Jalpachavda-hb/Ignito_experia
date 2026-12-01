import { useState } from 'react'
import { AlertCircle, Download, ExternalLink, FileText, Loader2, RotateCw } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { fetchLabDetailFileBlob } from '@/Utils/GetApiHandler'
import { SafeMarkdown } from './safe-markdown'
import { useLabDetails, type LabDetailFile } from './use-lab-details'

const formatSize = (bytes: number) => {
  if (!bytes) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

const viewableInBrowser = (mime: string) => /^(application\/pdf|image\/(png|jpeg)|text\/(plain|markdown))/i.test(mime)

function SupportingFileRow({ labId, file }: { labId: string; file: LabDetailFile }) {
  const [busy, setBusy] = useState<null | 'open' | 'download'>(null)

  const handle = async (mode: 'open' | 'download') => {
    if (busy) return
    // Opened synchronously so the browser does not block it as a pop-up after the download.
    const win = mode === 'open' ? window.open('', '_blank') : null
    setBusy(mode)
    try {
      const blob = await fetchLabDetailFileBlob(labId, file.id, { inline: mode === 'open' })
      const url = URL.createObjectURL(blob)
      if (win) {
        win.opener = null
        win.location.href = url
      } else {
        const a = document.createElement('a')
        a.href = url
        a.download = file.name
        document.body.appendChild(a)
        a.click()
        a.remove()
      }
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch (err) {
      win?.close()
      toast.error((err as Error)?.message || 'Could not open the file.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <li className='flex items-center gap-3 rounded-lg border border-border/70 px-3 py-2'>
      <FileText className='h-4 w-4 shrink-0 text-muted-foreground' />
      <div className='min-w-0 flex-1'>
        <p className='truncate text-sm font-medium' title={file.name}>{file.name}</p>
        {file.size ? <p className='text-[11px] text-muted-foreground'>{formatSize(file.size)}</p> : null}
      </div>
      {viewableInBrowser(file.mimeType) && (
        <Button type='button' variant='ghost' size='sm' className='h-8 px-2' disabled={busy !== null} onClick={() => handle('open')} aria-label={`Open ${file.name}`}>
          {busy === 'open' ? <Loader2 className='h-4 w-4 animate-spin' /> : <ExternalLink className='h-4 w-4' />}
        </Button>
      )}
      <Button type='button' variant='ghost' size='sm' className='h-8 px-2' disabled={busy !== null} onClick={() => handle('download')} aria-label={`Download ${file.name}`}>
        {busy === 'download' ? <Loader2 className='h-4 w-4 animate-spin' /> : <Download className='h-4 w-4' />}
      </Button>
    </li>
  )
}

/**
 * Owner-managed lab details for one lab: short description, formatted details, supporting files.
 * Handles loading, missing details and API errors (an error is never shown as "no details").
 */
export function LabDetailsBody({ labId, fallbackDescription }: { labId: string; fallbackDescription?: string }) {
  const { data, isLoading, isError, error, refetch, isFetching } = useLabDetails(labId)
  const status = error?.status

  if (isLoading) {
    return (
      <div className='space-y-3' aria-busy='true' aria-live='polite'>
        <span className='sr-only'>Loading lab details…</span>
        <Skeleton className='h-4 w-3/4' />
        <Skeleton className='h-4 w-full' />
        <Skeleton className='h-4 w-5/6' />
        <Skeleton className='h-20 w-full' />
      </div>
    )
  }

  if (isError && status !== 404) {
    return (
      <div className='flex flex-col items-center gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-5 text-center' role='alert'>
        <AlertCircle className='h-5 w-5 text-destructive' />
        <p className='text-sm'>{error?.message || 'Could not load the lab details.'}</p>
        <Button type='button' variant='outline' size='sm' onClick={() => refetch()} disabled={isFetching}>
          <RotateCw className={`mr-1.5 h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} /> Retry
        </Button>
      </div>
    )
  }

  const shortDescription = data?.shortDescription || fallbackDescription || ''
  const content = data?.detailsContent || ''
  const files = data?.files || []

  if (!shortDescription && !content && files.length === 0) {
    return <p className='text-sm text-muted-foreground'>The lab owner has not added details for this lab yet.</p>
  }

  return (
    <div className='space-y-5'>
      {shortDescription && <p className='text-sm text-muted-foreground'>{shortDescription}</p>}
      {content && <SafeMarkdown content={content} />}
      {files.length > 0 && (
        <section>
          <h3 className='mb-2 text-sm font-semibold'>Supporting material</h3>
          <ul className='space-y-2'>
            {files.map((file) => (
              <SupportingFileRow key={file.id} labId={labId} file={file} />
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
