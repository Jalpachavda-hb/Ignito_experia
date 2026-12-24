import { useState, type ReactNode } from 'react'
import { Copy, Loader2, Pencil } from 'lucide-react'
import { Header } from '@/components/layout/header'
import { Main } from '@/components/layout/main'
import { ProfileDropdown } from '@/components/profile-dropdown'
import { Search } from '@/components/search'
import { ThemeSwitch } from '@/components/theme-switch'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { formatDateTime } from '@/lib/utils'
import { useOverview, useRecords, useResults, useSave, type Category, type Equipment, type Kind, type Overview } from './api'
import { RecordDialog } from './record-dialog'

const State = ({ loading, error, children }: { loading: boolean; error: boolean; children: ReactNode }) =>
  loading ? <Loader2 className="mx-auto my-10 h-6 w-6 animate-spin" aria-label="Loading" /> : error ? <p role="alert" className="py-8 text-center text-sm text-destructive">This information could not be loaded. Please try again.</p> : <>{children}</>
const percent = (v: number | null) => (v == null ? '–' : `${Math.round(v)}%`)

function Records({ kind, categories }: { kind: Kind; categories: Category[] }) {
  const { data, isLoading, isError } = useRecords(kind)
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<{ id: string; copy: boolean } | null>(null)
  const q = query.trim().toLowerCase()
  const rows = (data?.records || []).filter((r) => !q || `${r.name} ${r.info} ${r.category}`.toLowerCase().includes(q))
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Input aria-label={`Search ${kind}`} placeholder={`Search ${kind}`} className="max-w-xs" value={query} onChange={(e) => setQuery(e.target.value)} />
        <p className="text-sm text-muted-foreground">To add a record, copy the closest existing one and edit it.</p>
      </div>
      <State loading={isLoading} error={isError}>
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Category</TableHead><TableHead>Status</TableHead><TableHead>Updated</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="max-w-md"><div className="font-medium">{kind === 'experiments' ? `${r.info}. ${r.name}` : r.name}</div>{kind !== 'experiments' && <div className="truncate text-xs text-muted-foreground">{r.info}</div>}</TableCell>
                  <TableCell>{r.category}</TableCell>
                  <TableCell className="space-x-1"><Badge variant={r.status === 'PUBLISHED' ? 'default' : 'secondary'}>{r.status.toLowerCase()}</Badge>{r.hasDraft && <Badge variant="outline">draft {r.reviewState.toLowerCase()}</Badge>}</TableCell>
                  <TableCell className="whitespace-nowrap text-sm text-muted-foreground">{formatDateTime(r.updatedAt)}</TableCell>
                  <TableCell className="whitespace-nowrap text-right">
                    <Button variant="ghost" size="icon" aria-label={`Edit ${r.name}`} onClick={() => setOpen({ id: r.id, copy: false })}><Pencil className="h-4 w-4" /></Button>
                    <Button variant="ghost" size="icon" aria-label={`Copy ${r.name}`} onClick={() => setOpen({ id: r.id, copy: true })}><Copy className="h-4 w-4" /></Button>
                  </TableCell>
                </TableRow>
              ))}
              {!rows.length && <TableRow><TableCell colSpan={5} className="py-8 text-center text-muted-foreground">Nothing matches this search.</TableCell></TableRow>}
            </TableBody>
          </Table>
        </div>
      </State>
      {open && <RecordDialog kind={kind} id={open.id} copy={open.copy} categories={categories} onClose={() => setOpen(null)} onCreated={(id) => setOpen({ id, copy: false })} />}
    </div>
  )
}

function CategoryRow({ category }: { category: Category }) {
  const [name, setName] = useState(category.name)
  const [description, setDescription] = useState(category.description || '')
  const save = useSave()
  const store = (isActive = Boolean(category.isActive)) => save.mutate({ method: 'POST', path: '/categories', body: { ...category, name, description, isActive }, success: 'Category saved' })
  return (
    <TableRow>
      <TableCell className="font-mono text-xs">{category.id}</TableCell>
      <TableCell><Input aria-label={`Name of ${category.id}`} value={name} onChange={(e) => setName(e.target.value)} /></TableCell>
      <TableCell><Input aria-label={`Description of ${category.id}`} value={description} onChange={(e) => setDescription(e.target.value)} /></TableCell>
      <TableCell><Switch aria-label={`${category.name} visible`} checked={Boolean(category.isActive)} disabled={save.isPending} onCheckedChange={(v) => store(v)} /></TableCell>
      <TableCell className="text-right"><Button size="sm" variant="outline" disabled={save.isPending || (name === category.name && description === (category.description || ''))} onClick={() => store()}>Save</Button></TableCell>
    </TableRow>
  )
}

