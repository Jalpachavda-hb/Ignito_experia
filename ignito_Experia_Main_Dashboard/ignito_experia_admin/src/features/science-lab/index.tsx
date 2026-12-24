import { useMemo, useState } from 'react'
import { Atom, ExternalLink, FlaskConical, Loader2, Search as SearchIcon, Sigma } from 'lucide-react'
import { Header } from '@/components/layout/header'
import { Main } from '@/components/layout/main'
import { ProfileDropdown } from '@/components/profile-dropdown'
import { Search } from '@/components/search'
import { ThemeSwitch } from '@/components/theme-switch'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { studentAppUrl, useScienceSave, useScienceSimulations, type ScienceSimulationRow } from './api'

function SimRow({ sim }: { sim: ScienceSimulationRow }) {
  const save = useScienceSave()
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(sim.description ?? '')
  const base = studentAppUrl()
  const previewHref = !base ? '' : sim.subject === 'mathematics' ? `${base}/student/math-lab?sim=${encodeURIComponent(sim.id)}` : `${base}/student/science-lab?subject=${sim.subject}&sim=${encodeURIComponent(sim.id)}`
  return (
    <TableRow className={sim.isActive ? '' : 'opacity-70'}>
      <TableCell className="align-top">
        <div className="font-medium">{sim.title}</div>
        <div className="text-xs text-muted-foreground">{sim.id}</div>
        <div className="mt-1 flex flex-wrap gap-1">
          <Badge variant="outline" className="capitalize">{sim.category}</Badge>
          <Badge variant="secondary">{sim.modelType}</Badge>
        </div>
      </TableCell>
      <TableCell className="max-w-[460px] align-top text-sm">
        {editing ? (
          <div className="space-y-2">
            <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} maxLength={2000} placeholder={sim.summary} />
            <div className="flex gap-2">
              <Button size="sm" disabled={save.isPending} onClick={() => save.mutate({ id: sim.id, body: { description: text }, success: 'Description saved' }, { onSuccess: () => setEditing(false) })}>Save</Button>
              <Button size="sm" variant="outline" onClick={() => { setText(sim.description ?? ''); setEditing(false) }}>Cancel</Button>
              {sim.description && <Button size="sm" variant="ghost" onClick={() => save.mutate({ id: sim.id, body: { description: null }, success: 'Reverted to the catalogue text' }, { onSuccess: () => { setText(''); setEditing(false) } })}>Use catalogue text</Button>}
            </div>
          </div>
        ) : (
          <div>
            <p className="line-clamp-3 text-muted-foreground">{sim.description || sim.summary}</p>
            <div className="mt-1 flex items-center gap-2 text-xs">
              {sim.description ? <Badge variant="outline">Custom description</Badge> : <span className="text-muted-foreground">Catalogue text</span>}
              <button className="text-primary underline-offset-2 hover:underline" onClick={() => setEditing(true)}>Edit</button>
            </div>
          </div>
        )}
      </TableCell>
      <TableCell className="align-top">
        <div className="flex items-center gap-2">
          <Switch checked={sim.isActive} disabled={save.isPending} onCheckedChange={(v) => save.mutate({ id: sim.id, body: { isActive: v }, success: v ? `${sim.title} is now available to students` : `${sim.title} is hidden from students` })} />
          <span className="text-xs">{sim.isActive ? 'Active' : 'Inactive'}</span>
        </div>
      </TableCell>
      <TableCell className="align-top">
        {previewHref ? (
          <Button asChild size="sm" variant="outline"><a href={previewHref} target="_blank" rel="noreferrer"><ExternalLink className="mr-1 h-3.5 w-3.5" />Preview</a></Button>
        ) : (
          <span className="text-xs text-muted-foreground" title="Set VITE_STUDENT_APP_URL to enable preview links">/student/science-lab?sim={sim.id}</span>
        )}
      </TableCell>
    </TableRow>
  )
}

export default function ScienceLabAdminView() {
  const { data, isLoading, error } = useScienceSimulations()
  const [subject, setSubject] = useState<'chemistry' | 'physics' | 'mathematics'>('chemistry')
  const [q, setQ] = useState('')
  const sims = data?.simulations ?? []
  const shown = useMemo(() => sims.filter((s) => s.subject === subject && (!q.trim() || `${s.title} ${s.id} ${s.category} ${s.covers.join(' ')}`.toLowerCase().includes(q.trim().toLowerCase()))), [sims, subject, q])
  const count = (sub: string) => { const list = sims.filter((s) => s.subject === sub); return `${list.filter((s) => s.isActive).length}/${list.length}` }
  return (
    <>
      <Header fixed>
        <Search />
        <div className="ms-auto flex items-center space-x-4"><ThemeSwitch /><ProfileDropdown /></div>
      </Header>
      <Main>
        <div className="mb-4">
          <h2 className="text-2xl font-bold tracking-tight">3D Science Lab</h2>
          <p className="text-muted-foreground">Interactive WebGL simulations for Chemistry, Physics and Mathematics. They run in the student's browser with no containers. Choose which experiments students can open and edit the text they see.</p>
        </div>
        <div className="mb-4 grid gap-4 sm:grid-cols-3">
          <Card><CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-sm"><FlaskConical className="h-4 w-4" />Chemistry simulations</CardTitle><CardDescription>active / total</CardDescription></CardHeader><CardContent className="text-2xl font-bold tabular-nums">{isLoading ? '…' : count('chemistry')}</CardContent></Card>
          <Card><CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-sm"><Atom className="h-4 w-4" />Physics simulations</CardTitle><CardDescription>active / total</CardDescription></CardHeader><CardContent className="text-2xl font-bold tabular-nums">{isLoading ? '…' : count('physics')}</CardContent></Card>
          <Card><CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-sm"><Sigma className="h-4 w-4" />Mathematics simulations</CardTitle><CardDescription>active / total</CardDescription></CardHeader><CardContent className="text-2xl font-bold tabular-nums">{isLoading ? '…' : count('mathematics')}</CardContent></Card>
        </div>
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
            <Tabs value={subject} onValueChange={(v) => setSubject(v as 'chemistry' | 'physics' | 'mathematics')}>
              <TabsList><TabsTrigger value="chemistry">Chemistry</TabsTrigger><TabsTrigger value="physics">Physics</TabsTrigger><TabsTrigger value="mathematics">Mathematics</TabsTrigger></TabsList>
            </Tabs>
            <div className="relative w-64"><SearchIcon className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" /><Input className="pl-8" placeholder="Search experiments" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          </CardHeader>
          <CardContent>
            {isLoading ? <div className="flex items-center gap-2 p-6 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Loading simulations…</div>
              : error ? <div className="p-6 text-sm text-destructive">Could not load the simulations: {(error as { response?: { data?: { message?: string } } })?.response?.data?.message || 'the student server cannot be reached.'}</div>
              : (
                <Table>
                  <TableHeader><TableRow><TableHead>Experiment</TableHead><TableHead>Description shown to students</TableHead><TableHead>Availability</TableHead><TableHead>Preview</TableHead></TableRow></TableHeader>
                  <TableBody>{shown.map((s) => <SimRow key={s.id} sim={s} />)}</TableBody>
                </Table>
              )}
          </CardContent>
        </Card>
      </Main>
    </>
  )
}
