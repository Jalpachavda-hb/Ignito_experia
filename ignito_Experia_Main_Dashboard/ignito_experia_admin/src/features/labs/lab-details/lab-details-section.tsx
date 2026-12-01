import { useEffect, useRef, useState } from 'react'
import {
  Bold, Download, ExternalLink, FileText, Heading2, Italic, Link2, List, ListOrdered,
  Loader2, RefreshCw, Save, Trash2, Upload,
} from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { SafeMarkdown } from './safe-markdown'
import {
  ALLOWED_DOC_EXTENSIONS, DETAILS_CONTENT_MAX, MAX_DOC_MB, SHORT_DESCRIPTION_MAX,
  downloadLabFile, errorMessage, precheckFile, useOwnerLabDetails, useRemoveLabFile,
  useReplaceLabFile, useSaveLabDetails, useUploadLabFiles, type OwnerLabDetailFile,
} from './api'

const fieldCls = (hasError = false) =>
  cn(
    'w-full px-3 py-2 rounded-xl bg-secondary border text-sm transition-all',
    'focus:outline-none focus:ring-2 focus:ring-primary/40',
    hasError ? 'border-destructive' : 'border-border',
  )

const formatSize = (bytes: number) =>
  bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`

type Wrap = { before: string; after?: string; placeholder: string; line?: boolean }
const TOOLBAR: { label: string; icon: typeof Bold; wrap: Wrap }[] = [
  { label: 'Heading', icon: Heading2, wrap: { before: '## ', placeholder: 'Heading', line: true } },
  { label: 'Bold', icon: Bold, wrap: { before: '**', after: '**', placeholder: 'bold text' } },
  { label: 'Italic', icon: Italic, wrap: { before: '*', after: '*', placeholder: 'italic text' } },
  { label: 'Bullet list', icon: List, wrap: { before: '- ', placeholder: 'List item', line: true } },
  { label: 'Numbered list', icon: ListOrdered, wrap: { before: '1. ', placeholder: 'List item', line: true } },
  { label: 'Link', icon: Link2, wrap: { before: '[', after: '](https://)', placeholder: 'link text' } },
]

const TEMPLATE = `## Introduction
Describe the lab and its purpose.

## What you will learn
-

## Objectives
1.

## Tools and technologies
-

## Prerequisites
-

