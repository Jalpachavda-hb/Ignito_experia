/** B–H loop, hysteresis characterisation and Barkhausen jumps from a Preisach domain model. */
import { useEffect, useMemo, useRef, useState } from 'react'
// Frames are relayed through the simulation clock: this component is rendered outside the <Canvas>.
import { useAnyFrame as useFrame } from '../../../engine/core'
import * as THREE from 'three'
import { SimLayout } from '../../../engine/Shell'
import { Graph } from '../../../engine/Graph'
import { Btn, Note, Readout, Select, Slider, Toggle } from '../../../engine/ui'
import { Series, useOnReset, useParams, useSim, useSimFrame, useTicker } from '../../../engine/core'
import { Label } from '../../../engine/three'
import { Scope3D } from '../../instruments'
import { MAG_MATERIALS, Preisach, fluxDensity, loopProps, type MagId } from '../../science/modernlab'

type Mode = 'loop' | 'barkhausen'
const GRID_X = 24, GRID_Y = 10

export default function Hysteresis({ initialMode }: { initialMode?: string }) {
  const { p, set, spec } = useParams()
  useTicker(12)
  const { clock } = useSim()
  const [mode, setMode] = useState<Mode>(initialMode === 'barkhausen' ? 'barkhausen' : 'loop')
  const [mat, setMat] = useState<MagId>('softIron')
  const [sound, setSound] = useState(false)
  const model = useMemo(() => new Preisach(mat, 3000), [mat])
  const st = useRef({ t: 0, H: 0, loop: [] as [number, number][], last: [] as [number, number][], cyc: 0 })
  const pulses = useRef(new Series(1500))
  const audio = useRef<AudioContext | null>(null)
  const reset = () => { model.demagnetise(); st.current = { t: 0, H: 0, loop: [], last: [], cyc: 0 }; pulses.current.clear() }
  useEffect(reset, [model]) // eslint-disable-line react-hooks/exhaustive-deps
  useOnReset(reset)
  const freq = mode === 'barkhausen' ? Math.min(p.freq, 0.2) : p.freq
  useSimFrame((dt) => {
    const s = st.current
    const n = 20
    let flipsTotal = 0
    for (let i = 0; i < n; i++) {
      s.t += dt / n
      const ph = 2 * Math.PI * freq * s.t
      s.H = p.Hmax * Math.sin(ph)
      const flips = model.apply(s.H)
      flipsTotal += flips
      s.loop.push([s.H, fluxDensity(s.H, model.M())])
      const cyc = Math.floor(freq * s.t)
      if (cyc !== s.cyc) { s.cyc = cyc; s.last = s.loop; s.loop = [] }
      if (mode === 'barkhausen') pulses.current.push(s.t, flips)
    }
    if (sound && flipsTotal > 0 && audio.current) click(audio.current, Math.min(1, flipsTotal / 40))
  })
  useEffect(() => { if (sound && !audio.current) audio.current = new AudioContext(); return () => { /* keep context for reuse */ } }, [sound])
  useEffect(() => () => { audio.current?.close() }, [])
  const s = st.current
  const M = model.M()
  const B = fluxDensity(s.H, M)
  const props = s.last.length > 10 ? loopProps(s.last) : null
  const Bmax = fluxDensity(p.Hmax, MAG_MATERIALS[mat].Ms) * 1.05
  // Domain picture: a sample of the hysterons laid out on the rod.
  const mesh = useRef<THREE.InstancedMesh>(null)
  const m4 = useMemo(() => new THREE.Matrix4(), [])
  const up = useMemo(() => new THREE.Color('#dc2626'), []), dn = useMemo(() => new THREE.Color('#2563eb'), [])
  useFrame(() => {
    if (!mesh.current) return
    for (let i = 0; i < GRID_X * GRID_Y; i++) {
      const gx = i % GRID_X, gy = Math.floor(i / GRID_X)
      m4.makeTranslation(-1.15 + gx * 0.1, 0.85 + gy * 0.035 - 0.16, 0.13)
      mesh.current.setMatrixAt(i, m4)
      mesh.current.setColorAt(i, model.s[(i * 7) % model.N] > 0 ? up : dn)
    }
    mesh.current.instanceMatrix.needsUpdate = true
    if (mesh.current.instanceColor) mesh.current.instanceColor.needsUpdate = true
  })
  const loopPts = [...s.last, ...s.loop]
  const xyTrace = loopPts.map(([h, b]) => [((h / p.Hmax) + 1) * 5 * 1e-3, b] as [number, number])
  return (
    <SimLayout
      modes={[{ value: 'loop', label: 'B–H loop' }, { value: 'barkhausen', label: 'Barkhausen effect' }]}
      mode={mode} onMode={(m) => { clock.reset(); setMode(m as Mode) }}
      camera={{ position: [0.6, 1.4, 3.6], target: [0.4, 0.9, 0] }}
      scene={<group>
        <mesh position={[0, 0.85, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.12, 0.12, 2.5, 24]} /><meshStandardMaterial color='#71717a' metalness={0.8} roughness={0.35} /></mesh>
        {Array.from({ length: 40 }, (_, i) => <mesh key={i} position={[-1.2 + i * 0.062, 0.85, 0]} rotation={[0, Math.PI / 2, 0]}><torusGeometry args={[0.16, 0.012, 6, 24]} /><meshStandardMaterial color='#b45309' metalness={0.6} /></mesh>)}
        <instancedMesh ref={mesh} args={[undefined, undefined, GRID_X * GRID_Y]}><boxGeometry args={[0.085, 0.03, 0.005]} /><meshBasicMaterial /></instancedMesh>
        <Label position={[0, 1.3, 0]} small always>domains: red = along +H, blue = along −H</Label>
        <Scope3D position={[1.9, 1.0, -0.4]} rotation={[0, -0.4, 0]} traces={mode === 'loop' ? [{ points: xyTrace, color: '#4ade80' }] : [{ points: pulses.current.points.slice(-400).map(([t, f]) => [(t - (s.t - 5)) * 1e-3 * 2, f / 15] as [number, number]), color: '#4ade80' }]} tDiv={1e-3} vDiv={mode === 'loop' ? Bmax / 4 : 0.25} label={mode === 'loop' ? 'X–Y: H, B' : 'pickup emf'} />
      </group>}
      graph={mode === 'loop'
        ? <Graph title='B–H loop' xLabel='H (A/m)' yLabel='B (T)' series={[{ label: 'Last full cycle', color: '#94a3b8', points: s.last }, { label: 'Current cycle', color: '#dc2626', points: s.loop }]} height={180} />
        : <Graph title='Barkhausen jumps (domains switching per step)' xLabel='t (s)' yLabel='flips' series={[{ label: 'flips', color: '#7c3aed', points: pulses.current.points.slice() }]} height={180} legend={false} />}
      controls={<div className='space-y-3'>
        <Select label='Sample' value={mat} onChange={setMat} options={(Object.keys(MAG_MATERIALS) as MagId[]).map((k) => ({ value: k, label: `${MAG_MATERIALS[k].name} (H_c ≈ ${MAG_MATERIALS[k].Hc} A/m)` }))} />
        <Slider spec={spec('Hmax')} value={p.Hmax} onChange={(v) => set('Hmax', v)} />
        <Slider spec={spec('freq')} value={p.freq} onChange={(v) => set('freq', v)} />
        <Btn onClick={reset}>Demagnetise sample</Btn>
        {mode === 'barkhausen' && <><Toggle label='Play the pickup coil through a speaker' checked={sound} onChange={setSound} /><Note>The sweep is slowed to at most 0.2 Hz so individual jumps can be seen.</Note></>}
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Applied H' value={s.H} unit='A/m' />
        <Readout label='Magnetisation M' value={M} unit='A/m' />
        <Readout label='Flux density B' value={B} unit='T' strong />
        <Readout label='Remanence B_r' value={props?.Br} unit='T' strong />
        <Readout label='Coercivity H_c' value={props?.Hc} unit='A/m' strong />
        <Readout label='Hysteresis loss per cycle' value={props?.loss} unit='J/m³' />
        <Readout label='Power loss at 50 Hz' value={props ? props.loss * 50 / 1000 : null} unit='kW/m³' />
        <Readout label='Fraction saturated' value={Math.abs(model.m()) * 100} unit='%' />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>Soft iron has a narrow loop (small H_c, low loss), which suits transformer cores; hard steel has a wide loop and keeps its magnetism (permanent magnets).</li><li>If the peak field is too small the loop does not saturate and B_r is smaller.</li><li>Magnetisation changes in small jumps as groups of domains flip: the Barkhausen effect.</li></ul>}
    />
  )
}

/** A short click whose loudness follows the number of domains that flipped. */
function click(ctx: AudioContext, amp: number) {
  const buf = ctx.createBuffer(1, 256, ctx.sampleRate)
  const d = buf.getChannelData(0)
  for (let i = 0; i < d.length; i++) d[i] = amp * Math.exp(-i / 30) * (i % 2 ? 1 : -1)
  const src = ctx.createBufferSource(); src.buffer = buf; src.connect(ctx.destination); src.start()
}
