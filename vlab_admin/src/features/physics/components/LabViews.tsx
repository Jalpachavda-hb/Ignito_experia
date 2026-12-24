import React, { useMemo, useState } from 'react'
import { Bookmark, BookOpen, ExternalLink, Play, Search, Trash2, Clock } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import type {
  PhysicsCategory,
  PhysicsConstant,
  PhysicsExperimentSummary,
  PhysicsReference,
  PhysicsSessionSummary,
  SavedPhysicsSimulation,
} from '../types'

export function ExperimentCatalogueView({
  categories,
  experiments,
  initialCategory = 'all',
  onOpenExperiment,
}: {
  categories: PhysicsCategory[]
  experiments: PhysicsExperimentSummary[]
  initialCategory?: string
  onOpenExperiment: (id: string) => void
}) {
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState(initialCategory)
  const [difficulty, setDifficulty] = useState('all')

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return experiments.filter((e) => {
      if (category !== 'all' && e.categoryId !== category) return false
      if (difficulty !== 'all' && e.difficulty !== difficulty) return false
      if (q && !`${e.title} ${e.summary} ${e.categoryName}`.toLowerCase().includes(q)) return false
      return true
    })
  }, [experiments, search, category, difficulty])

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-border bg-card p-3 shadow-2xs">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search 209 physics simulations..."
            className="h-9 pl-9 text-xs bg-background border-border focus-visible:ring-primary/40"
          />
        </div>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="h-9 rounded-lg border border-border bg-background px-3 text-xs font-medium text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
        >
          <option value="all">All Branches ({experiments.length})</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.experimentCount})</option>)}
        </select>
        <select
          value={difficulty}
          onChange={(e) => setDifficulty(e.target.value)}
          className="h-9 rounded-lg border border-border bg-background px-3 text-xs font-medium text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
        >
          <option value="all">All Levels</option>
          <option value="Foundation">Foundation</option>
          <option value="Intermediate">Intermediate</option>
          <option value="Advanced">Advanced</option>
        </select>
      </div>

      <div className="text-xs font-medium text-muted-foreground">Showing {filtered.length} interactive 3D simulation(s)</div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {filtered.map((exp) => (
          <Card
            key={exp.id}
            className="group flex flex-col justify-between border-border bg-card p-4 transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-primary">
                  <span className="h-1.5 w-1.5 rounded-full shrink-0" style={{ backgroundColor: exp.accentColor || '#be2126' }} />
                  {exp.categoryName} · #{exp.number}
                </span>
                <Badge variant="outline" className="border-border bg-secondary/60 text-[10px] font-semibold text-foreground">{exp.difficulty}</Badge>
              </div>
              <h3 className="mt-1.5 text-sm font-bold text-foreground group-hover:text-primary transition-colors">{exp.title}</h3>
              <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{exp.summary}</p>
            </div>
            <div className="mt-4 flex items-center justify-between gap-2">
              <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{exp.modelType.replace(/_/g, ' ')}</span>
              <Button size="sm" onClick={() => onOpenExperiment(exp.id)} className="h-8 bg-primary text-xs font-semibold text-primary-foreground shadow-xs shadow-primary/20 hover:bg-primary/90">
                <Play className="mr-1 h-3 w-3" /> Launch 3D
              </Button>
            </div>
          </Card>
        ))}
      </div>
    </div>
  )
}

export function MySimulationsView({ sessions, onOpen }: { sessions: PhysicsSessionSummary[]; onOpen: (expId: string, params: Record<string, number>) => void }) {
  if (!sessions.length) {
    return (
      <Card className="border-border bg-card p-10 text-center text-sm text-muted-foreground">
        No simulation sessions yet. Launch any experiment to start exploring interactive 3D physics.
      </Card>
    )
  }
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
      {sessions.map((s) => (
        <Card key={s.id} className="flex flex-col justify-between border-border bg-card p-4 transition hover:border-primary/40 hover:shadow-md">
          <div>
            <div className="flex items-center justify-between">
              <Badge variant="outline" className="border-primary/25 bg-primary/10 text-[10px] uppercase text-primary">{s.categoryId}</Badge>
              <span className="flex items-center gap-1 text-[10px] text-muted-foreground"><Clock className="h-3 w-3" /> t={s.simulationTime.toFixed(1)}s</span>
            </div>
            <h3 className="mt-2 text-sm font-bold text-foreground">{s.title}</h3>
            <p className="mt-1 text-xs text-muted-foreground">Status: {s.status} · Speed: {s.speed}×</p>
          </div>
          <Button size="sm" className="mt-4 bg-primary text-primary-foreground hover:bg-primary/90" onClick={() => onOpen(s.experimentId, s.parameters)}>
            <Play className="mr-1.5 h-3.5 w-3.5" /> Resume Simulation
          </Button>
        </Card>
      ))}
    </div>
  )
}

