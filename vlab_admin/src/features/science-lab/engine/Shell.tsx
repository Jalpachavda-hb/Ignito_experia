/**
 * The laboratory shell every experiment renders into: top navigation, left information panel,
 * central 3D workspace, right control panel and bottom toolbar. Experiments only supply content
 * through slots; the shell owns the canvas, camera, clock controls, overlays and full screen.
 */
import { Component, lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import * as THREE from 'three'
import {
  ArrowLeft, BookOpen, ChevronLeft, ChevronRight, Expand, FlaskConical, Gauge, Minimize, Pause, Play, RefreshCcw, RotateCcw, Ruler, Settings2, SkipBack, Tag, ZoomIn, ZoomOut,
} from 'lucide-react'
import { ClockDriver, hasWebGL, useClockState, useSim, type CameraApi, type CameraView } from './core'
import { Section, cxs as cx } from './ui'

const Tex = lazy(() => import('./Tex'))
/** An equation: KaTeX when the definition has TeX, the plain-text form otherwise (and while KaTeX loads). */
export function Equation({ e, block }: { e: { expr: string; tex?: string }; block?: boolean }) {
  if (!e.tex) return <span className='font-mono'>{e.expr}</span>
  return <Suspense fallback={<span className='font-mono'>{e.expr}</span>}><Tex tex={e.tex} block={block} fallback={e.expr} /></Suspense>
}

export type CameraSpec = { position: [number, number, number]; target?: [number, number, number]; fov?: number; minDistance?: number; maxDistance?: number; enableRotate?: boolean }

type LayoutProps = {
  /** 3D scene children (rendered inside the canvas). */
  scene?: ReactNode
  /** Non-3D centre content (e.g. the periodic table). Replaces the canvas. */
  centerHtml?: ReactNode
  /** HTML drawn over the canvas (top-left), e.g. a spectrum strip or a Lewis structure. */
  overlay?: ReactNode
  /** Graph panel under the canvas. */
  graph?: ReactNode
  controls?: ReactNode
  readouts?: ReactNode
  observations?: ReactNode
  /** Live equation values shown under the static equations. */
  liveEquations?: ReactNode
  camera?: CameraSpec
  animated?: boolean
  dark?: boolean
  modes?: { value: string; label: string }[]
  mode?: string
  onMode?: (m: string) => void
  toolbarExtras?: ReactNode
  /** Front / side / top / perspective buttons (on by default in the Mathematics Lab). */
  cameraViews?: boolean
  /** Light background colour of the 3D workspace. */
  background?: string
}

const MODEL_BADGE: Record<string, [string, string]> = {
  exact: ['Exact model', 'Closed-form scientific law evaluated every frame.'],
  numerical: ['Numerical model', 'Governing equations integrated or solved every frame.'],
  empirical: ['Measured data', 'Interpolated from published reference tables.'],
  conceptual: ['Educational model', 'Simplified model; see the limitations in Learn.'],
}

class CanvasBoundary extends Component<{ children: ReactNode }, { error: string | null }> {
  state = { error: null as string | null }
  static getDerivedStateFromError(e: Error) { return { error: e.message || 'The 3D view stopped.' } }
  componentDidCatch(e: Error) { console.error('[science-lab] 3D scene error', e) }
  render() {
    if (this.state.error) return (
      <div className='flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-sm text-slate-600'>
        <p>The 3D view could not be drawn: {this.state.error}</p>
        <p className='text-xs'>The controls and measurements still work.</p>
        <button type='button' className='rounded-md border px-3 py-1.5 text-xs hover:border-teal-500' onClick={() => this.setState({ error: null })}>Try again</button>
      </div>
    )
    return this.props.children
  }
}

/**
 * Exposes camera reset / zoom / named views to the toolbar. Moves are animated: the camera and orbit target
 * glide to the new pose over ~0.6 s (ease-out), and any user drag cancels the glide.
 */
function CameraBridge({ spec, apiRef }: { spec: CameraSpec; apiRef: React.MutableRefObject<CameraApi | null> }) {
  const camera = useThree((s) => s.camera)
  const controls = useThree((s) => s.controls) as unknown as ({ target: THREE.Vector3; update: () => void; addEventListener: (e: string, f: () => void) => void; removeEventListener: (e: string, f: () => void) => void }) | null
  const glide = useRef<{ fromP: THREE.Vector3; toP: THREE.Vector3; fromT: THREE.Vector3; toT: THREE.Vector3; t: number } | null>(null)
  useEffect(() => {
    const target = () => new THREE.Vector3(...(spec.target ?? [0, 0, 0]))
    const go = (toP: THREE.Vector3, toT: THREE.Vector3) => {
      glide.current = { fromP: camera.position.clone(), toP, fromT: controls?.target.clone() ?? new THREE.Vector3(), toT, t: 0 }
    }
    const dist = () => new THREE.Vector3(...spec.position).distanceTo(target())
    apiRef.current = {
      reset: () => go(new THREE.Vector3(...spec.position), target()),
      zoom: (f: number) => {
        const t = controls?.target ?? new THREE.Vector3()
        go(camera.position.clone().sub(t).multiplyScalar(f).add(t), t.clone())
      },
      view: (v: CameraView) => {
        const t = target(), d = dist()
        // three.js is y-up; the Mathematics Lab draws math z upward, so "top" looks down the y axis.
        const off = v === 'front' ? new THREE.Vector3(0, 0, d) : v === 'side' ? new THREE.Vector3(d, 0, 0) : v === 'top' ? new THREE.Vector3(0, d, 0.0001) : new THREE.Vector3(...spec.position).sub(t)
        go(t.clone().add(off), t)
      },
    }
    const cancel = () => { glide.current = null }
    controls?.addEventListener?.('start', cancel)
    return () => { apiRef.current = null; controls?.removeEventListener?.('start', cancel) }
  }, [camera, controls, spec, apiRef])
  useFrame((_, delta) => {
    const g = glide.current
    if (!g) return
    g.t = Math.min(1, g.t + delta / 0.6)
    const e = 1 - (1 - g.t) ** 3
    camera.position.lerpVectors(g.fromP, g.toP, e)
    controls?.target.lerpVectors(g.fromT, g.toT, e)
    controls?.update()
    if (g.t >= 1) glide.current = null
  })
  return null
}

function Workspace({ scene, camera, dark, overlay, background }: { scene: ReactNode; camera: CameraSpec; dark?: boolean; overlay?: ReactNode; background?: string }) {
  const { camera: apiRef, shadows } = useSim()
  const [webgl] = useState(hasWebGL)
  if (!webgl) return (
    <div className='flex h-full items-center justify-center p-6 text-center text-sm text-slate-600'>
      <div className='max-w-sm space-y-2'>
        <p className='font-medium text-slate-800'>3D graphics (WebGL) are not available on this device or browser.</p>
        <p className='text-xs'>The experiment still runs: every control, calculation, measurement and graph in the side panels works. Enable hardware acceleration or use a recent browser to see the 3D view.</p>
      </div>
    </div>
  )
  return (
    <CanvasBoundary>
      <Canvas shadows={shadows} dpr={[1, 2]} camera={{ position: camera.position, fov: camera.fov ?? 45, near: 0.01, far: 500 }} gl={{ antialias: true }}
        onCreated={({ gl }) => { gl.toneMapping = THREE.ACESFilmicToneMapping }}>
        <color attach='background' args={[dark ? '#0b0f14' : background ?? '#f3f5f7']} />
        <ClockDriver />
        <hemisphereLight args={[dark ? '#334155' : '#ffffff', dark ? '#020617' : '#cbd5e1', dark ? 0.25 : 0.9]} />
        <directionalLight position={[5, 9, 6]} intensity={dark ? 0.25 : 1.4} castShadow={shadows} shadow-mapSize={[2048, 2048]} shadow-camera-left={-10} shadow-camera-right={10} shadow-camera-top={10} shadow-camera-bottom={-10} shadow-bias={-0.0004} />
        <directionalLight position={[-6, 4, -4]} intensity={dark ? 0.08 : 0.35} />
        <OrbitControls makeDefault enableDamping dampingFactor={0.12} target={camera.target ?? [0, 0, 0]} minDistance={camera.minDistance ?? 0.5} maxDistance={camera.maxDistance ?? 80} enableRotate={camera.enableRotate ?? true} />
        <CameraBridge spec={camera} apiRef={apiRef} />
        <Suspense fallback={null}>{scene}</Suspense>
      </Canvas>
      {overlay && <div className='pointer-events-none absolute top-3 left-3 max-w-[70%] [&>*]:pointer-events-auto'>{overlay}</div>}
    </CanvasBoundary>
  )
}

const SPEEDS = [0.1, 0.25, 0.5, 1, 2, 4]

const VIEWS: { v: CameraView; label: string }[] = [{ v: 'front', label: 'Front' }, { v: 'side', label: 'Side' }, { v: 'top', label: 'Top' }, { v: 'perspective', label: '3D' }]

function Toolbar({ animated, extras, views }: { animated: boolean; extras?: ReactNode; views?: boolean }) {
  const { clock, camera, overlays, setOverlay, def, step, setStep } = useSim()
  const { playing, speed } = useClockState()
  const btn = 'inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40'
  const on = 'bg-teal-50 text-teal-700 hover:bg-teal-100'
  return (
    <div className='flex flex-wrap items-center gap-1 border-t border-slate-200 bg-white px-2 py-1.5'>
      {animated && <>
        <button type='button' className={cx(btn, 'bg-teal-600 text-white hover:bg-teal-700')} onClick={() => clock.toggle()} aria-label={playing ? 'Pause' : 'Play'}>
          {playing ? <Pause className='h-3.5 w-3.5' /> : <Play className='h-3.5 w-3.5' />}{playing ? 'Pause' : 'Play'}
        </button>
        <button type='button' className={btn} onClick={() => clock.reset()} title='Reset the experiment to its starting state'><RotateCcw className='h-3.5 w-3.5' />Reset</button>
        <button type='button' className={btn} onClick={() => { clock.reset(); clock.play() }} title='Reset and play'><SkipBack className='h-3.5 w-3.5' />Restart</button>
        <label className='ml-1 inline-flex items-center gap-1 text-xs text-slate-600' title='Simulation speed'>
          <Gauge className='h-3.5 w-3.5' />
          <select value={speed} onChange={(e) => clock.setSpeed(Number(e.target.value))} className='rounded border border-slate-200 bg-white px-1 py-0.5 text-xs'>
            {SPEEDS.map((s) => <option key={s} value={s}>{s}×</option>)}
          </select>
        </label>
        <span className='mx-1 h-5 w-px bg-slate-200' />
      </>}
      {!animated && <><button type='button' className={btn} onClick={() => clock.reset()} title='Reset the experiment'><RotateCcw className='h-3.5 w-3.5' />Reset</button><span className='mx-1 h-5 w-px bg-slate-200' /></>}
      <button type='button' className={btn} onClick={() => camera.current?.reset()} title='Reset camera'><RefreshCcw className='h-3.5 w-3.5' /><span className='hidden xl:inline'>Camera</span></button>
      <button type='button' className={btn} onClick={() => camera.current?.zoom(0.8)} aria-label='Zoom in'><ZoomIn className='h-3.5 w-3.5' /></button>
      <button type='button' className={btn} onClick={() => camera.current?.zoom(1.25)} aria-label='Zoom out'><ZoomOut className='h-3.5 w-3.5' /></button>
      {views && <div role='group' aria-label='Camera view' className='ml-1 flex rounded-md border border-slate-200'>
        {VIEWS.map((x) => <button key={x.v} type='button' className='px-2 py-1 text-[11px] font-medium text-slate-600 first:rounded-l-md last:rounded-r-md hover:bg-sky-50 hover:text-sky-700' onClick={() => camera.current?.view(x.v)} title={`${x.label === '3D' ? 'Perspective' : x.label} view`}>{x.label}</button>)}
      </div>}
      <span className='mx-1 h-5 w-px bg-slate-200' />
      <button type='button' className={cx(btn, overlays.labels && on)} aria-pressed={overlays.labels} onClick={() => setOverlay('labels', !overlays.labels)}><Tag className='h-3.5 w-3.5' />Labels</button>
      <button type='button' className={cx(btn, overlays.measure && on)} aria-pressed={overlays.measure} onClick={() => setOverlay('measure', !overlays.measure)}><Ruler className='h-3.5 w-3.5' />Measure</button>
      {extras}
      {def.instructions.length > 0 && (
        <div className='ml-auto flex items-center gap-1 text-xs text-slate-600'>
          <button type='button' className={btn} disabled={step <= 0} onClick={() => setStep(step - 1)} aria-label='Previous step'><ChevronLeft className='h-3.5 w-3.5' /></button>
          <span className='max-w-[22rem] truncate' title={def.instructions[step]}><b className='text-teal-700'>Step {step + 1}/{def.instructions.length}</b> {def.instructions[step]}</span>
          <button type='button' className={btn} disabled={step >= def.instructions.length - 1} onClick={() => setStep(step + 1)} aria-label='Next step'><ChevronRight className='h-3.5 w-3.5' /></button>
        </div>
      )}
    </div>
  )
}

function LearnView() {
  const { def } = useSim()
  return (
    <div className='h-full overflow-y-auto bg-white'>
      <article className='mx-auto max-w-3xl space-y-6 px-6 py-8 text-sm leading-relaxed text-slate-700'>
        <header><h2 className='text-xl font-semibold text-slate-900'>{def.title}</h2><p className='mt-1'>{def.summary}</p></header>
        <section><h3 className='mb-1 font-semibold text-slate-900'>Scientific principle</h3><p>{def.principle}</p></section>
        {def.learn.map((l) => <section key={l.heading}><h3 className='mb-1 font-semibold text-slate-900'>{l.heading}</h3><p>{l.body}</p></section>)}
        {def.equations.length > 0 && <section><h3 className='mb-2 font-semibold text-slate-900'>Equations</h3><dl className='grid gap-x-6 gap-y-1 sm:grid-cols-[auto_1fr]'>{def.equations.map((e) => <div key={e.name} className='contents'><dt className='text-slate-500'>{e.name}</dt><dd className='text-slate-900'><Equation e={e} /></dd></div>)}</dl></section>}
        <section><h3 className='mb-1 font-semibold text-slate-900'>Topics covered</h3><ul className='flex flex-wrap gap-1.5'>{def.covers.map((c) => <li key={c} className='rounded-full bg-teal-50 px-2 py-0.5 text-xs text-teal-800'>{c}</li>)}</ul></section>
        <section className='rounded-lg border border-amber-200 bg-amber-50 p-4'><h3 className='mb-1 font-semibold text-amber-900'>Model and limitations</h3><p className='text-amber-900'>{MODEL_BADGE[def.modelType]?.[1]} {def.limitations}</p></section>
      </article>
    </div>
  )
}

export function SimLayout(props: LayoutProps) {
  const { def, onBack, step, setStep, shadows, setShadows, preview } = useSim()
  const [tab, setTab] = useState<'sim' | 'learn'>('sim')
  const [mobilePanel, setMobilePanel] = useState<'controls' | 'info'>('controls')
  const [full, setFull] = useState(false)
  const [settings, setSettings] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const animated = props.animated ?? true
  useEffect(() => {
    const f = () => setFull(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', f)
    return () => document.removeEventListener('fullscreenchange', f)
  }, [])
  const toggleFull = () => { if (document.fullscreenElement) document.exitFullscreen(); else root.current?.requestFullscreen?.() }
  const camera = props.camera ?? { position: [0, 3, 8] as [number, number, number] }
  const [badge, badgeHint] = MODEL_BADGE[def.modelType] ?? ['', '']

  const info = (
    <>
      <Section title='Experiment'>
        <p className='text-xs leading-relaxed text-slate-700'>{def.summary}</p>
        <p className='rounded-md bg-slate-50 p-2 text-[11px] leading-relaxed text-slate-600'><b className='text-slate-800'>Principle. </b>{def.principle}</p>
      </Section>
      {props.readouts && <Section title='Measurements'>{props.readouts}</Section>}
      {props.observations && <Section title='Observations'>{props.observations}</Section>}
      <Section title='Equations' defaultOpen={false}>
        <ul className='space-y-1.5'>{def.equations.map((e) => <li key={e.name} className='text-[11px]'><span className='text-slate-500'>{e.name}</span><div className='text-[12px] text-slate-900'><Equation e={e} /></div></li>)}</ul>
        {props.liveEquations && <div className='rounded-md border border-teal-100 bg-teal-50/50 p-2 font-mono text-[11px] text-slate-800'>{props.liveEquations}</div>}
      </Section>
      <Section title='Procedure' defaultOpen={false}>
        <ol className='space-y-1'>{def.instructions.map((s, i) => (
          <li key={i}><button type='button' onClick={() => setStep(i)} className={cx('w-full rounded px-2 py-1 text-left text-[11px] leading-snug', i === step ? 'bg-teal-50 text-teal-900 ring-1 ring-teal-200' : 'text-slate-600 hover:bg-slate-50')}><b>{i + 1}.</b> {s}</button></li>
        ))}</ol>
      </Section>
      {def.apparatus.length > 0 && <Section title='Apparatus' defaultOpen={false}><ul className='list-disc space-y-0.5 pl-4 text-[11px] text-slate-600'>{def.apparatus.map((a) => <li key={a}>{a}</li>)}</ul></Section>}
      {def.safety.length > 0 && <Section title='Safety' defaultOpen={false}><ul className='list-disc space-y-0.5 pl-4 text-[11px] text-amber-800'>{def.safety.map((a) => <li key={a}>{a}</li>)}</ul></Section>}
    </>
  )

  return (
    <div ref={root} className='flex h-full min-h-0 flex-col bg-slate-50 text-slate-900'>
      <header className='flex flex-wrap items-center gap-2 border-b border-slate-200 bg-white px-3 py-2'>
        {onBack && <button type='button' onClick={onBack} className='inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100'><ArrowLeft className='h-4 w-4' /><span className='hidden sm:inline'>Experiments</span></button>}
        <div className='min-w-0 flex-1'>
          <div className='flex items-center gap-2'>
            <span className={cx('rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase', def.subject === 'chemistry' ? 'bg-teal-50 text-teal-700' : def.subject === 'mathematics' ? 'bg-indigo-50 text-indigo-700' : 'bg-sky-50 text-sky-700')}>{def.subject}</span>
            <h1 className='truncate text-sm font-semibold sm:text-base'>{def.title}</h1>
            <span className='hidden rounded border border-slate-200 px-1.5 py-0.5 text-[10px] text-slate-500 md:inline' title={badgeHint}>{badge}</span>
            {preview && <span className='rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800'>Owner preview</span>}
          </div>
        </div>
        {props.modes && props.onMode && (
          <div role='radiogroup' aria-label='View' className='flex rounded-lg bg-slate-100 p-0.5'>
            {props.modes.map((m) => <button key={m.value} type='button' role='radio' aria-checked={props.mode === m.value} onClick={() => { setTab('sim'); props.onMode!(m.value) }} className={cx('rounded-md px-2.5 py-1 text-xs font-medium', tab === 'sim' && props.mode === m.value ? 'bg-white text-teal-700 shadow-sm' : 'text-slate-600')}>{m.label}</button>)}
          </div>
        )}
        <div className='flex rounded-lg bg-slate-100 p-0.5'>
          <button type='button' onClick={() => setTab('sim')} className={cx('inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium', tab === 'sim' ? 'bg-white text-teal-700 shadow-sm' : 'text-slate-600')}><FlaskConical className='h-3.5 w-3.5' />Experiment</button>
          <button type='button' onClick={() => setTab('learn')} className={cx('inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium', tab === 'learn' ? 'bg-white text-teal-700 shadow-sm' : 'text-slate-600')}><BookOpen className='h-3.5 w-3.5' />Learn</button>
        </div>
        <button type='button' onClick={toggleFull} className='rounded-md p-1.5 text-slate-600 hover:bg-slate-100' aria-label={full ? 'Exit full screen' : 'Full screen'}>{full ? <Minimize className='h-4 w-4' /> : <Expand className='h-4 w-4' />}</button>
        <div className='relative'>
          <button type='button' onClick={() => setSettings(!settings)} className='rounded-md p-1.5 text-slate-600 hover:bg-slate-100' aria-label='Settings' aria-expanded={settings}><Settings2 className='h-4 w-4' /></button>
          {settings && (
            <div className='absolute right-0 z-30 mt-1 w-56 space-y-2 rounded-lg border border-slate-200 bg-white p-3 text-xs shadow-lg'>
              <label className='flex items-center justify-between gap-2'>Shadows (slower devices: off)<input type='checkbox' checked={shadows} onChange={(e) => setShadows(e.target.checked)} className='accent-teal-600' /></label>
              <p className='text-[11px] text-slate-500'>Rotate: drag. Zoom: scroll or pinch. Pan: right-drag or two fingers.</p>
            </div>
          )}
        </div>
      </header>

      {tab === 'learn' ? <div className='min-h-0 flex-1'><LearnView /></div> : (
        <div className='grid min-h-0 flex-1 grid-rows-[minmax(320px,55vh)_auto] lg:grid-cols-[290px_minmax(0,1fr)_300px] lg:grid-rows-1'>
          <aside className='hidden min-h-0 overflow-y-auto border-r border-slate-200 bg-white lg:block'>{info}</aside>
          <main className='flex min-h-0 flex-col'>
            <div className='relative min-h-0 flex-1'>
              {props.centerHtml ?? <Workspace scene={props.scene} camera={camera} dark={props.dark} overlay={props.overlay} background={props.background ?? (def.subject === 'mathematics' ? '#f8fafc' : undefined)} />}
            </div>
            {props.graph && <div className='max-h-[40%] shrink-0 overflow-y-auto border-t border-slate-200 bg-white px-3 py-2'>{props.graph}</div>}
            <Toolbar animated={animated} extras={props.toolbarExtras} views={props.cameraViews ?? def.subject === 'mathematics'} />
          </main>
          <aside className='min-h-0 overflow-y-auto border-l border-slate-200 bg-white'>
            <div className='flex border-b border-slate-200 lg:hidden'>
              {(['controls', 'info'] as const).map((p) => <button key={p} type='button' onClick={() => setMobilePanel(p)} className={cx('flex-1 py-2 text-xs font-medium', mobilePanel === p ? 'border-b-2 border-teal-600 text-teal-700' : 'text-slate-500')}>{p === 'controls' ? 'Controls' : 'Measurements & info'}</button>)}
            </div>
            <div className={cx(mobilePanel !== 'controls' && 'hidden lg:block')}><Section title='Experiment controls'>{props.controls ?? <p className='text-xs text-slate-500'>No adjustable parameters.</p>}</Section></div>
            <div className={cx('lg:hidden', mobilePanel !== 'info' && 'hidden')}>{info}</div>
          </aside>
        </div>
      )}
    </div>
  )
}
