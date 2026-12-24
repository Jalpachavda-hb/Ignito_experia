/** Main Advanced 3D Physics Virtual Laboratory (14 navigation items, full-screen Ignito Experia theme UI). */
import React, { useEffect, useState } from 'react'
import {
  Atom, Bookmark, BookOpen, CircuitBoard, Cpu, Flame, Focus, Gauge, Home, Layers, Loader2, Magnet, Sun, Waves, Zap, Compass, History, ArrowLeft,
} from 'lucide-react'
import { useNavigate } from '@tanstack/react-router'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { physicsApi } from './api'
import type {
  PhysicsCategory,
  PhysicsConstant,
  PhysicsExperimentDetail,
  PhysicsExperimentSummary,
  PhysicsInstrument,
  PhysicsNavKey,
  PhysicsReference,
  PhysicsSessionSummary,
  PlacedApparatus,
  SavedPhysicsSimulation,
} from './types'
import { MainPhysicsHall3D } from './components/LabEnvironment3D'
import { FallbackPhysicsSVG, isWebGLAvailable, PhysicsErrorBoundary } from './components/PhysicsErrorBoundary'
import { SimulationWorkspace } from './components/SimulationWorkspace'
import { LabSimulationView } from './components/LabSimulationView'
import { InstrumentsWorkbench } from './components/InstrumentsWorkbench'
import { SimulationSessionBar } from '@/components/lab-session/SimulationSessionBar'
import {
  ExperimentCatalogueView,
  LearningResourcesView,
  MySimulationsView,
  SavedExperimentsView,
} from './components/LabViews'

const NAV_ITEMS: { key: PhysicsNavKey; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { key: 'home', label: 'Home', icon: Home },
  { key: 'catalogue', label: 'Experiment Catalogue', icon: Layers },
  { key: 'mechanics', label: 'Mechanics Lab', icon: Gauge },
  { key: 'electricity', label: 'Electricity Lab', icon: Zap },
  { key: 'magnetism', label: 'Magnetism Lab', icon: Magnet },
  { key: 'optics', label: 'Optics Lab', icon: Sun },
  { key: 'waves', label: 'Waves & Sound Lab', icon: Waves },
  { key: 'thermodynamics', label: 'Thermodynamics Lab', icon: Flame },
  { key: 'modern', label: 'Modern Physics Lab', icon: Atom },
  { key: 'electronics', label: 'Electronics Lab', icon: Cpu },
  { key: 'laser-optics', label: 'Laser Optics Lab', icon: Focus },
  { key: 'solid-state', label: 'Solid State Physics Lab', icon: CircuitBoard },
  { key: 'instruments', label: 'Measurement Instruments', icon: Compass },
  { key: 'my-simulations', label: 'My Simulations', icon: History },
  { key: 'saved', label: 'Saved Experiments', icon: Bookmark },
  { key: 'resources', label: 'Learning Resources', icon: BookOpen },
]

const BRANCH_KEYS = new Set<PhysicsNavKey>(['mechanics', 'electricity', 'magnetism', 'optics', 'waves', 'thermodynamics', 'modern', 'electronics', 'laser-optics', 'solid-state'])