## Important instructions
- `

/**
 * Owner-managed lab details: short description (lab cards), detailed Markdown content (Read More
 * modal) and supporting files. Saved independently of the lab configuration and pricing.
 */
export function LabDetailsSection({ labId }: { labId: string }) {
  const { data, isLoading, isError, error, refetch } = useOwnerLabDetails(labId)
  const save = useSaveLabDetails(labId)
  const upload = useUploadLabFiles(labId)
  const replace = useReplaceLabFile(labId)
  const remove = useRemoveLabFile(labId)

  const [shortDescription, setShortDescription] = useState('')
  const [detailsContent, setDetailsContent] = useState('')
  const [tab, setTab] = useState<'write' | 'preview'>('write')
  const [loadedFor, setLoadedFor] = useState<string | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const uploadInputRef = useRef<HTMLInputElement>(null)
  const replaceInputRef = useRef<HTMLInputElement>(null)
  const replaceTargetRef = useRef<OwnerLabDetailFile | null>(null)

  // Fill the form once per lab with the saved content (later refetches must not wipe typing).
  useEffect(() => {
    if (data && loadedFor !== labId) {
      setShortDescription(data.shortDescription || '')
      setDetailsContent(data.detailsContent || '')
      setLoadedFor(labId)
    }
  }, [data, labId, loadedFor])

  const dirty = Boolean(data) && (shortDescription !== (data?.shortDescription || '') || detailsContent !== (data?.detailsContent || ''))
  const tooLong = shortDescription.length > SHORT_DESCRIPTION_MAX || detailsContent.length > DETAILS_CONTENT_MAX
  const filesBusy = upload.isPending || replace.isPending || remove.isPending

  const applyWrap = ({ before, after = '', placeholder, line }: Wrap) => {
    const el = textareaRef.current
    if (!el) return
    const { selectionStart: s, selectionEnd: e, value } = el
    const selected = value.slice(s, e) || placeholder
    const prefix = line && s > 0 && value[s - 1] !== '\n' ? `\n${before}` : before
    const next = value.slice(0, s) + prefix + selected + after + value.slice(e)
    setDetailsContent(next)
    requestAnimationFrame(() => {
      el.focus()
      el.setSelectionRange(s + prefix.length, s + prefix.length + selected.length)
    })
  }

  const onSave = () => {
    if (tooLong) return
    save.mutate({ shortDescription, detailsContent })
  }

  const onUpload = (list: FileList | null) => {
    const files = Array.from(list || [])
    if (uploadInputRef.current) uploadInputRef.current.value = ''
    if (!files.length) return
    if (files.length > 5) {
      toast.error('Upload at most 5 files at a time.')
      return
    }
    const problem = files.map(precheckFile).find(Boolean)
    if (problem) {
      toast.error(problem)
      return
    }
    upload.mutate(files)
  }

  const onReplace = (list: FileList | null) => {
    const file = list?.[0]
    const target = replaceTargetRef.current
    if (replaceInputRef.current) replaceInputRef.current.value = ''
    if (!file || !target) return
    const problem = precheckFile(file)
    if (problem) {
      toast.error(problem)
      return
    }
    replace.mutate({ fileId: target.id, file })
  }

  const onRemove = (file: OwnerLabDetailFile) => {
    if (!window.confirm(`Remove "${file.name}" from this lab? Students will no longer see it.`)) return
    remove.mutate(file.id)
  }

  return (
    <section className="space-y-4" aria-labelledby="lab-details-heading">
      <div className="flex items-center justify-between border-b border-border pb-2">
        <h3 id="lab-details-heading" className="text-sm font-semibold text-foreground">Lab Details</h3>
        <span className="text-[10px] text-muted-foreground">Shown on lab cards and in Read More (students and university admins)</span>
      </div>

      {isLoading ? (
        <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading lab details...
        </div>
      ) : isError ? (
        <div className="rounded-xl border border-destructive/40 bg-destructive/5 p-4 text-sm">
          <p>{errorMessage(error, 'Could not load lab details.')}</p>
          <button type="button" onClick={() => refetch()} className="mt-2 text-xs font-semibold text-primary hover:underline">Retry</button>
        </div>
      ) : (
        <>
          <div className="space-y-1.5">
            <label htmlFor="lab-short-description" className="text-xs font-medium text-foreground">Short Description</label>
            <textarea
              id="lab-short-description"
              value={shortDescription}
              onChange={(e) => setShortDescription(e.target.value)}
              rows={2}
              placeholder="One or two sentences shown on the lab card"
              className={cn(fieldCls(shortDescription.length > SHORT_DESCRIPTION_MAX), 'resize-none')}
            />
            <p className={cn('text-[10px] text-right', shortDescription.length > SHORT_DESCRIPTION_MAX ? 'text-destructive' : 'text-muted-foreground')}>
              {shortDescription.length}/{SHORT_DESCRIPTION_MAX}
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="lab-details-content" className="text-xs font-medium text-foreground">Detailed Description</label>
              <div className="flex rounded-lg bg-secondary p-0.5 text-xs" role="tablist">
                {(['write', 'preview'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    role="tab"
                    aria-selected={tab === t}
                    onClick={() => setTab(t)}
                    className={cn('rounded-md px-3 py-1 capitalize transition-colors', tab === t ? 'bg-background font-semibold shadow-sm' : 'text-muted-foreground')}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            {tab === 'write' ? (
              <div className="rounded-xl border border-border bg-secondary">
                <div className="flex flex-wrap items-center gap-0.5 border-b border-border px-2 py-1">
                  {TOOLBAR.map(({ label, icon: Icon, wrap }) => (
                    <button key={label} type="button" title={label} aria-label={label} onClick={() => applyWrap(wrap)}
                      className="rounded-md p-1.5 text-muted-foreground hover:bg-background hover:text-foreground">
                      <Icon className="h-3.5 w-3.5" />
                    </button>
                  ))}
                  {!detailsContent && (
                    <button type="button" onClick={() => setDetailsContent(TEMPLATE)} className="ml-auto rounded-md px-2 py-1 text-[11px] font-medium text-primary hover:bg-background">
                      Insert outline
                    </button>
                  )}
                </div>
                <textarea
                  id="lab-details-content"
                  ref={textareaRef}
                  value={detailsContent}
                  onChange={(e) => setDetailsContent(e.target.value)}
                  rows={12}
                  placeholder="Introduction, purpose, objectives, tools, learning outcomes, prerequisites, instructions... (Markdown: ## heading, - list, **bold**, [link](https://...))"
                  className="w-full resize-y bg-transparent px-3 py-2 font-mono text-xs focus:outline-none"
                />
              </div>
            ) : (
              <div className="min-h-[12rem] rounded-xl border border-border bg-background p-4">
                {detailsContent.trim() ? <SafeMarkdown content={detailsContent} /> : <p className="text-sm text-muted-foreground">Nothing to preview yet.</p>}
              </div>
            )}
            <p className={cn('text-[10px] text-right', detailsContent.length > DETAILS_CONTENT_MAX ? 'text-destructive' : 'text-muted-foreground')}>
              {detailsContent.length}/{DETAILS_CONTENT_MAX}
            </p>
          </div>

          <div className="flex items-center justify-end gap-3">
            {dirty && <span className="text-[11px] text-amber-600">Unsaved changes</span>}
            <button
              type="button"
              onClick={onSave}
              disabled={!dirty || tooLong || save.isPending}
              className="flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {save.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              {save.isPending ? 'Saving...' : 'Save Lab Details'}
            </button>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-foreground">Supporting Files</span>
              <button
                type="button"
                onClick={() => uploadInputRef.current?.click()}
                disabled={filesBusy}
                className="flex items-center gap-1.5 rounded-xl border border-border px-3 py-1.5 text-xs font-medium hover:bg-secondary disabled:opacity-50"
              >
                {upload.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
                {upload.isPending ? 'Uploading...' : 'Upload Files'}
              </button>
              <input ref={uploadInputRef} type="file" multiple hidden accept={ALLOWED_DOC_EXTENSIONS.join(',')} onChange={(e) => onUpload(e.target.files)} />
              <input ref={replaceInputRef} type="file" hidden accept={ALLOWED_DOC_EXTENSIONS.join(',')} onChange={(e) => onReplace(e.target.files)} />
            </div>
            <p className="text-[10px] text-muted-foreground">PDF guides, manuals, reference documents. {ALLOWED_DOC_EXTENSIONS.join(', ')} up to {MAX_DOC_MB} MB each.</p>

            {(data?.files || []).length === 0 ? (
              <p className="rounded-xl border border-dashed border-border px-3 py-4 text-center text-xs text-muted-foreground">No supporting files uploaded.</p>
            ) : (
              <ul className="space-y-1.5">
                {data!.files.map((file) => (
                  <li key={file.id} className="flex items-center gap-2 rounded-xl border border-border px-3 py-2">
                    <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm" title={file.name}>{file.name}</p>
                      <p className="text-[10px] text-muted-foreground">{formatSize(file.size)}</p>
                    </div>
                    <button type="button" title="Open" aria-label={`Open ${file.name}`} onClick={() => downloadLabFile(labId, file, true)} className="rounded-md p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground">
                      <ExternalLink className="h-3.5 w-3.5" />
                    </button>
                    <button type="button" title="Download" aria-label={`Download ${file.name}`} onClick={() => downloadLabFile(labId, file, false)} className="rounded-md p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground">
                      <Download className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button" title="Replace" aria-label={`Replace ${file.name}`} disabled={filesBusy}
                      onClick={() => { replaceTargetRef.current = file; replaceInputRef.current?.click() }}
                      className="rounded-md p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-50"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button" title="Remove" aria-label={`Remove ${file.name}`} disabled={filesBusy}
                      onClick={() => onRemove(file)}
                      className="rounded-md p-1.5 text-destructive hover:bg-destructive/10 disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </section>
  )
}
