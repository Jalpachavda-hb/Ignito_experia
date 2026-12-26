import { useState } from 'react'
import { Atom, FlaskConical, Layers, Loader2, Plus, Ruler, Search as SearchIcon, Sigma } from 'lucide-react'
import { Header } from '@/components/layout/header'
import { Main } from '@/components/layout/main'
import { ProfileDropdown } from '@/components/profile-dropdown'
import { Search } from '@/components/search'
import { ThemeSwitch } from '@/components/theme-switch'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  usePhysicsCategories,
  usePhysicsConstants,
  usePhysicsEquipment,
  usePhysicsExperiments,
  usePhysicsOverview,
  usePhysicsSave,
  type PhysicsCategoryRow,
  type PhysicsConstantRow,
  type PhysicsEquipmentRow,
} from './api'

function StatCard({
  label,
  value,
  note,
  icon: Icon,
}: {
  label: string
  value: number | string
  note?: string
  icon: typeof Atom
}) {
  return (
    <Card className="transition-colors hover:border-primary/30">
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-xs font-medium text-muted-foreground">{label}</CardTitle>
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Icon className="h-4 w-4" />
        </div>
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-bold tracking-tight tabular-nums text-foreground">{value}</div>
        {note && <p className="mt-1 text-xs text-muted-foreground">{note}</p>}
      </CardContent>
    </Card>
  )
}

function CategoryRow({ cat }: { cat: PhysicsCategoryRow }) {
  const [name, setName] = useState(cat.name)
  const [description, setDescription] = useState(cat.description)
  const save = usePhysicsSave()
  const persist = (isActive = cat.isActive) =>
    save.mutate({
      method: 'PUT',
      path: `/categories/${cat.id}`,
      body: { ...cat, name, description, isActive },
      success: 'Category updated',
    })
  return (
    <TableRow>
      <TableCell className="font-mono text-xs text-muted-foreground">{cat.id}</TableCell>
      <TableCell><Input value={name} onChange={(e) => setName(e.target.value)} className="h-8 text-xs" /></TableCell>
      <TableCell><Input value={description} onChange={(e) => setDescription(e.target.value)} className="h-8 text-xs" /></TableCell>
      <TableCell className="tabular-nums text-xs font-medium">{cat.experimentCount}</TableCell>
      <TableCell><Switch checked={cat.isActive} disabled={save.isPending} onCheckedChange={(v) => persist(v)} /></TableCell>
      <TableCell className="text-right">
        <Button size="sm" variant="outline" className="h-8 text-xs" disabled={save.isPending} onClick={() => persist()}>
          Save
        </Button>
      </TableCell>
    </TableRow>
  )
}

function EquipmentRow({ item }: { item: PhysicsEquipmentRow }) {
  const [name, setName] = useState(item.name)
  const [description, setDescription] = useState(item.description)
  const save = usePhysicsSave()
  const persist = (isActive = item.isActive) =>
    save.mutate({
      method: 'PUT',
      path: `/equipment/${item.id}`,
      body: { ...item, name, description, isActive },
      success: 'Equipment updated',
    })
  return (
    <TableRow>
      <TableCell><Input value={name} onChange={(e) => setName(e.target.value)} className="h-8 text-xs" /></TableCell>
      <TableCell>
        <Badge variant="secondary" className="text-[10px] uppercase">{item.categoryId}</Badge>
      </TableCell>
      <TableCell className="text-xs text-muted-foreground">{item.group}</TableCell>
      <TableCell><Input value={description} onChange={(e) => setDescription(e.target.value)} className="h-8 text-xs" /></TableCell>
      <TableCell><Switch checked={item.isActive} disabled={save.isPending} onCheckedChange={(v) => persist(v)} /></TableCell>
      <TableCell className="text-right">
        <Button size="sm" variant="outline" className="h-8 text-xs" disabled={save.isPending} onClick={() => persist()}>
          Save
        </Button>
      </TableCell>
    </TableRow>
  )
}

function ConstantRow({ c }: { c: PhysicsConstantRow }) {
  const [val, setVal] = useState(String(c.value))
  const save = usePhysicsSave()
  return (
    <TableRow>
      <TableCell className="font-mono text-xs font-bold text-primary">{c.symbol}</TableCell>
      <TableCell className="text-xs font-medium">{c.name}</TableCell>
      <TableCell><Input value={val} onChange={(e) => setVal(e.target.value)} className="h-8 w-44 font-mono text-xs" /></TableCell>
      <TableCell className="font-mono text-xs text-muted-foreground">{c.unit}</TableCell>
      <TableCell className="text-xs text-muted-foreground">{c.source}</TableCell>
      <TableCell className="text-right">
        <Button
          size="sm"
          variant="outline"
          className="h-8 text-xs"
          disabled={save.isPending}
          onClick={() =>
            save.mutate({
              method: 'PUT',
              path: `/constants/${encodeURIComponent(c.symbol)}`,
              body: { value: Number(val) },
              success: `${c.symbol} updated`,
            })
          }
        >
          Save
        </Button>
      </TableCell>
    </TableRow>
  )
}

