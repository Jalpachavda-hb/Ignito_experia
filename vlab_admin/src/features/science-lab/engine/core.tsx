/**
 * Shared simulation core: definitions, the simulation clock, overlay switches and the hooks every
 * experiment uses. The clock is advanced once per rendered frame by <ClockDriver/> (inside the
 * canvas); experiments read `clock.dt` through useSimFrame so the time step is consistent and the
 * speed control, pause and reset behave the same in every laboratory.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { useFrame } from '@react-three/fiber'

export type ParamSpec = { key: string; label: string; unit: string; default: number; min: number; max: number; step: number }
export type SimDefinition = {
  id: string; subject: 'chemistry' | 'physics' | 'mathematics'; category: string; engine: string; modelType: 'exact' | 'numerical' | 'empirical' | 'conceptual'
  title: string; summary: string; principle: string; covers: string[]; apparatus: string[]; params: ParamSpec[]
  equations: { name: string; expr: string; tex?: string }[]; instructions: string[]; measurements: string[]; safety: string[]
  learn: { heading: string; body: string }[]; limitations: string
}

export class SimClock {
  playing = false
  speed = 1
  time = 0
  /** Simulated seconds advanced in the current frame (0 while paused). */
  dt = 0
  resetSeq = 0
  version = 0
  private subs = new Set<() => void>()
  /**
   * Per-frame callbacks. The R3F frame loop exists only inside <Canvas>, but experiments are rendered
   * outside it (they render the layout that contains the canvas), so frames are relayed through the clock:
   * <ClockDriver/> calls frame() once per rendered frame and every subscriber runs, wherever it is mounted.
   */
  private simFrames = new Set<{ current: (dt: number, t: number) => void }>()
  private anyFrames = new Set<{ current: (state: null, delta: number) => void }>()
  onSimFrame = (f: { current: (dt: number, t: number) => void }) => { this.simFrames.add(f); return () => { this.simFrames.delete(f) } }
  onAnyFrame = (f: { current: (state: null, delta: number) => void }) => { this.anyFrames.add(f); return () => { this.anyFrames.delete(f) } }
  /** Advances simulated time by one rendered frame of `delta` real seconds and runs the frame callbacks. */
  frame(delta: number) {
    const d = Math.min(delta, 0.05)
    this.dt = this.playing ? d * this.speed : 0
    this.time += this.dt
    this.anyFrames.forEach((f) => f.current(null, d))
    if (this.dt > 0) this.simFrames.forEach((f) => f.current(this.dt, this.time))
  }
  subscribe = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f) } }
  private emit() { this.version++; this.subs.forEach((f) => f()) }
  play() { this.playing = true; this.emit() }
  pause() { this.playing = false; this.emit() }
  toggle() { this.playing = !this.playing; this.emit() }
  setSpeed(s: number) { this.speed = s; this.emit() }
  reset() { this.time = 0; this.dt = 0; this.playing = false; this.resetSeq++; this.emit() }
}

export type Overlays = { labels: boolean; measure: boolean }
export type CameraView = 'front' | 'side' | 'top' | 'perspective'
export type CameraApi = { reset: () => void; zoom: (factor: number) => void; view: (v: CameraView) => void }

type SimCtx = {
  def: SimDefinition
  clock: SimClock
  overlays: Overlays
  setOverlay: (k: keyof Overlays, v: boolean) => void
  camera: React.MutableRefObject<CameraApi | null>
  step: number
  setStep: (n: number) => void
  shadows: boolean
  setShadows: (v: boolean) => void
  onBack?: () => void
  preview?: boolean
}
const Ctx = createContext<SimCtx | null>(null)

