import { useState } from 'react'
import { AlertTriangle, CheckCircle2, Loader2, Plus, Trash2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { useRecord, useSave, type Category, type Definition, type FullRecord, type Kind } from './api'

type Field = { key: string; label: string; type?: 'text' | 'number' | 'long' | 'lines' | 'select'; options?: string[] }

const ACCURACY = ['calculated', 'approximate', 'qualitative']
const FIELDS: Record<Kind, Field[]> = {
  chemicals: [
    { key: 'name', label: 'Name' },
    { key: 'formula', label: 'Formula' },
    { key: 'M', label: 'Molar mass (g/mol)', type: 'number' },
    { key: 'cas', label: 'CAS number' },
    { key: 'category', label: 'Category' },
    { key: 'density', label: 'Density (g/mL)', type: 'number' },
    { key: 'mp', label: 'Melting point (°C)', type: 'number' },
    { key: 'bp', label: 'Boiling point (°C)', type: 'number' },
    { key: 'appearance', label: 'Appearance' },
    { key: 'hazard', label: 'Safety information', type: 'long' },
    { key: 'storage', label: 'Storage', type: 'long' },
  ],
  reactions: [
    { key: 'name', label: 'Name' },
    { key: 'type', label: 'Reaction type' },
    { key: 'accuracy', label: 'Accuracy', type: 'select', options: ACCURACY },
    { key: 'equation', label: 'Balanced equation', type: 'long' },
    { key: 'net', label: 'Net equation', type: 'long' },
    { key: 'observation', label: 'Expected observation', type: 'long' },
  ],
  experiments: [
    { key: 'title', label: 'Title' },
    { key: 'number', label: 'Number', type: 'number' },
    { key: 'category', label: 'Category', type: 'select' },
    { key: 'level', label: 'Level' },
    { key: 'minutes', label: 'Duration (minutes)', type: 'number' },
    { key: 'accuracy', label: 'Accuracy', type: 'select', options: ACCURACY },
    { key: 'objective', label: 'Objective', type: 'long' },
    { key: 'theory', label: 'Theory (one paragraph per line)', type: 'lines' },
    { key: 'equations', label: 'Equations (one per line)', type: 'lines' },
    { key: 'safety', label: 'Safety instructions (one per line)', type: 'lines' },
    { key: 'expected', label: 'Expected results', type: 'long' },
    { key: 'conclusion', label: 'Conclusion', type: 'long' },
  ],
}

function FieldInput({ field, value, onChange }: { field: Field; value: unknown; onChange: (v: unknown) => void }) {
  const id = `chem-${field.key}`
  const wide = field.type === 'long' || field.type === 'lines'
  return (
    <div className={wide ? 'space-y-1.5 sm:col-span-2' : 'space-y-1.5'}>
      <Label htmlFor={id}>{field.label}</Label>
      {field.type === 'select' ? (
        <select id={id} value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm">
          {field.options?.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      ) : wide ? (
        <Textarea
          id={id}
          rows={field.type === 'lines' ? 5 : 2}
          value={field.type === 'lines' ? ((value as string[]) || []).join('\n') : String(value ?? '')}
          onChange={(e) => onChange(field.type === 'lines' ? e.target.value.split('\n') : e.target.value)}
        />
      ) : (
        <Input
          id={id}
          type={field.type === 'number' ? 'number' : 'text'}
          step="any"
          value={value == null ? '' : String(value)}
          onChange={(e) => onChange(field.type === 'number' ? (e.target.value === '' ? null : Number(e.target.value)) : e.target.value)}
        />
      )}
    </div>
  )
}

type Step = { text: string }
type Question = { q: string; options: string[]; answer: number; why?: string }

function ExperimentContent({ value, onChange }: { value: Definition; onChange: (d: Definition) => void }) {
  const steps = (value.steps as Step[]) || []
  const questions = (value.questions as Question[]) || []
  const setQuestion = (i: number, patch: Partial<Question>) => onChange({ ...value, questions: questions.map((x, k) => (k === i ? { ...x, ...patch } : x)) })
  return (
    <div className="space-y-6">
      <section className="space-y-2">
        <h3 className="font-semibold">Procedure</h3>
        <p className="text-xs text-muted-foreground">Change the wording here. The simulated actions of each step are in the Definition tab.</p>
        {steps.map((s, i) => (
          <div key={i} className="flex gap-2">
            <span className="w-6 pt-2 text-right text-sm text-muted-foreground">{i + 1}</span>
            <Textarea aria-label={`Step ${i + 1}`} rows={2} value={s.text} onChange={(e) => onChange({ ...value, steps: steps.map((x, k) => (k === i ? { ...x, text: e.target.value } : x)) })} />
          </div>
        ))}
      </section>
      <section className="space-y-3">
        <h3 className="font-semibold">Assessment questions</h3>
        {questions.map((q, i) => (
          <div key={i} className="space-y-2 rounded-lg border p-3">
            <div className="flex gap-2">
              <Input aria-label={`Question ${i + 1}`} value={q.q} onChange={(e) => setQuestion(i, { q: e.target.value })} />
              <Button type="button" variant="ghost" size="icon" aria-label={`Delete question ${i + 1}`} onClick={() => onChange({ ...value, questions: questions.filter((_, k) => k !== i) })}><Trash2 className="h-4 w-4" /></Button>
            </div>
            {q.options.map((o, k) => (
              <div key={k} className="flex items-center gap-2 pl-2">
                <input type="radio" name={`answer-${i}`} aria-label={`Option ${k + 1} is correct`} checked={q.answer === k} onChange={() => setQuestion(i, { answer: k })} />
                <Input aria-label={`Question ${i + 1} option ${k + 1}`} value={o} onChange={(e) => setQuestion(i, { options: q.options.map((x, n) => (n === k ? e.target.value : x)) })} />
              </div>
            ))}
            <Input aria-label={`Question ${i + 1} explanation`} placeholder="Explanation shown after submission" value={q.why || ''} onChange={(e) => setQuestion(i, { why: e.target.value })} />
          </div>
        ))}
        <Button type="button" variant="outline" size="sm" onClick={() => onChange({ ...value, questions: [...questions, { q: '', options: ['', '', '', ''], answer: 0, why: '' }] })}><Plus className="mr-1 h-4 w-4" />Add question</Button>
      </section>
    </div>
  )
}

const NEXT: Record<string, { action: string; label: string; done: string } | undefined> = {
  DRAFT: { action: 'validate', label: 'Validate', done: 'Validation finished' },
  VALIDATED: { action: 'approve', label: 'Approve', done: 'Draft approved' },
  APPROVED: { action: 'publish', label: 'Publish', done: 'Published to students' },
}

function Editor({ kind, record, copy, categories, onClose, onCreated }: { kind: Kind; record: FullRecord; copy: boolean; categories: Category[]; onClose: () => void; onCreated: (id: string) => void }) {
  const source = (record.draft || record.data) as Definition
  const [value, setValue] = useState<Definition>(() => (copy ? { ...source, id: `${source.id}-copy` } : source))
  const [json, setJson] = useState<string | null>(null)
  const [jsonError, setJsonError] = useState('')
  const [dirty, setDirty] = useState(copy)
  const save = useSave()
  const change = (v: Definition) => { setValue(v); setJson(null); setDirty(true) }
  const editJson = (text: string) => {
    setJson(text)
    setDirty(true)
    try { setValue(JSON.parse(text) as Definition); setJsonError('') } catch (e) { setJsonError((e as Error).message) }
  }
  const run = (path: string, success: string, method: 'POST' | 'PUT' = 'POST', body?: unknown) => save.mutateAsync({ method, path, body, success }).catch(() => null)
  const store = async () => {
    // Blank lines are only useful while typing.
    const clean = { ...value }
    for (const f of FIELDS[kind]) if (f.type === 'lines' && Array.isArray(clean[f.key])) clean[f.key] = (clean[f.key] as string[]).filter((l) => l.trim())
    const r = copy ? await run(`/${kind}`, 'Draft created', 'POST', clean) : await run(`/${kind}/${record.id}`, 'Draft saved', 'PUT', clean)
    if (r) { setDirty(false); if (copy) onCreated(value.id) }
  }
  const next = NEXT[record.reviewState]
  const fields = FIELDS[kind].map((f) => (kind === 'experiments' && f.key === 'category' ? { ...f, options: categories.map((c) => c.id) } : f))

  return (
    <div className="space-y-4">
      {!copy && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Badge variant={record.status === 'PUBLISHED' ? 'default' : 'secondary'}>{record.status.toLowerCase()}</Badge>
          <span className="text-muted-foreground">Version {record.version}</span>
          {record.reviewState !== 'NONE' && <Badge variant="outline">Draft: {record.reviewState.toLowerCase()}</Badge>}
        </div>
      )}
      {!copy && record.validation && record.reviewState !== 'NONE' && (
        <div role="status" className="rounded-lg border p-3 text-sm">
          <p className="flex items-center gap-2 font-medium">
            {record.validation.ok ? <CheckCircle2 className="h-4 w-4 text-green-600" /> : <AlertTriangle className="h-4 w-4 text-destructive" />}
            {record.validation.ok ? 'Validation passed' : 'Validation found problems'}
          </p>
          <ul className="mt-1 list-disc space-y-0.5 pl-8">{[...record.validation.errors, ...record.validation.warnings].map((m) => <li key={m}>{m}</li>)}</ul>
        </div>
      )}
      <Tabs defaultValue="details">
        <TabsList>
          <TabsTrigger value="details">Details</TabsTrigger>
          {kind === 'experiments' && <TabsTrigger value="content">Procedure and assessment</TabsTrigger>}
          <TabsTrigger value="definition">Definition</TabsTrigger>
        </TabsList>
        <TabsContent value="details" className="grid gap-4 pt-2 sm:grid-cols-2">
          {copy && <FieldInput field={{ key: 'id', label: 'New id (lowercase letters, digits, hyphens)' }} value={value.id} onChange={(v) => change({ ...value, id: String(v) })} />}
          {fields.map((f) => <FieldInput key={f.key} field={f} value={value[f.key]} onChange={(v) => change({ ...value, [f.key]: v })} />)}
        </TabsContent>
        {kind === 'experiments' && <TabsContent value="content" className="pt-2"><ExperimentContent value={value} onChange={change} /></TabsContent>}
        <TabsContent value="definition" className="space-y-2 pt-2">
          <p className="text-sm text-muted-foreground">
            {kind === 'chemicals' && 'Forms, solubility and the engine composition (comp, mol) that the reactions are calculated from.'}
            {kind === 'reactions' && 'Reactants, products, conditions and rate law. The validator checks atoms, charge and every published experiment.'}
            {kind === 'experiments' && 'Setup, simulated actions, checks, calculations, graph and unknown samples. The validator runs the whole experiment.'}
          </p>
          <Textarea aria-label="Definition as JSON" spellCheck={false} rows={20} className="font-mono text-xs" value={json ?? JSON.stringify(value, null, 2)} onChange={(e) => editJson(e.target.value)} />
          {jsonError && <p role="alert" className="text-sm text-destructive">{jsonError}</p>}
        </TabsContent>
      </Tabs>
      <div className="sticky bottom-0 flex flex-wrap items-center justify-end gap-2 border-t bg-background pt-3">
        {save.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-label="Working" />}
        {!copy && record.status === 'PUBLISHED' && <Button variant="ghost" disabled={save.isPending} onClick={() => run(`/${kind}/${record.id}/unpublish`, 'Unpublished')}>Unpublish</Button>}
        {!copy && record.status === 'RETIRED' && !record.hasDraft && <Button variant="ghost" disabled={save.isPending} onClick={() => run(`/${kind}/${record.id}/publish`, 'Published again')}>Publish again</Button>}
        {!copy && record.draft && record.data && <Button variant="ghost" disabled={save.isPending} onClick={async () => { if (await run(`/${kind}/${record.id}/discard`, 'Draft discarded')) onClose() }}>Discard draft</Button>}
        <Button variant="outline" onClick={onClose}>Close</Button>
        {!copy && next && !dirty && <Button variant="outline" disabled={save.isPending} onClick={() => run(`/${kind}/${record.id}/${next.action}`, next.done)}>{next.label}</Button>}
        <Button disabled={!dirty || Boolean(jsonError) || save.isPending} onClick={store}>{copy ? 'Create draft' : 'Save draft'}</Button>
      </div>
    </div>
  )
}

export function RecordDialog({ kind, id, copy, categories, onClose, onCreated }: { kind: Kind; id: string; copy: boolean; categories: Category[]; onClose: () => void; onCreated: (id: string) => void }) {
  const { data, isLoading, isError } = useRecord(kind, id)
  const record = data?.record
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>{copy ? `New record from ${record?.name || '…'}` : record?.name || 'Loading…'}</DialogTitle>
          <DialogDescription>Changes reach students only after they are validated, approved and published.</DialogDescription>
        </DialogHeader>
        {isLoading && <Loader2 className="mx-auto h-6 w-6 animate-spin" />}
        {isError && <p role="alert" className="text-sm text-destructive">This record could not be loaded.</p>}
        {record && <Editor key={`${id}-${copy}`} kind={kind} record={record} copy={copy} categories={categories} onClose={onClose} onCreated={onCreated} />}
      </DialogContent>
    </Dialog>
  )
}
