/**
 * The laboratory session in the browser. Every student operation goes through dispatch(), which
 * runs the same engine the server uses; the resulting action log is what is saved and graded.
 */
import { create } from 'zustand'
import { createDataset } from '@chemistry/engine/dataset.js'
import { applyToRun, containsUnknown, createRun } from '@chemistry/engine/ExperimentResultEngine.js'
import { LIMITS } from '@chemistry/engine/SimulationEngine.js'
import { liquidView } from '@chemistry/engine/LiquidVisualizationEngine.js'
import { chemistryApi } from './api'

const FREE = { id: null, title: 'Free workspace', workspace: 'bench', steps: [], calculations: [], questions: [], setup: [], unknowns: [], chemicals: [], equipment: [], safety: [], world: {} }
const NEEDS_PROTECTION = new Set(['addChemical', 'flameTest', 'meltingPoint', 'ignite'])
const MAX_UNDO = 60
const DEFAULT_TRAY = ['water', 'hcl', 'naoh', 'nacl', 'cuso4', 'agno3', 'ki', 'mg', 'caco3', 'phenolphthalein', 'universal']
const TRAY_KEY = 'chemistry-lab-shelf'
const MAX_TRAY = 14
const readTray = () => { try { const t = JSON.parse(localStorage.getItem(TRAY_KEY)); return Array.isArray(t) ? t.filter((x) => typeof x === 'string').slice(0, MAX_TRAY) : DEFAULT_TRAY } catch { return DEFAULT_TRAY } }
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const emptyAnswers = () => ({ calculations: {}, quiz: {}, conclusion: '' })

/** True while something on the bench is still changing; the clock rests otherwise. */
export function isActive(world) {
  if (world.cell.loadOhm && world.cell.wired) return true
  for (const s of Object.values(world.stations)) if (s.on || s.rpm > 0 || (s.vesselId && Math.abs(s.tempC - world.ambientC) > 1)) return true
  return Object.values(world.vessels).some(
    (v) =>
      v.ignited || v.dirty || v.handStir > 0 || Math.abs(v.tempC - world.ambientC) > 0.2 || v.mixed < 0.99 ||
      Object.keys(v.und).length > 0 || Object.keys(v.gasPending).length > 0 || Object.values(v.rates || {}).some((r) => Math.abs(r) > 1e-9) ||
      Object.values(v.suspended).some((x) => x > 0.02)
  )
}

/** Temperature history of each container for the live graph: at most 300 points, thinned evenly. */
function recordTemps(temps, world) {
  const out = {}
  for (const id of world.order) {
    let rows = temps[id] || []
    const last = rows[rows.length - 1]
    if (!last || (world.time - last[0] >= 2 && (Math.abs(world.vessels[id].tempC - last[1]) > 0.05 || world.time - last[0] >= 30))) rows = [...rows, [world.time, Number(world.vessels[id].tempC.toFixed(2))]]
    out[id] = rows.length > 300 ? rows.filter((_, i) => i % 2 === 0 || i === rows.length - 1) : rows
  }
  return out
}

/** Adds an action to the log; waiting time is kept as one entry. Returns the first changed index. */
function append(log, action) {
  const last = log[log.length - 1]
  if (action.type === 'advance' && last?.type === 'advance' && Boolean(last.assisted) === Boolean(action.assisted) && last.seconds + action.seconds <= LIMITS.maxAdvance) {
    log[log.length - 1] = { ...last, seconds: last.seconds + action.seconds }
    return log.length - 1
  }
  log.push(action)
  return log.length - 1
}