export function SimProvider({ def, onBack, preview, children }: { def: SimDefinition; onBack?: () => void; preview?: boolean; children: ReactNode }) {
  const clock = useMemo(() => new SimClock(), [])
  const camera = useRef<CameraApi | null>(null)
  const [overlays, setOverlays] = useState<Overlays>({ labels: true, measure: true })
  const [step, setStep] = useState(0)
  const [shadows, setShadows] = useState(true)
  const setOverlay = useCallback((k: keyof Overlays, v: boolean) => setOverlays((o) => ({ ...o, [k]: v })), [])
  useEffect(() => () => clock.pause(), [clock])
  const value = useMemo(() => ({ def, clock, overlays, setOverlay, camera, step, setStep, shadows, setShadows, onBack, preview }), [def, clock, overlays, setOverlay, step, shadows, onBack, preview])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useSim() {
  const c = useContext(Ctx)
  if (!c) throw new Error('useSim must be used inside <SimProvider>')
  return c
}

/** Re-renders when play/pause/speed/reset change. */
export function useClockState() {
  const { clock } = useSim()
  useSyncExternalStore(clock.subscribe, () => clock.version)
  return { playing: clock.playing, speed: clock.speed, time: clock.time, resetSeq: clock.resetSeq }
}

/** Advances the clock; mounted once inside every canvas, before any experiment frame callback. */
export function ClockDriver() {
  const { clock } = useSim()
  useFrame((_, delta) => clock.frame(delta), -100)
  return null
}

/** Runs `cb(dt, t)` on every frame in which simulated time advances. Usable anywhere under <SimProvider>. */
export function useSimFrame(cb: (dt: number, t: number) => void) {
  const { clock } = useSim()
  const ref = useRef(cb)
  ref.current = cb
  useEffect(() => clock.onSimFrame(ref), [clock])
}

/**
 * Runs `cb(null, delta)` on every rendered frame (also while paused), with `delta` in real seconds capped at
 * 50 ms. A drop-in for R3F's `useFrame((_, dt) => …)` in components that are not inside the <Canvas>.
 */
export function useAnyFrame(cb: (state: null, delta: number) => void) {
  const { clock } = useSim()
  const ref = useRef(cb)
  ref.current = cb
  useEffect(() => clock.onAnyFrame(ref), [clock])
}

/** Advances a simulation in fixed sub-steps of at most `h` seconds (stable integration at any speed). */
export function substeps(dt: number, h: number, step: (h: number) => void) {
  const n = Math.max(1, Math.ceil(dt / h))
  const hh = dt / n
  for (let i = 0; i < n; i++) step(hh)
}

/** Calls `fn` whenever the toolbar Reset/Restart is pressed. */
export function useOnReset(fn: () => void) {
  const { clock } = useSim()
  const ref = useRef(fn)
  ref.current = fn
  const seq = useRef(clock.resetSeq)
  useEffect(() => clock.subscribe(() => {
    if (clock.resetSeq !== seq.current) { seq.current = clock.resetSeq; ref.current() }
  }), [clock])
}

/** Re-renders the calling component `hz` times per second (for readouts of ref-held state). */
export function useTicker(hz = 10) {
  const [, force] = useReducer((x: number) => x + 1, 0)
  useEffect(() => { const id = setInterval(force, 1000 / hz); return () => clearInterval(id) }, [hz])
}

/** Parameter values initialised from the definition's defaults. */
export function useParams(overrides?: Record<string, number>) {
  const { def } = useSim()
  const defaults = useMemo(() => ({ ...Object.fromEntries(def.params.map((p) => [p.key, p.default])), ...overrides }), [def]) // eslint-disable-line react-hooks/exhaustive-deps
  const [values, setValues] = useState<Record<string, number>>(defaults)
  const set = useCallback((k: string, v: number) => setValues((o) => ({ ...o, [k]: v })), [])
  const restore = useCallback(() => setValues(defaults), [defaults])
  const spec = useCallback((k: string) => def.params.find((p) => p.key === k)!, [def])
  return { p: values, set, restore, spec, setAll: setValues }
}

/** Mutable state that survives renders and resets to `init()` on toolbar reset. */
export function useSimState<T>(init: () => T) {
  const ref = useRef<T>(null as unknown as T)
  if (ref.current === null) ref.current = init()
  useOnReset(() => { ref.current = init() })
  return ref
}

/** Bounded time series for live graphs. */
export class Series {
  points: [number, number][] = []
  constructor(public max = 600) {}
  push(x: number, y: number) {
    this.points.push([x, y])
    if (this.points.length > this.max) this.points.splice(0, this.points.length - this.max)
  }
  clear() { this.points = [] }
}

export function hasWebGL(): boolean {
  try {
    const c = document.createElement('canvas')
    return Boolean(c.getContext('webgl2') || c.getContext('webgl'))
  } catch {
    return false
  }
}

/** Number formatting for readouts: fixed for ordinary magnitudes, scientific otherwise. */
export function fmt(v: number | null | undefined, digits = 3): string {
  if (v == null || Number.isNaN(v)) return '—'
  if (!Number.isFinite(v)) return v > 0 ? '∞' : '−∞'
  const a = Math.abs(v)
  if (a !== 0 && (a >= 1e5 || a < 1e-3)) {
    const [m, e] = v.toExponential(digits - 1).split('e')
    return `${m}×10${superscript(Number(e))}`
  }
  const d = a >= 100 ? Math.max(0, digits - 3) : a >= 10 ? Math.max(0, digits - 2) : Math.max(0, digits - 1)
  return v.toFixed(d).replace(/^-/, '−')
}
const SUP: Record<string, string> = { '-': '⁻', '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹' }
export const superscript = (n: number) => String(n).split('').map((c) => SUP[c] ?? c).join('')
const SUB: Record<string, string> = { '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄', '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉' }
/** Chemical formula with subscript digits and superscript charges: "SO4^2-" → "SO₄²⁻". */
export function formula(f: string): string {
  const [body, charge] = f.split('^')
  const b = body.replace(/(?<=[A-Za-z)\]])(\d+)/g, (d) => d.split('').map((c) => SUB[c]).join(''))
  if (!charge) return b
  return b + charge.split('').map((c) => (c === '+' ? '⁺' : c === '-' ? '⁻' : SUP[c] ?? c)).join('')
}