export default function PhysicsAdminView() {
  const overview = usePhysicsOverview()
  const cats = usePhysicsCategories()
  const exps = usePhysicsExperiments()
  const eqs = usePhysicsEquipment()
  const consts = usePhysicsConstants()
  const save = usePhysicsSave()

  const [expSearch, setExpSearch] = useState('')
  const [catFilter, setCatFilter] = useState('all')
  const [newCatId, setNewCatId] = useState('')
  const [newCatName, setNewCatName] = useState('')
  const [newExpTitle, setNewExpTitle] = useState('')
  const [newExpCat, setNewExpCat] = useState('mechanics')

  const ov = overview.data?.overview
  const filteredExps = (exps.data?.experiments || []).filter((e) => {
    if (catFilter !== 'all' && e.categoryId !== catFilter) return false
    if (
      expSearch.trim() &&
      !`${e.title} ${e.id} ${e.categoryName}`.toLowerCase().includes(expSearch.trim().toLowerCase())
    ) {
      return false
    }
    return true
  })

  return (
    <>
      <Header>
        <Search />
        <div className="ms-auto flex items-center space-x-4">
          <ThemeSwitch />
          <ProfileDropdown />
        </div>
      </Header>

      <Main className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm shadow-primary/20">
              <Atom className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-3xl font-bold tracking-tight">Physics Lab 3D Management</h1>
              <p className="text-sm text-muted-foreground mt-0.5">
                Manage categories, simulations, 3D equipment, and CODATA physical constants (simulation-only).
              </p>
            </div>
          </div>
          <Badge variant="outline" className="w-fit border-primary/25 bg-primary/10 text-primary">
            No Quizzes / No Scoring
          </Badge>
        </div>

        <Tabs defaultValue="overview" className="space-y-4">
          <TabsList className="bg-secondary/80 border border-border">
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="experiments">Experiments</TabsTrigger>
            <TabsTrigger value="categories">Categories</TabsTrigger>
            <TabsTrigger value="equipment">Equipment</TabsTrigger>
            <TabsTrigger value="constants">Constants</TabsTrigger>
          </TabsList>

          <TabsContent value="overview" className="space-y-4">
            {overview.isLoading ? (
              <div className="flex flex-col items-center justify-center py-14 gap-2">
                <Loader2 className="h-7 w-7 animate-spin text-primary" />
                <p className="text-sm text-muted-foreground">Loading Physics Lab overview...</p>
              </div>
            ) : ov ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
                <StatCard label="Categories" value={ov.categories.total} note={`${ov.categories.active} active`} icon={Layers} />
                <StatCard label="Experiments" value={ov.experiments.total} note={`${ov.experiments.published} published`} icon={FlaskConical} />
                <StatCard label="3D Equipment" value={ov.equipment.total} note={`${ov.equipment.active} active`} icon={Atom} />
                <StatCard label="Instruments" value={ov.instruments} note="Calibrated SI" icon={Ruler} />
                <StatCard label="Constants" value={ov.constants} note="CODATA 2022" icon={Sigma} />
                <StatCard label="Saved Configs" value={ov.usage.savedConfigurations} note={`${ov.usage.sessions} sessions`} icon={Plus} />
              </div>
            ) : (
              <Card className="border-destructive/30 bg-destructive/5">
                <CardContent className="py-6 text-center text-sm font-medium text-destructive">
                  Unable to load Physics Lab overview from student backend.
                </CardContent>
              </Card>
            )}
          </TabsContent>

          <TabsContent value="experiments" className="space-y-4">
            <Card>
              <CardHeader className="pb-4">
                <CardTitle className="text-lg">Physics Experiments</CardTitle>
                <CardDescription>Create drafts, filter by branch, and publish or unpublish simulations.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative">
                      <SearchIcon className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        placeholder="Search experiments..."
                        value={expSearch}
                        onChange={(e) => setExpSearch(e.target.value)}
                        className="h-9 w-64 pl-9 text-xs"
                      />
                    </div>
                    <Select value={catFilter} onValueChange={setCatFilter}>
                      <SelectTrigger className="h-9 w-48 text-xs">
                        <SelectValue placeholder="All Categories" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Categories</SelectItem>
                        {(cats.data?.categories || []).map((c) => (
                          <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      placeholder="New experiment title"
                      value={newExpTitle}
                      onChange={(e) => setNewExpTitle(e.target.value)}
                      className="h-9 w-52 text-xs"
                    />
                    <Select value={newExpCat} onValueChange={setNewExpCat}>
                      <SelectTrigger className="h-9 w-40 text-xs">
                        <SelectValue placeholder="Branch" />
                      </SelectTrigger>
                      <SelectContent>
                        {(cats.data?.categories || []).map((c) => (
                          <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button
                      size="sm"
                      disabled={!newExpTitle.trim() || save.isPending}
                      onClick={() =>
                        save.mutate(
                          {
                            method: 'POST',
                            path: '/experiments',
                            body: {
                              title: newExpTitle.trim(),
                              categoryId: newExpCat,
                              status: 'DRAFT',
                              summary: `Simulation for ${newExpTitle.trim()}`,
                            },
                            success: 'Experiment created as draft',
                          },
                          { onSuccess: () => setNewExpTitle('') }
                        )
                      }
                    >
                      <Plus className="mr-1.5 h-4 w-4" /> Add Draft
                    </Button>
                  </div>
                </div>

                <div className="overflow-x-auto rounded-lg border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Title</TableHead>
                        <TableHead>Branch</TableHead>
                        <TableHead>Difficulty</TableHead>
                        <TableHead>Solver</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right">Action</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredExps.slice(0, 80).map((e) => (
                        <TableRow key={e.id}>
                          <TableCell className="text-xs font-medium">{e.number}. {e.title}</TableCell>
                          <TableCell className="text-xs">{e.categoryName}</TableCell>
                          <TableCell className="text-xs">{e.difficulty}</TableCell>
                          <TableCell className="font-mono text-xs text-muted-foreground">{e.solverKey}</TableCell>
                          <TableCell>
                            <Badge variant={e.status === 'PUBLISHED' ? 'default' : 'secondary'} className="text-[10px]">
                              {e.status}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right">
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 text-xs"
                              disabled={save.isPending}
                              onClick={() =>
                                save.mutate({
                                  method: 'POST',
                                  path: `/experiments/${e.id}/publish`,
                                  body: { status: e.status === 'PUBLISHED' ? 'UNPUBLISHED' : 'PUBLISHED' },
                                  success: e.status === 'PUBLISHED' ? 'Experiment unpublished' : 'Experiment published',
                                })
                              }
                            >
                              {e.status === 'PUBLISHED' ? 'Unpublish' : 'Publish'}
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                      {filteredExps.length === 0 && (
                        <TableRow>
                          <TableCell colSpan={6} className="py-8 text-center text-sm text-muted-foreground">
                            No experiments match the current filters.
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="categories" className="space-y-4">
            <Card>
              <CardHeader className="pb-4">
                <CardTitle className="text-lg">Physics Branches / Categories</CardTitle>
                <CardDescription>Add, rename, describe, or toggle active physics laboratory branches.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <form
                  className="flex flex-wrap gap-2"
                  onSubmit={(e) => {
                    e.preventDefault()
                    save.mutate(
                      { method: 'POST', path: '/categories', body: { id: newCatId, name: newCatName }, success: 'Category saved' },
                      { onSuccess: () => { setNewCatId(''); setNewCatName('') } }
                    )
                  }}
                >
                  <Input placeholder="Category id (e.g. acoustics)" value={newCatId} onChange={(e) => setNewCatId(e.target.value)} className="h-9 w-52 text-xs" />
                  <Input placeholder="Category name" value={newCatName} onChange={(e) => setNewCatName(e.target.value)} className="h-9 w-64 text-xs" />
                  <Button type="submit" size="sm" disabled={!newCatId || !newCatName || save.isPending}>
                    <Plus className="mr-1.5 h-4 w-4" /> Add Category
                  </Button>
                </form>
                <div className="overflow-x-auto rounded-lg border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Id</TableHead>
                        <TableHead>Name</TableHead>
                        <TableHead>Description</TableHead>
                        <TableHead>Sims</TableHead>
                        <TableHead>Active</TableHead>
                        <TableHead />
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {(cats.data?.categories || []).map((c) => <CategoryRow key={c.id} cat={c} />)}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="equipment" className="space-y-4">
            <Card>
              <CardHeader className="pb-4">
                <CardTitle className="text-lg">3D Laboratory Equipment</CardTitle>
                <CardDescription>Manage reusable procedural 3D apparatus across all branches.</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto rounded-lg border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Name</TableHead>
                        <TableHead>Branch</TableHead>
                        <TableHead>Group</TableHead>
                        <TableHead>Description</TableHead>
                        <TableHead>Active</TableHead>
                        <TableHead />
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {(eqs.data?.equipment || []).slice(0, 80).map((item) => <EquipmentRow key={item.id} item={item} />)}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="constants" className="space-y-4">
            <Card>
              <CardHeader className="pb-4">
                <CardTitle className="text-lg">Physical Constants (CODATA 2022)</CardTitle>
                <CardDescription>Adjust reference SI constants used across physics simulation engines.</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto rounded-lg border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Symbol</TableHead>
                        <TableHead>Name</TableHead>
                        <TableHead>SI Value</TableHead>
                        <TableHead>Unit</TableHead>
                        <TableHead>Source</TableHead>
                        <TableHead />
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {(consts.data?.constants || []).map((c) => <ConstantRow key={c.symbol} c={c} />)}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </Main>
    </>
  )
}