export const useLab = create((set, get) => ({
  ds: null,
  loadError: null,
  run: null,
  attempt: null, // { id, unknowns, status, notes, startedAt } or null in the free workspace
  answers: emptyAnswers(),
  log: [],
  undoStack: [],
  dirtyFrom: null, // first log index the server does not have yet
  answersDirty: false,
  saveState: 'saved', // saved | saving | offline
  rev: 0, // bumped after every change, because elapsed time updates the world in place
  playing: true,
  speed: 1,
  busy: null, // text shown while a guided step, a skip or a replay is running
  selected: null, // { kind: 'vessel'|'station', id }
  notice: null, // { level, message }
  fx: null, // short-lived animation of the last operation
  spectrum: null,
  temps: {}, // vesselId -> [[time, tempC], …]
  tray: readTray(), // chemicals on the shelf of the free workspace
  pick: null, // chemical to offer in the add dialog when the workspace opens
  savedId: null,

  /** Returns false when the shelf is full. */
  toggleTray(id) {
    const { tray } = get()
    if (!tray.includes(id) && tray.length >= MAX_TRAY) return false
    const next = tray.includes(id) ? tray.filter((x) => x !== id) : [...tray, id]
    try { localStorage.setItem(TRAY_KEY, JSON.stringify(next)) } catch { /* private browsing: kept for this visit */ }
    set({ tray: next })
    return true
  },
  setPick: (pick) => set({ pick }),

  async loadScience() {
    if (get().ds) return
    set({ loadError: null })
    try {
      const [chemicals, reactions] = await Promise.all([chemistryApi.chemicals(), chemistryApi.reactions()])
      set({ ds: createDataset({ chemicals, reactions }) })
    } catch (e) {
      set({ loadError: e.message || 'The laboratory data could not be loaded.' })
    }
  },

  /** Opens an experiment attempt, or the free workspace, and replays its saved log. */
  async open({ attempt = null, actions = [], savedId = null, cancelled = () => false }) {
    const experiment = attempt?.experiment || FREE
    await get().flush()
    if (cancelled()) return
    let run = createRun(experiment, attempt?.unknowns || {}, get().ds)
    set({
      run, attempt: attempt && { id: attempt.id, unknowns: attempt.unknowns, status: attempt.status, notes: attempt.notes || [], startedAt: attempt.startedAt },
      answers: { ...emptyAnswers(), ...(attempt?.answers || {}) }, log: [], undoStack: [], dirtyFrom: null, answersDirty: false, saveState: 'saved',
      selected: run.world.order.length ? { kind: 'vessel', id: run.world.order[run.world.order.length - 1] } : null, notice: null, fx: null, spectrum: null, playing: true, speed: 1, rev: get().rev + 1, savedId, busy: null, temps: {},
    })
    if (!actions.length) return
    set({ busy: 'Restoring your work…' })
    let last = performance.now()
    for (const a of actions) {
      // Older logs can hold an action the current rules refuse; the server skips it the same way.
      try {
        for (let left = a.type === 'advance' ? a.seconds : 1; left > 0; left -= 30) {
          run = applyToRun(run, a.type === 'advance' ? { ...a, seconds: Math.min(30, left) } : a).run
          if (performance.now() - last > 40) { await wait(0); last = performance.now() }
          if (a.type !== 'advance') break
        }
      } catch { /* refused */ }
      if (cancelled()) { set({ run: null, attempt: null, busy: null }); return }
    }
    set((s) => ({ run, log: [...actions], busy: null, temps: recordTemps({}, run.world), rev: s.rev + 1 }))
  },

  dispatch(action, { silent = false, keepUndo = true } = {}) {
    const { run, log, attempt } = get()
    if (!run || attempt?.status === 'SUBMITTED') return null
    if (!run.world.safety && (NEEDS_PROTECTION.has(action.type) || (action.type === 'setStation' && action.on))) {
      set({ notice: { level: 'safety', message: 'Put on goggles, gloves and a lab coat first.' } })
      return null
    }
    if (log.length >= LIMITS.maxActions) { set({ playing: false, notice: { level: 'blocked', message: 'This session has reached its action limit. Submit it, undo, or reset.' } }); return null }
    try {
      const { run: next, result } = applyToRun(run, action)
      const timePasses = action.type === 'advance'
      set((s) => {
        const newLog = [...s.log]
        const index = append(newLog, action)
        return {
          run: next, log: newLog, temps: recordTemps(s.temps, next.world), rev: s.rev + 1, dirtyFrom: Math.min(s.dirtyFrom ?? index, index),
          undoStack: timePasses || !keepUndo ? s.undoStack : [...s.undoStack.slice(1 - MAX_UNDO), { run, length: log.length, last: log[log.length - 1] }],
          notice: timePasses ? s.notice : null,
          fx: timePasses ? s.fx : effectOf(run, next, action) || s.fx,
        }
      })
      if (result.spectrum) set({ spectrum: { label: next.world.readings[next.world.readings.length - 1].label, rows: result.spectrum } })
      return result
    } catch (e) {
      // The engine explains every refusal in plain words (LabError) or rejects a malformed amount.
      set({ notice: { level: e.level || 'invalid', message: e.message }, ...(action.type === 'advance' ? { playing: false } : {}) })
      if (!silent && e.name !== 'LabError' && !/amount|unit|volume/i.test(e.message)) throw e
      return null
    }
  },

  undo() {
    const { undoStack, log } = get()
    const step = undoStack[undoStack.length - 1]
    if (!step) return
    const restored = [...log.slice(0, step.length)]
    if (step.last) restored[step.length - 1] = step.last
    const from = Math.max(0, step.length - 1)
    set((s) => ({ run: step.run, log: restored, temps: Object.fromEntries(Object.entries(s.temps).map(([id, rows]) => [id, rows.filter(([t]) => t <= step.run.world.time)])), undoStack: undoStack.slice(0, -1), dirtyFrom: Math.min(s.dirtyFrom ?? from, from), rev: s.rev + 1, notice: null, fx: null, selected: keepSelection(s.selected, step.run.world) }))
  },

  reset() {
    const { run } = get()
    set((s) => ({ run: createRun(run.experiment, run.unknowns, s.ds), log: [], temps: {}, undoStack: [], dirtyFrom: 0, rev: s.rev + 1, notice: null, fx: null, spectrum: null, selected: null, busy: null }))
  },

  select: (selected) => set({ selected }),
  dismiss: () => set({ notice: null }),
  notify(level, message) {
    const notice = { level, message }
    set({ notice })
    // Confirmations leave by themselves; warnings stay until they are read.
    if (level === 'done') setTimeout(() => { if (get().notice === notice) set({ notice: null }) }, 4000)
  },
  setPlaying: (playing) => set({ playing }),
  setSpeed: (speed) => set({ speed, playing: true }),

  /** One frame of the running clock (called four times a second). */
  tick(seconds) {
    const { playing, busy, run } = get()
    if (!playing || busy || !run || !isActive(run.world)) return
    get().dispatch({ type: 'advance', seconds: Math.max(1, Math.min(LIMITS.maxAdvance, Math.round(seconds))) }, { silent: true })
  },
  /** Skips ahead in short slices so the page stays responsive. */
  async skip(seconds, extra = {}) {
    const { run } = get()
    set({ busy: `Waiting ${seconds} s of laboratory time…` })
    for (let left = Math.round(seconds); left > 0 && get().run && get().run.experiment === run.experiment; left -= 10) {
      if (!get().dispatch({ type: 'advance', seconds: Math.min(10, left), ...extra }, { silent: true })) break
      await wait(0)
    }
    set({ busy: null })
  },
  /** Demonstrates one procedure step; its actions are marked as assisted. */
  async showStep(index) {
    const { run, busy } = get()
    if (busy) return
    const actions = run.experiment.steps[index].do || []
    const pause = actions.length > 12 ? 90 : 550
    for (const a of actions) {
      if (get().run?.experiment !== run.experiment) break
      if (a.type === 'advance') { await get().skip(a.seconds, { assisted: true }); continue }
      set({ busy: 'Showing this step…' })
      if (!get().dispatch({ ...a, assisted: true })) break
      await wait(pause)
    }
    set({ busy: null })
  },

  setAnswer(part, key, value) {
    set((s) => ({ answersDirty: true, answers: part === 'conclusion' ? { ...s.answers, conclusion: value } : { ...s.answers, [part]: { ...s.answers[part], [key]: value } } }))
  },
  setNotes: (notes) => set((s) => ({ attempt: s.attempt && { ...s.attempt, notes } })),

  /** Sends unsaved work. Safe to call at any time; failures are retried by the autosave. */
  async flush() {
    const { attempt, dirtyFrom, log, answersDirty, answers, saveState } = get()
    if (!attempt || attempt.status !== 'IN_PROGRESS' || saveState === 'saving' || (dirtyFrom == null && !answersDirty)) return
    const from = dirtyFrom ?? log.length
    set({ saveState: 'saving', dirtyFrom: null, answersDirty: false })
    try {
      await chemistryApi.saveActions({ attemptId: attempt.id, from, actions: log.slice(from), answers })
      if (get().attempt?.id === attempt.id) set({ saveState: 'saved' })
    } catch (e) {
      if (get().attempt?.id !== attempt.id) return
      // After a gap the server says how much it has; send everything from there.
      const back = e.payload?.code === 'ACTION_GAP' ? Math.min(from, e.payload.count) : from
      set((s) => ({ saveState: 'offline', dirtyFrom: Math.min(s.dirtyFrom ?? back, back), answersDirty: true }))
    }
  },
  async submit() {
    const { attempt, log, answers } = get()
    const report = await chemistryApi.submit({ attemptId: attempt.id, from: 0, actions: log, answers })
    set((s) => ({ attempt: { ...s.attempt, status: 'SUBMITTED' }, dirtyFrom: null, answersDirty: false, saveState: 'saved', playing: false }))
    return report
  },
}))

