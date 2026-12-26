import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft, CheckCircle2, Eye, Grid3x3, Move, Pause, Play, Plus, RotateCcw, Save, Square, Trash2, Compass, BookmarkPlus, Table2,
} from 'lucide-react'
import {
  CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip as ReTooltip, XAxis, YAxis,
} from 'recharts'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { physicsApi } from '../api'
import { evaluatePhysics, formatSIValue, generateGraphSeries } from '../engine/physicsEngine'
import type { PhysicsExperimentDetail, PlacedApparatus } from '../types'
import { FallbackPhysicsSVG, isWebGLAvailable, PhysicsErrorBoundary } from './PhysicsErrorBoundary'
import { SimulationScene3D } from './SimulationScene3D'

interface Props {
  experiment: PhysicsExperimentDetail
  initialParams?: Record<string, number>
  initialLayout?: PlacedApparatus[]
  onBack: () => void
  onSaved?: () => void
}

export function SimulationWorkspace({ experiment, initialParams, initialLayout, onBack, onSaved }: Props) {
  const defaultParams = useMemo(() => {
    const base = Object.fromEntries((experiment.params || []).map((p) => [p.key, Number(p.defaultValue)]))
    return { ...base, ...(initialParams || {}) }
  }, [experiment, initialParams])

  const [params, setParams] = useState<Record<string, number>>(defaultParams)
  const [simTime, setSimTime] = useState(0)
  const [running, setRunning] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [showVectors, setShowVectors] = useState(true)
  const [showGrid, setShowGrid] = useState(true)
  const [useFallback, setUseFallback] = useState(() => !isWebGLAvailable())
  const [cameraKey, setCameraKey] = useState(0)
  const [sessionId, setSessionId] = useState<string | undefined>()
  const [dragOver, setDragOver] = useState(false)
  const [saveName, setSaveName] = useState(`${experiment.title} Config`)
  const [saving, setSaving] = useState(false)
  const [showTable, setShowTable] = useState(false)
  const [liveSeries, setLiveSeries] = useState<Record<string, number>[]>([])
  const [obsList, setObsList] = useState<{ time: number; key: string; val: string }[]>([])

  const [placed, setPlaced] = useState<PlacedApparatus[]>(() => {
    if (initialLayout && initialLayout.length > 0) return initialLayout
    return (experiment.equipment || []).slice(0, 4).map((eq, i) => ({
      instanceId: `${eq.id}-${i}`,
      equipmentId: eq.id,
      name: eq.name,
      modelKey: eq.modelKey || eq.id.replace(/-/g, '_'),
      position: [i * 1.15 - 3.6, 0, -1.65],
      rotation: [0, 0, 0],
      snapped: true,
    }))
  })
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const lastSampleRef = useRef(-1)

  useEffect(() => {
    setParams(defaultParams)
    setSimTime(0)
    setRunning(false)
    setLiveSeries(generateGraphSeries(experiment.engineKey, experiment.solverKey, defaultParams, 6, 36))
    physicsApi.startSession(experiment.id, defaultParams).then((res) => {
      if (res?.session?.id) setSessionId(res.session.id)
    }).catch(() => { /* offline/guest fallback still runs full physics locally */ })
  }, [experiment.id, experiment.engineKey, experiment.solverKey, defaultParams])

  const simState = useMemo(
    () => evaluatePhysics(experiment.engineKey, experiment.solverKey, params, simTime),
    [experiment.engineKey, experiment.solverKey, params, simTime],
  )

  const handleTick = useCallback((dt: number) => {
    setSimTime((prev) => {
      const next = prev + dt
      if (next - lastSampleRef.current >= 0.12) {
        lastSampleRef.current = next
        const st = evaluatePhysics(experiment.engineKey, experiment.solverKey, params, next)
        setLiveSeries((old) => [...old.slice(-80), { t: Number(next.toFixed(2)), ...st.readings }])
      }
      return next
    })
  }, [experiment.engineKey, experiment.solverKey, params])

  const updateParam = (key: string, val: number) => {
    setParams((prev) => {
      const next = { ...prev, [key]: val }
      if (!running) {
        setLiveSeries(generateGraphSeries(experiment.engineKey, experiment.solverKey, next, 6, 36))
      }
      return next
    })
  }

  const handleReset = () => {
    setRunning(false)
    setSimTime(0)
    lastSampleRef.current = -1
    setParams(defaultParams)
    setLiveSeries(generateGraphSeries(experiment.engineKey, experiment.solverKey, defaultParams, 6, 36))
    if (sessionId) physicsApi.resetSession(sessionId, experiment.id).catch(() => {})
    toast.info('Simulation reset to initial conditions')
  }

  const handleStop = () => {
    setRunning(false)
    if (sessionId) {
      physicsApi.updateSession({ sessionId, status: 'STOPPED', parameters: params, layout: placed, simulationTime: simTime, speed }).catch(() => {})
    }
  }

  const addEquipment = (eq: PhysicsExperimentDetail['equipment'][number]) => {
    const idx = placed.length
    const item: PlacedApparatus = {
      instanceId: `${eq.id}-${Date.now()}`,
      equipmentId: eq.id,
      name: eq.name,
      modelKey: eq.modelKey || eq.id.replace(/-/g, '_'),
      position: [((idx % 5) - 2) * 1.1, 0, idx % 2 === 0 ? -1.55 : 1.55],
      rotation: [0, 0, 0],
      snapped: true,
    }
    setPlaced((prev) => [...prev, item])
    setSelectedId(item.instanceId)
    toast.success(`Placed ${eq.name} on bench`)
  }

  const moveSelected = (dx: number, dz: number, dRot = 0) => {
    if (!selectedId) return
    setPlaced((prev) => prev.map((it) => it.instanceId !== selectedId ? it : {
      ...it,
      position: [Math.max(-4.5, Math.min(4.5, it.position[0] + dx)), 0, Math.max(-1.95, Math.min(1.95, it.position[2] + dz))],
      rotation: [0, it.rotation[1] + dRot, 0],
    }))
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setDragOver(false)
    const eqId = e.dataTransfer.getData('text/physics-eq')
    const found = experiment.equipment.find((x) => x.id === eqId)
    if (found) addEquipment(found)
  }

  const handleSave = async () => {
    setSaving(true)
    try {
      await physicsApi.saveSimulation({
        sessionId,
        experimentId: experiment.id,
        name: saveName.trim() || `${experiment.title} Config`,
        parameters: params,
        apparatusLayout: placed,
        instruments: experiment.config?.instruments || [],
        simulationTime: simTime,
        stateSummary: simState.readings,
      })
      toast.success('Simulation configuration saved to MySQL')
      onSaved?.()
    } catch {
      toast.error('Could not save simulation. Please check your connection.')
    } finally {
      setSaving(false)
    }
  }

  const handleRecordObservation = async () => {
    const entries = Object.entries(simState.readings).slice(0, 3)
    const first = entries[0]
    if (!first) return
    setObsList((prev) => [{ time: Number(simTime.toFixed(2)), key: first[0], val: formatSIValue(first[1]) }, ...prev].slice(0, 20))
    if (sessionId) {
      await physicsApi.recordMeasurement({
        sessionId,
        experimentId: experiment.id,
        measurementKey: first[0],
        label: first[0],
        numericValue: first[1],
        formattedValue: formatSIValue(first[1]),
        unit: '',
        simulationTime: simTime,
      }).catch(() => {})
    }
    toast.success('Observation recorded')
  }

  const activeGraph = experiment.graphs?.[0]
  const selectedItem = placed.find((x) => x.instanceId === selectedId) || null

  return (
    <div className="flex h-full min-h-[calc(100vh-4.5rem)] flex-col gap-3">
      {/* Top workspace bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-4 py-2.5 shadow-2xs">
        <div className="flex items-center gap-3 min-w-0">
          <Button variant="ghost" size="sm" onClick={onBack} className="shrink-0 text-muted-foreground hover:text-foreground">
            <ArrowLeft className="mr-1.5 h-4 w-4" /> Back
          </Button>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="truncate text-sm font-bold text-foreground sm:text-base">{experiment.title}</h2>
              <Badge variant="outline" className="hidden sm:inline-flex border-primary/25 bg-primary/10 text-primary text-[10px]">{experiment.difficulty}</Badge>
              <Badge variant="outline" className="hidden md:inline-flex border-border text-[10px]">{experiment.modelType.replace(/_/g, ' ')}</Badge>
            </div>
            <p className="truncate text-[11px] text-muted-foreground">{experiment.categoryName} · Pure SI Interactive Simulation</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-lg bg-secondary px-2.5 py-1 font-mono text-xs font-semibold text-foreground">
            t = {simTime.toFixed(2)} s
          </span>
          <Button size="sm" variant="outline" onClick={() => setShowVectors((v) => !v)} className={showVectors ? 'border-primary/40 bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary' : ''}>
            <Compass className="mr-1 h-3.5 w-3.5" /> Vectors
          </Button>
          <Button size="sm" variant="outline" onClick={() => setShowGrid((g) => !g)} className={showGrid ? 'border-primary/40 bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary' : ''}>
            <Grid3x3 className="mr-1 h-3.5 w-3.5" /> Grid
          </Button>
          <Button size="sm" variant="outline" onClick={() => setUseFallback((f) => !f)}>
            <Eye className="mr-1 h-3.5 w-3.5" /> {useFallback ? '3D View' : '2D SVG'}
          </Button>
          <Button size="sm" variant="outline" onClick={() => setCameraKey((k) => k + 1)}>
            <RotateCcw className="mr-1 h-3.5 w-3.5" /> Camera
          </Button>
        </div>
      </div>

      {/* Main 3-column workbench: LEFT (theory/equipment) | CENTER (3D scene) | RIGHT (controls) */}
      <div className="grid flex-1 grid-cols-1 gap-3 lg:grid-cols-12">
        {/* LEFT PANEL */}
        <aside className="flex max-h-[540px] flex-col overflow-hidden rounded-xl border border-border bg-card lg:col-span-3">
          <Tabs defaultValue="theory" className="flex h-full flex-col">
            <TabsList className="grid w-full grid-cols-3 rounded-none border-b border-border bg-secondary/60">
              <TabsTrigger value="theory" className="text-xs">Theory</TabsTrigger>
              <TabsTrigger value="equipment" className="text-xs">Apparatus</TabsTrigger>
              <TabsTrigger value="steps" className="text-xs">Steps</TabsTrigger>
            </TabsList>
            <TabsContent value="theory" className="flex-1 space-y-3 overflow-y-auto p-3 text-xs">
              <div>
                <p className="font-semibold text-foreground">Objective</p>
                <p className="mt-1 leading-relaxed text-muted-foreground">{experiment.theory?.objective || experiment.summary}</p>
              </div>
              <div>
                <p className="font-semibold text-foreground">Governing Equations</p>
                <div className="mt-1.5 space-y-1.5">
                  {experiment.equations.map((eq, i) => (
                    <div key={i} className="rounded-lg border border-primary/20 bg-primary/5 px-2.5 py-1.5">
                      <div className="text-[10px] font-semibold text-primary">{eq.label}</div>
                      <div className="font-mono text-xs font-bold text-foreground">{eq.formula}</div>
                    </div>
                  ))}
                </div>
              </div>
              {experiment.theory?.modelCaveats && (
                <div className="rounded-lg border border-amber-300/70 bg-amber-50/70 dark:border-amber-800 dark:bg-amber-950/30 p-2 text-[11px] text-amber-800 dark:text-amber-300">
                  <strong>Model note:</strong> {experiment.theory.modelCaveats}
                </div>
              )}
              {experiment.references?.length > 0 && (
                <div>
                  <p className="font-semibold text-foreground">References</p>
                  <ul className="mt-1 space-y-1 text-[11px] text-muted-foreground">
                    {experiment.references.slice(0, 3).map((r, i) => (
                      <li key={i}>• {r.title} ({r.authors})</li>
                    ))}
                  </ul>
                </div>
              )}
            </TabsContent>
            <TabsContent value="equipment" className="flex-1 space-y-2 overflow-y-auto p-3">
              <p className="text-[11px] text-muted-foreground">Drag equipment onto the 3D bench or click <strong className="text-foreground">+ Place</strong> for accessible placement.</p>
              {experiment.equipment.map((eq) => (
                <div
                  key={eq.id}
                  draggable
                  onDragStart={(e) => e.dataTransfer.setData('text/physics-eq', eq.id)}
                  className="flex cursor-grab items-center justify-between gap-2 rounded-lg border border-border bg-secondary/50 p-2 hover:border-primary/40"
                >
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-foreground">{eq.name}</div>
                    <div className="truncate text-[10px] text-muted-foreground">{eq.group}</div>
                  </div>
                  <Button size="sm" variant="outline" className="h-7 px-2 text-[10px]" onClick={() => addEquipment(eq)}>
                    <Plus className="mr-0.5 h-3 w-3" /> Place
                  </Button>
                </div>
              ))}
              {selectedItem && (
                <div className="mt-2 space-y-1.5 rounded-lg border border-primary/25 bg-primary/5 p-2.5">
                  <div className="flex items-center justify-between text-xs font-semibold text-primary">
                    <span className="flex items-center gap-1"><Move className="h-3.5 w-3.5" /> {selectedItem.name}</span>
                    <button onClick={() => { setPlaced((p) => p.filter((x) => x.instanceId !== selectedId)); setSelectedId(null) }} className="text-destructive"><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    <Button size="sm" variant="outline" className="h-6 text-[10px]" onClick={() => moveSelected(-0.35, 0)}>← X</Button>
                    <Button size="sm" variant="outline" className="h-6 text-[10px]" onClick={() => moveSelected(0, -0.35)}>↑ Z</Button>
                    <Button size="sm" variant="outline" className="h-6 text-[10px]" onClick={() => moveSelected(0.35, 0)}>X →</Button>
                    <Button size="sm" variant="outline" className="h-6 text-[10px]" onClick={() => moveSelected(0, 0, Math.PI / 6)}>Rotate</Button>
                    <Button size="sm" variant="outline" className="h-6 text-[10px]" onClick={() => moveSelected(0, 0.35)}>↓ Z</Button>
                  </div>
                </div>
              )}
            </TabsContent>
            <TabsContent value="steps" className="flex-1 space-y-2 overflow-y-auto p-3 text-xs">
              {experiment.steps.map((s) => (
                <div key={s.stepNumber} className="rounded-lg border border-border bg-secondary/50 p-2.5">
                  <div className="font-semibold text-primary">{s.stepNumber}. {s.title}</div>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">{s.instruction}</p>
                </div>
              ))}
            </TabsContent>
          </Tabs>
        </aside>

        {/* CENTER 3D VIEWPORT */}
        <section
          className={`relative h-[460px] overflow-hidden rounded-xl border-2 bg-secondary/40 lg:col-span-6 lg:h-[540px] ${
            dragOver ? 'border-primary ring-2 ring-primary/25' : 'border-border'
          }`}
          onDragOver={(e) => { e.preventDefault(); setDragOver(true) }}
          onDragLeave={() => setDragOver(false)}
          onDrop={handleDrop}
        >
          {dragOver && (
            <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-primary/10">
              <div className="rounded-xl border-2 border-dashed border-primary bg-card/95 px-4 py-2 text-sm font-semibold text-primary shadow">
                Drop equipment onto laboratory bench
              </div>
            </div>
          )}
          {useFallback ? (
            <FallbackPhysicsSVG title={experiment.title} visual={simState.visual} readings={simState.readings} />
          ) : (
            <PhysicsErrorBoundary fallback={<FallbackPhysicsSVG title={experiment.title} visual={simState.visual} readings={simState.readings} />}>
              <SimulationScene3D
                simState={simState}
                running={running}
                speed={speed}
                onTick={handleTick}
                placed={placed}
                selectedId={selectedId}
                onSelect={setSelectedId}
                showVectors={showVectors}
                showGrid={showGrid}
                cameraKey={cameraKey}
              />
            </PhysicsErrorBoundary>
          )}
          <div className="pointer-events-none absolute bottom-2.5 left-2.5 rounded-lg border border-border/60 bg-card/90 px-2.5 py-1 text-[10px] font-medium text-muted-foreground shadow-sm">
            {running ? 'RUNNING' : 'PAUSED'} · {placed.length} bench item(s) · Drag to orbit, scroll to zoom
          </div>
        </section>

        {/* RIGHT CONTROLS PANEL */}
        <aside className="flex max-h-[540px] flex-col gap-3 overflow-y-auto rounded-xl border border-border bg-card p-3.5 lg:col-span-3">
          <div>
            <p className="mb-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">Simulation Controls</p>
            <div className="grid grid-cols-2 gap-1.5">
              <Button size="sm" onClick={() => setRunning((r) => !r)} className="bg-primary text-primary-foreground hover:bg-primary/90">
                {running ? <><Pause className="mr-1 h-3.5 w-3.5" /> Pause</> : <><Play className="mr-1 h-3.5 w-3.5" /> {simTime > 0 ? 'Resume' : 'Start'}</>}
              </Button>
              <Button size="sm" variant="outline" onClick={handleStop}>
                <Square className="mr-1 h-3.5 w-3.5" /> Stop
              </Button>
              <Button size="sm" variant="outline" onClick={handleReset}>
                <RotateCcw className="mr-1 h-3.5 w-3.5" /> Reset
              </Button>
              <Button size="sm" variant="outline" onClick={handleRecordObservation}>
                <BookmarkPlus className="mr-1 h-3.5 w-3.5" /> Record
              </Button>
            </div>
            <div className="mt-2.5 flex items-center justify-between text-[11px]">
              <span className="font-medium text-muted-foreground">Speed</span>
              <div className="flex gap-1">
                {[0.25, 0.5, 1, 2, 4].map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    onClick={() => setSpeed(sp)}
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold cursor-pointer ${speed === sp ? 'bg-primary text-primary-foreground' : 'bg-secondary text-muted-foreground hover:text-foreground'}`}
                  >
                    {sp}×
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="border-t border-border pt-3">
            <p className="mb-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">Parameters (SI)</p>
            <div className="space-y-3">
              {experiment.params.map((p) => {
                const val = params[p.key] ?? p.defaultValue
                if (p.inputType === 'toggle') {
                  return (
                    <label key={p.key} className="flex items-center justify-between rounded-lg border border-border px-2.5 py-1.5 text-xs">
                      <span className="font-medium text-foreground">{p.label}</span>
                      <input type="checkbox" checked={Boolean(val)} onChange={(e) => updateParam(p.key, e.target.checked ? 1 : 0)} className="h-4 w-4 accent-primary" />
                    </label>
                  )
                }
                return (
                  <div key={p.key} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-foreground">{p.label}</span>
                      <span className="font-mono font-semibold text-primary">
                        {formatSIValue(val, (p.stepValue ?? 0.1) < 0.1 ? 2 : 1)} {p.unit}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={p.minValue ?? 0}
                      max={p.maxValue ?? 100}
                      step={p.stepValue ?? 0.1}
                      value={val}
                      onChange={(e) => updateParam(p.key, Number(e.target.value))}
                      className="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-secondary accent-primary"
                    />
                  </div>
                )
              })}
            </div>
          </div>

          <div className="border-t border-border pt-3 space-y-2">
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Save Configuration</p>
            <Input value={saveName} onChange={(e) => setSaveName(e.target.value)} className="h-8 text-xs" placeholder="Configuration name" />
            <Button size="sm" variant="outline" className="w-full" disabled={saving} onClick={handleSave}>
              <Save className="mr-1.5 h-3.5 w-3.5" /> {saving ? 'Saving...' : 'Save Experiment'}
            </Button>
          </div>
        </aside>
      </div>

      {/* BOTTOM PANEL: Live Measurements + Graphs */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        <div className="rounded-xl border border-border bg-card p-3.5 lg:col-span-5">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Live Instrument Readings</p>
            <span className="flex items-center gap-1 text-[10px] font-medium text-emerald-700 dark:text-emerald-400"><CheckCircle2 className="h-3 w-3" /> Engine synced</span>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {Object.entries(simState.readings).slice(0, 6).map(([k, v]) => (
              <div key={k} className="rounded-lg border border-border bg-secondary/50 px-2.5 py-2">
                <div className="truncate text-[10px] font-medium text-muted-foreground">{k}</div>
                <div className="font-mono text-sm font-bold text-foreground">{formatSIValue(v)}</div>
              </div>
            ))}
          </div>
          {obsList.length > 0 && (
            <div className="mt-2.5 max-h-24 overflow-y-auto rounded-lg border border-border p-2 text-[10px] font-mono text-muted-foreground">
              {obsList.map((o, i) => <div key={i}>t={o.time}s · {o.key} = {o.val}</div>)}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-border bg-card p-3.5 lg:col-span-7">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              {activeGraph?.title || 'Live Physics Graph'}
            </p>
            <div className="flex items-center gap-1.5">
              <Button size="sm" variant="ghost" className="h-6 px-2 text-[10px]" onClick={() => setShowTable((x) => !x)}>
                <Table2 className="mr-1 h-3 w-3" /> {showTable ? 'Graph' : 'Table'}
              </Button>
              <Button size="sm" variant="ghost" className="h-6 px-2 text-[10px]" onClick={() => setLiveSeries([])}>
                Clear
              </Button>
              <Button size="sm" variant="ghost" className="h-6 px-2 text-[10px]" onClick={() => setLiveSeries(generateGraphSeries(experiment.engineKey, experiment.solverKey, params, 6, 36))}>
                Refresh Curve
              </Button>
            </div>
          </div>
          {showTable ? (
            <div className="max-h-44 overflow-auto rounded-lg border border-border">
              <table className="w-full text-left text-[11px] font-mono">
                <thead className="sticky top-0 bg-secondary text-muted-foreground">
                  <tr><th className="p-1.5">{activeGraph?.xLabel || 't'}</th><th className="p-1.5">{activeGraph?.yLabel || 'y'}</th></tr>
                </thead>
                <tbody>
                  {liveSeries.slice(-20).map((row, idx) => (
                    <tr key={idx} className="border-t border-border">
                      <td className="p-1.5">{formatSIValue(row[activeGraph?.xKey || 't'] ?? 0, 2)}</td>
                      <td className="p-1.5">{formatSIValue(row[activeGraph?.yKey || 'value'] ?? 0, 3)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={liveSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey={activeGraph?.xKey || 't'} tick={{ fontSize: 10 }} label={{ value: `${activeGraph?.xLabel || 'Time'} (${activeGraph?.xUnit || 's'})`, position: 'insideBottomRight', offset: -4, fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} width={52} />
                  <ReTooltip contentStyle={{ fontSize: 11, borderRadius: 8 }} />
                  <Line type="monotone" dataKey={activeGraph?.yKey || 't'} stroke={activeGraph?.color || '#be2126'} strokeWidth={2.2} dot={false} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