function Categories({ categories }: { categories: Category[] }) {
  const [id, setId] = useState('')
  const [name, setName] = useState('')
  const save = useSave()
  const add = () => save.mutate({ method: 'POST', path: '/categories', body: { id, name, displayOrder: categories.length + 1 }, success: 'Category added' }, { onSuccess: () => { setId(''); setName('') } })
  return (
    <div className="space-y-3">
      <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); add() }}>
        <Input aria-label="New category id" placeholder="id, e.g. polymer" className="w-44" value={id} onChange={(e) => setId(e.target.value)} />
        <Input aria-label="New category name" placeholder="Name" className="w-64" value={name} onChange={(e) => setName(e.target.value)} />
        <Button type="submit" disabled={!id || !name || save.isPending}>Add category</Button>
      </form>
      <div className="overflow-x-auto rounded-lg border">
        <Table>
          <TableHeader><TableRow><TableHead>Id</TableHead><TableHead>Name</TableHead><TableHead>Description</TableHead><TableHead>Visible</TableHead><TableHead /></TableRow></TableHeader>
          <TableBody>{categories.map((c) => <CategoryRow key={`${c.id}-${c.name}-${c.description}`} category={c} />)}</TableBody>
        </Table>
      </div>
    </div>
  )
}

function EquipmentRow({ item }: { item: Equipment }) {
  const [name, setName] = useState(item.name)
  const [description, setDescription] = useState(item.description || '')
  const save = useSave()
  const store = (isActive = Boolean(item.isActive)) => save.mutate({ method: 'PUT', path: `/equipment/${item.id}`, body: { name, description, isActive }, success: 'Equipment saved' })
  return (
    <TableRow>
      <TableCell><Input aria-label={`Name of ${item.id}`} value={name} onChange={(e) => setName(e.target.value)} /></TableCell>
      <TableCell>{item.group}</TableCell>
      <TableCell className="tabular-nums">{item.capacityMl == null ? '–' : `${Number(item.capacityMl)} mL`}</TableCell>
      <TableCell><Input aria-label={`Description of ${item.id}`} value={description} onChange={(e) => setDescription(e.target.value)} /></TableCell>
      <TableCell><Switch aria-label={`${item.name} listed`} checked={Boolean(item.isActive)} disabled={save.isPending} onCheckedChange={(v) => store(v)} /></TableCell>
      <TableCell className="text-right"><Button size="sm" variant="outline" disabled={save.isPending || (name === item.name && description === (item.description || ''))} onClick={() => store()}>Save</Button></TableCell>
    </TableRow>
  )
}

const Tile = ({ label, value, note }: { label: string; value: string | number; note?: string }) => (
  <div className="rounded-lg border p-4"><p className="text-sm text-muted-foreground">{label}</p><p className="text-2xl font-semibold">{value}</p>{note && <p className="text-xs text-muted-foreground">{note}</p>}</div>
)