export function SavedExperimentsView({
  saved,
  onOpen,
  onDelete,
}: {
  saved: SavedPhysicsSimulation[]
  onOpen: (s: SavedPhysicsSimulation) => void
  onDelete: (id: number) => void
}) {
  if (!saved.length) {
    return (
      <Card className="border-border bg-card p-10 text-center text-sm text-muted-foreground">
        You have not saved any simulation configurations yet. Use <strong className="text-foreground">Save Experiment</strong> inside any simulation workspace.
      </Card>
    )
  }
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
      {saved.map((item) => (
        <Card key={item.id} className="flex flex-col justify-between border-border bg-card p-4 transition hover:border-primary/40 hover:shadow-md">
          <div>
            <div className="flex items-center justify-between">
              <Badge variant="outline" className="border-primary/25 bg-primary/10 text-[10px] text-primary">{item.categoryId}</Badge>
              <Bookmark className="h-3.5 w-3.5 text-primary" />
            </div>
            <h3 className="mt-2 text-sm font-bold text-foreground">{item.name}</h3>
            <p className="text-xs text-muted-foreground">{item.title}</p>
          </div>
          <div className="mt-4 flex items-center gap-2">
            <Button size="sm" className="flex-1 bg-primary text-primary-foreground hover:bg-primary/90" onClick={() => onOpen(item)}>
              <Play className="mr-1 h-3.5 w-3.5" /> Reopen
            </Button>
            <Button size="sm" variant="outline" onClick={() => onDelete(item.id)}>
              <Trash2 className="h-3.5 w-3.5 text-destructive" />
            </Button>
          </div>
        </Card>
      ))}
    </div>
  )
}

export function LearningResourcesView({ constants, references }: { constants: PhysicsConstant[]; references: PhysicsReference[] }) {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      <Card className="border-border bg-card p-4 lg:col-span-7">
        <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-foreground">
          <BookOpen className="h-4 w-4 text-primary" /> Fundamental Physical Constants (CODATA 2022)
        </h3>
        <div className="max-h-[520px] overflow-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-secondary text-muted-foreground">
              <tr><th className="p-2">Symbol</th><th className="p-2">Constant</th><th className="p-2">Value</th><th className="p-2">Unit</th></tr>
            </thead>
            <tbody>
              {constants.map((c) => (
                <tr key={c.symbol} className="border-t border-border">
                  <td className="p-2 font-mono font-bold text-primary">{c.symbol}</td>
                  <td className="p-2 text-foreground">{c.name}</td>
                  <td className="p-2 font-mono text-foreground">{Math.abs(c.value) < 0.01 || Math.abs(c.value) >= 1e6 ? c.value.toExponential(5) : c.value}</td>
                  <td className="p-2 font-mono text-muted-foreground">{c.unit}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <Card className="border-border bg-card p-4 lg:col-span-5">
        <h3 className="mb-3 text-sm font-bold text-foreground">University Scientific References</h3>
        <div className="space-y-2.5">
          {references.map((r, i) => (
            <div key={i} className="rounded-lg border border-border bg-secondary/50 p-3 text-xs">
              <div className="font-semibold text-foreground">{r.title}</div>
              <div className="mt-0.5 text-muted-foreground">{r.authors} · {r.publication} ({r.year})</div>
              {r.url && (
                <a href={r.url} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline">
                  Visit source <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          ))}
        </div>
      </Card>
    </div>
  )
}