const keepSelection = (sel, world) => (sel?.kind === 'vessel' && !world.vessels[sel.id] ? null : sel)

let fxId = 0
/** What to animate for an operation. Colours come from the calculated state, never from a guess. */
function effectOf(before, after, a) {
  const w = after.world
  const colorOf = (world, id) => { const v = world.vessels[id]; const l = v && liquidView(v, after.ds); return l && !l.empty ? l.layers[l.layers.length - 1].color : '#dcecf7' }
  const idOf = (ref) => (typeof ref === 'string' && ref[0] === '@' ? before.world.order.find((k) => before.world.vessels[k].label === ref.slice(1)) : ref)
  const base = { id: ++fxId, at: performance.now() }
  if (a.type === 'transfer') return { ...base, kind: 'pour', fromId: idOf(a.fromId), toId: idOf(a.toId), color: colorOf(before.world, idOf(a.fromId)), filtered: Boolean(a.filtered) }
  if (a.type === 'addChemical') {
    const toId = idOf(a.vesselId)
    const added = w.vessels[toId].added
    const { form, chemicalId } = added[added.length - 1]
    const solid = form === 'solid'
    const chem = after.ds.chemicalById[chemicalId]
    return { ...base, kind: 'add', toId, form, color: solid ? chem.forms.solid.color || after.ds.PHASES[after.ds.solidPhaseOf(chem)]?.color || '#f4f4f4' : '#dcecf7' }
  }
  if (a.type === 'flameTest') return { ...base, kind: 'flame' }
  if (a.type === 'meltingPoint') return { ...base, kind: 'melting' }
  return null
}

/** Composition of a container is hidden while it holds an unknown sample. */
export const hidesComposition = (run, vesselId) => Boolean(run.world.vessels[vesselId]) && containsUnknown(run.world.vessels[vesselId], run.ds)

if (import.meta.env.DEV && typeof window !== 'undefined') window.__chemistryLab = useLab