function Activity({ overview }: { overview: Overview }) {
  const { data, isLoading, isError } = useResults()
  const a = overview.activity
  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Tile label="Students who started" value={a.students} />
        <Tile label="Submitted experiments" value={a.submitted} note={`${a.attempts} started`} />
        <Tile label="Awaiting faculty review" value={a.awaitingReview} />
        <Tile label="Average score" value={percent(a.averageScore)} />
      </div>
      <section className="space-y-2">
        <h2 className="font-semibold">By experiment</h2>
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader><TableRow><TableHead>Experiment</TableHead><TableHead className="text-right">Started</TableHead><TableHead className="text-right">Submitted</TableHead><TableHead className="text-right">Completion</TableHead><TableHead className="text-right">Average score</TableHead></TableRow></TableHeader>
            <TableBody>
              {a.byExperiment.map((e) => <TableRow key={e.experimentId}><TableCell>{e.title}</TableCell><TableCell className="text-right">{e.attempts}</TableCell><TableCell className="text-right">{e.submitted}</TableCell><TableCell className="text-right">{percent((100 * e.submitted) / e.attempts)}</TableCell><TableCell className="text-right">{percent(e.averageScore)}</TableCell></TableRow>)}
              {!a.byExperiment.length && <TableRow><TableCell colSpan={5} className="py-6 text-center text-muted-foreground">No student has started an experiment yet.</TableCell></TableRow>}
            </TableBody>
          </Table>
        </div>
      </section>
      <section className="space-y-2">
        <h2 className="font-semibold">Latest submissions</h2>
        <State loading={isLoading} error={isError}>
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader><TableRow><TableHead>Student</TableHead><TableHead>University</TableHead><TableHead>Experiment</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Score</TableHead><TableHead className="text-right">Faculty score</TableHead><TableHead>Submitted</TableHead></TableRow></TableHeader>
              <TableBody>
                {(data?.results || []).map((r) => <TableRow key={r.id}><TableCell>{r.studentName || 'Unnamed student'}</TableCell><TableCell>{r.tenantId === 'PLATFORM' ? 'Direct student' : r.tenantId}</TableCell><TableCell>{r.title}</TableCell><TableCell>{r.status.toLowerCase()}</TableCell><TableCell className="text-right">{percent(Number(r.score))}</TableCell><TableCell className="text-right">{r.facultyScore == null ? '–' : percent(Number(r.facultyScore))}</TableCell><TableCell className="whitespace-nowrap">{formatDateTime(r.submittedAt)}</TableCell></TableRow>)}
                {!data?.results.length && <TableRow><TableCell colSpan={7} className="py-6 text-center text-muted-foreground">Nothing has been submitted yet.</TableCell></TableRow>}
              </TableBody>
            </Table>
          </div>
        </State>
      </section>
    </div>
  )
}

export default function ChemistryView() {
  const { data, isLoading, isError } = useOverview()
  const o = data?.overview
  const label = (name: string, c?: { published: number; pending: number }) => `${name}${c ? ` (${c.published})` : ''}`
  return (
    <>
      <Header>
        <Search />
        <div className="ml-auto flex items-center space-x-4"><ThemeSwitch /><ProfileDropdown /></div>
      </Header>
      <Main>
        <div className="space-y-6">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Chemistry Lab</h1>
            <p className="mt-1 text-sm text-muted-foreground">Manage experiments, chemicals and reaction rules, and follow student activity.</p>
          </div>
          <State loading={isLoading} error={isError || !o}>
            {o && (
              <Tabs defaultValue="activity">
                <TabsList className="h-auto flex-wrap justify-start">
                  <TabsTrigger value="activity">Activity</TabsTrigger>
                  <TabsTrigger value="experiments">{label('Experiments', o.experiments)}</TabsTrigger>
                  <TabsTrigger value="chemicals">{label('Chemicals', o.chemicals)}</TabsTrigger>
                  <TabsTrigger value="reactions">{label('Reactions', o.reactions)}</TabsTrigger>
                  <TabsTrigger value="categories">Categories</TabsTrigger>
                  <TabsTrigger value="equipment">Equipment</TabsTrigger>
                </TabsList>
                <TabsContent value="activity" className="pt-3"><Activity overview={o} /></TabsContent>
                {(['experiments', 'chemicals', 'reactions'] as Kind[]).map((k) => <TabsContent key={k} value={k} className="pt-3"><Records kind={k} categories={o.categories} /></TabsContent>)}
                <TabsContent value="categories" className="pt-3"><Categories categories={o.categories} /></TabsContent>
                <TabsContent value="equipment" className="space-y-2 pt-3">
                  <p className="text-sm text-muted-foreground">Capacity and shape are part of the 3D model and the volume calculation, so they cannot be edited here.</p>
                  <div className="overflow-x-auto rounded-lg border">
                    <Table>
                      <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Group</TableHead><TableHead>Capacity</TableHead><TableHead>Description</TableHead><TableHead>Listed</TableHead><TableHead /></TableRow></TableHeader>
                      <TableBody>{o.equipment.map((x) => <EquipmentRow key={`${x.id}-${x.name}-${x.description}`} item={x} />)}</TableBody>
                    </Table>
                  </div>
                </TabsContent>
              </Tabs>
            )}
          </State>
        </div>
      </Main>
    </>
  )
}