export default function PhysicsVirtualLab() {
  const navigate = useNavigate()
  const [activeNav, setActiveNav] = useState<PhysicsNavKey>('home')
  const [loading, setLoading] = useState(true)
  const [categories, setCategories] = useState<PhysicsCategory[]>([])
  const [experiments, setExperiments] = useState<PhysicsExperimentSummary[]>([])
  const [instruments, setInstruments] = useState<PhysicsInstrument[]>([])
  const [constants, setConstants] = useState<PhysicsConstant[]>([])
  const [references, setReferences] = useState<PhysicsReference[]>([])
  const [sessions, setSessions] = useState<PhysicsSessionSummary[]>([])
  const [saved, setSaved] = useState<SavedPhysicsSimulation[]>([])

  const [activeExp, setActiveExp] = useState<PhysicsExperimentDetail | null>(null)
  const [launchParams, setLaunchParams] = useState<Record<string, number> | undefined>()
  const [launchLayout, setLaunchLayout] = useState<PlacedApparatus[] | undefined>()
  const [opening, setOpening] = useState(false)

  const loadAll = async () => {
    setLoading(true)
    try {
      const [cats, exps, inst, cr] = await Promise.all([
        physicsApi.getCategories(),
        physicsApi.getExperiments(),
        physicsApi.getInstruments(),
        physicsApi.getConstantsAndRefs(),
      ])
      setCategories(cats)
      setExperiments(exps)
      setInstruments(inst)
      setConstants(cr.constants)
      setReferences(cr.references)
    } catch {
      toast.error('Could not load physics laboratory catalog from server.')
    } finally {
      setLoading(false)
    }
  }

  const refreshUserLists = async () => {
    const [sess, sv] = await Promise.all([
      physicsApi.getRecentSessions().catch(() => []),
      physicsApi.getSavedSimulations().catch(() => []),
    ])
    setSessions(sess)
    setSaved(sv)
  }

  useEffect(() => {
    loadAll()
    refreshUserLists()
  }, [])

  const openExperiment = async (id: string, params?: Record<string, number>, layout?: PlacedApparatus[]) => {
    setOpening(true)
    try {
      const detail = await physicsApi.getExperiment(id)
      setLaunchParams(params)
      setLaunchLayout(layout)
      setActiveExp(detail)
    } catch {
      toast.error('Unable to open experiment workspace.')
    } finally {
      setOpening(false)
    }
  }

  const handleDeleteSaved = async (id: number) => {
    try {
      await physicsApi.deleteSavedSimulation(id)
      setSaved((prev) => prev.filter((x) => x.id !== id))
      toast.success('Removed saved configuration')
    } catch {
      toast.error('Failed to delete saved simulation')
    }
  }

  return (
    <div className="flex h-screen overflow-hidden bg-background text-foreground">
      {/* Dedicated Single Physics Lab Navigation Sidebar */}
      <aside className="hidden h-full w-64 shrink-0 flex-col border-r border-border bg-card lg:flex">
        <div className="border-b border-border p-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm shadow-primary/20">
              <Atom className="h-5 w-5" />
            </div>
            <div>
              <div className="text-sm font-extrabold tracking-tight text-foreground">Physics Lab 3D</div>
              <div className="text-[10px] font-semibold text-primary">Simulation Platform</div>
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            className="mt-3 w-full justify-start border-border text-xs font-medium text-muted-foreground hover:border-primary/40 hover:bg-primary/5 hover:text-primary"
            onClick={() => navigate({ to: '/student/my-labs' })}
          >
            <ArrowLeft className="mr-1.5 h-3.5 w-3.5" /> Back to My Labs
          </Button>
        </div>

        <nav className="flex-1 space-y-0.5 overflow-y-auto p-2.5">
          {NAV_ITEMS.map(({ key, label, icon: Icon }) => {
            const active = !activeExp && activeNav === key
            return (
              <button
                key={key}
                type="button"
                onClick={() => { setActiveExp(null); setActiveNav(key) }}
                className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-primary text-primary-foreground shadow-xs shadow-primary/20'
                    : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{label}</span>
              </button>
            )
          })}
        </nav>

        <div className="border-t border-border p-3 text-[10px] font-medium text-muted-foreground">
          {experiments.length} simulations · {categories.length} 3D branches · SI engine
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex h-full flex-1 flex-col min-w-0 overflow-hidden bg-muted/30">
        <SimulationSessionBar labLabel="Physics Virtual Lab" />
        {/* Header & compact mobile navigation */}
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-card px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              size="sm"
              className="h-8 px-2 text-xs text-muted-foreground lg:hidden"
              onClick={() => navigate({ to: '/student/my-labs' })}
            >
              <ArrowLeft className="mr-1 h-3.5 w-3.5" /> My Labs
            </Button>
            <h1 className="text-base font-extrabold text-foreground sm:text-lg">
              {activeExp ? activeExp.title : NAV_ITEMS.find((n) => n.key === activeNav)?.label}
            </h1>
            <Badge variant="outline" className="border-primary/25 bg-primary/10 text-[10px] font-semibold text-primary">
              Interactive 3D Simulations
            </Badge>
          </div>
          <select
            value={activeNav}
            onChange={(e) => { setActiveExp(null); setActiveNav(e.target.value as PhysicsNavKey) }}
            className="h-8 rounded-lg border border-border bg-card px-2.5 text-xs font-medium text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30 lg:hidden"
          >
            {NAV_ITEMS.map((n) => <option key={n.key} value={n.key}>{n.label}</option>)}
          </select>
        </header>

        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          {loading || opening ? (
            <div className="flex h-64 flex-col items-center justify-center gap-2 text-muted-foreground">
              <Loader2 className="h-7 w-7 animate-spin text-primary" />
              <span className="text-xs font-medium">{opening ? 'Opening 3D simulation workspace...' : 'Loading Physics Virtual Laboratory...'}</span>
            </div>
          ) : activeExp?.metadata?.simId ? (
            <LabSimulationView experiment={activeExp} onBack={() => setActiveExp(null)} />
          ) : activeExp ? (
            <SimulationWorkspace
              experiment={activeExp}
              initialParams={launchParams}
              initialLayout={launchLayout}
              onBack={() => setActiveExp(null)}
              onSaved={refreshUserLists}
            />
          ) : activeNav === 'home' ? (
            <div className="space-y-6">
              <div className="flex flex-col justify-between gap-3 rounded-2xl border border-border bg-card p-5 shadow-2xs sm:flex-row sm:items-center">
                <div>
                  <h2 className="text-xl font-extrabold text-foreground">Advanced 3D Physics Virtual Laboratory</h2>
                  <p className="mt-1 max-w-2xl text-xs text-muted-foreground sm:text-sm">
                    Explore {experiments.length} university-level physics simulations across {categories.length} laboratory branches with real-time SI engines, virtual measurement instruments, and live data graphs.
                  </p>
                </div>
                <Button onClick={() => setActiveNav('catalogue')} className="shrink-0 bg-primary text-primary-foreground shadow-sm shadow-primary/20 hover:bg-primary/90">
                  Browse All {experiments.length} Experiments
                </Button>
              </div>

              {isWebGLAvailable() ? (
                <PhysicsErrorBoundary fallback={<FallbackPhysicsSVG title="Main Physics Hall" visual={{ type: 'pendulum', angleRad: 0.35 }} readings={{ branches: categories.length, simulations: experiments.length }} />}>
                  <MainPhysicsHall3D categories={categories} onSelectBranch={(id) => setActiveNav(id as PhysicsNavKey)} />
                </PhysicsErrorBoundary>
              ) : (
                <FallbackPhysicsSVG title="Main Physics Hall" visual={{ type: 'pendulum', angleRad: 0.35 }} readings={{ branches: categories.length, simulations: experiments.length }} />
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {categories.map((cat) => (
                  <Card
                    key={cat.id}
                    onClick={() => setActiveNav(cat.id as PhysicsNavKey)}
                    className="cursor-pointer border-border bg-card p-4 transition hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md"
                  >
                    <div className="flex items-center justify-between">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: cat.accentColor }} />
                      <Badge variant="outline" className="border-border bg-secondary/60 text-[10px] font-semibold text-foreground">{cat.experimentCount} sims</Badge>
                    </div>
                    <h3 className="mt-2.5 text-sm font-bold text-foreground">{cat.name}</h3>
                    <p className="mt-1 line-clamp-2 text-[11px] text-muted-foreground">{cat.description}</p>
                  </Card>
                ))}
              </div>
            </div>
          ) : activeNav === 'catalogue' ? (
            <ExperimentCatalogueView categories={categories} experiments={experiments} onOpenExperiment={(id) => openExperiment(id)} />
          ) : BRANCH_KEYS.has(activeNav) ? (
            <ExperimentCatalogueView
              key={activeNav}
              categories={categories}
              experiments={experiments}
              initialCategory={activeNav}
              onOpenExperiment={(id) => openExperiment(id)}
            />
          ) : activeNav === 'instruments' ? (
            <InstrumentsWorkbench instruments={instruments} />
          ) : activeNav === 'my-simulations' ? (
            <MySimulationsView sessions={sessions} onOpen={(expId, p) => openExperiment(expId, p)} />
          ) : activeNav === 'saved' ? (
            <SavedExperimentsView saved={saved} onOpen={(s) => openExperiment(s.experimentId, s.parameters, s.apparatusLayout)} onDelete={handleDeleteSaved} />
          ) : (
            <LearningResourcesView constants={constants} references={references} />
          )}
        </div>
      </main>
    </div>
  )
}
