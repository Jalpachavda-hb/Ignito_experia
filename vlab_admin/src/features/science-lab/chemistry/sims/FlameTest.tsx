/** Flame test in a darkened room: the flame colour is computed from the emission spectrum (CIE 1931). */
import { useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { SimLayout } from '../../engine/Shell'
import { useOnReset, useSim, useSimFrame, useTicker } from '../../engine/core'
import { Btn, Note, Readout, Segmented, Toggle, cxs } from '../../engine/ui'
import { Label, wavelengthToColor } from '../../engine/three'
import { BURNER_LINES, FLAME_SALTS, flameColour, luminance, photonEnergyEv, type Line } from '../science/flame'

/** Soot continuum of a luminous (air-hole closed) flame, approximated by broad red/orange bands. */
const SOOT: Line[] = [{ nm: 640, rel: 30, width: 60, source: 'Soot (incandescent carbon)' }, { nm: 590, rel: 18, width: 45, source: 'Soot (incandescent carbon)' }]
const SALT_GAIN = 25

export default function FlameTest() {
  const { clock } = useSim()
  useTicker(10)
  const [loop, setLoop] = useState<{ salt: string | null; residue: string | null }>({ salt: null, residue: null })
  const [inFlame, setInFlame] = useState(false)
  const [airHole, setAirHole] = useState<'open' | 'closed'>('open')
  const [cobalt, setCobalt] = useState(false)
  const [picked, setPicked] = useState<Line | null>(null)
  const load = useRef(0)
  useOnReset(() => { load.current = 0; setLoop({ salt: null, residue: null }); setInFlame(false); setPicked(null) })
  // Salt on the loop is used up while it is in the flame (time constant ≈ 12 s).
  useSimFrame((dt) => { if (inFlame) load.current *= Math.exp(-dt / 12) })

  const salt = FLAME_SALTS.find((s) => s.id === loop.salt) ?? null
  const residue = FLAME_SALTS.find((s) => s.id === loop.residue) ?? null
  const lines: Line[] = useMemo(() => {
    const out: Line[] = [...BURNER_LINES]
    if (airHole === 'closed') out.push(...SOOT)
    return out
  }, [airHole])
  const k = inFlame ? load.current : 0
  const all: Line[] = [
    ...lines,
    ...(salt ? salt.lines.map((l) => ({ ...l, rel: l.rel * SALT_GAIN * k })) : []),
    ...(residue ? residue.lines.map((l) => ({ ...l, rel: l.rel * SALT_GAIN * 0.35 * (inFlame ? 1 : 0) })) : []),
  ].filter((l) => l.rel > 1e-4)
  // Cobalt-blue glass absorbs the yellow-orange (≈ 560–620 nm) region, hiding sodium.
  const seen = cobalt ? all.map((l) => ({ ...l, rel: l.nm > 555 && l.nm < 625 ? l.rel * 0.01 : l.rel })) : all
  const colour = flameColour(seen)
  const lum = luminance(seen)
  const lumBurner = luminance(lines)

  const dip = (id: string) => { setLoop((L) => ({ salt: id, residue: L.salt && L.salt !== id ? L.salt : L.residue })); load.current = 1; setPicked(null) }
  const clean = () => { setLoop({ salt: null, residue: null }); load.current = 0; setPicked(null) }
  const toggleFlame = () => { setInFlame((v) => !v); if (!clock.playing) clock.play() }

  const visible = seen.filter((l) => l.source !== 'Soot (incandescent carbon)')
  const maxRel = Math.max(...visible.map((l) => l.rel), 1e-6)

  return (
    <SimLayout
      dark
      camera={{ position: [0, 1.2, 3.2], target: [0, 0.8, 0] }}
      scene={<FlameScene colour={colour} brightness={Math.min(3, lum / Math.max(lumBurner, 1e-9))} airHole={airHole} inFlame={inFlame} loopSalt={salt?.id ?? null} onDip={dip} onClean={clean} onLoop={toggleFlame} />}
      overlay={<Spectroscope lines={visible} maxRel={maxRel} picked={picked} onPick={setPicked} />}
      controls={<div className='space-y-3'>
        <div className='text-[11px] font-semibold text-slate-500'>1. Clean the loop</div>
        <Btn onClick={clean}>Dip loop in HCl and clean</Btn>
        <div className='text-[11px] font-semibold text-slate-500'>2. Dip the loop in a salt</div>
        <div className='grid grid-cols-4 gap-1.5'>
          {FLAME_SALTS.map((s) => <Btn key={s.id} tone={loop.salt === s.id ? 'primary' : 'default'} onClick={() => dip(s.id)}>{s.salt}</Btn>)}
        </div>
        <div className='text-[11px] font-semibold text-slate-500'>3. Hold the loop in the flame</div>
        <Btn tone='primary' onClick={toggleFlame}>{inFlame ? 'Remove loop from flame' : 'Put loop in flame'}</Btn>
        <Segmented label='Burner air hole' value={airHole} onChange={setAirHole} options={[{ value: 'open', label: 'Open (blue flame)' }, { value: 'closed', label: 'Closed (yellow flame)' }]} />
        <Toggle label='View through cobalt-blue glass' checked={cobalt} onChange={setCobalt} />
        {residue && <Note tone='warn'>The loop was not cleaned: traces of {residue.element} are still on it, so the colour is contaminated.</Note>}
        {airHole === 'closed' && <Note tone='warn'>A luminous yellow flame (incandescent soot) hides the salt colours. Use the blue, non-luminous flame.</Note>}
        {salt?.note && <Note>{salt.note}</Note>}
        {inFlame && salt && load.current < 0.15 && <Note>The salt on the loop is nearly used up. Dip it again.</Note>}
      </div>}
      readouts={<div className='space-y-1.5'>
        <div className='flex items-center gap-2'><span className='h-6 w-10 rounded border border-slate-300' style={{ background: colour }} /><span className='text-xs'>Computed flame colour {colour}</span></div>
        <Readout label='Salt on loop' value={salt ? `${salt.salt} (${salt.element})` : 'none (clean)'} strong />
        <Readout label='Expected colour' value={salt ? salt.colourName : 'faint blue (burner)'} />
        <Readout label='Salt remaining on loop' value={load.current * 100} unit='%' digits={2} />
        <Readout label='Brightness vs clean flame' value={lum / Math.max(lumBurner, 1e-9)} unit='×' />
        {picked && <>
          <Readout label='Selected line' value={picked.nm} unit='nm' strong />
          <Readout label='Photon energy' value={photonEnergyEv(picked.nm)} unit='eV' />
          <Readout label='Frequency' value={299792458 / (picked.nm * 1e-9) / 1e12} unit='THz' />
          <Readout label='Emitter' value={picked.source} />
          <Readout label='Transition' value={picked.transition ?? (picked.width ? 'Molecular band (vibronic)' : '—')} />
        </>}
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'>
        {!inFlame && <li>The loop is out of the flame; the burner shows only its faint blue CH*/C₂ emission.</li>}
        {inFlame && salt && <li>{salt.element} gives a {salt.colourName.toLowerCase()} flame. Click a line in the spectroscope to see its transition.</li>}
        {cobalt && <li>Cobalt glass removes sodium's yellow, so potassium's lilac can be seen even with sodium present.</li>}
      </ul>}
    />
  )
}

function Spectroscope({ lines, maxRel, picked, onPick }: { lines: Line[]; maxRel: number; picked: Line | null; onPick: (l: Line) => void }) {
  const x = (nm: number) => ((nm - 380) / 400) * 100
  return (
    <div className='w-[min(560px,90vw)] rounded-lg border border-slate-700 bg-slate-950/90 p-2 text-slate-200 shadow-lg'>
      <div className='mb-1 flex justify-between text-[10px]'><span>Spectroscope</span><span>click a line</span></div>
      <div className='relative h-12 overflow-hidden rounded bg-black'>
        {lines.map((l, i) => {
          const a = Math.min(1, Math.sqrt(l.rel / maxRel))
          const w = Math.max(0.35, ((l.width ?? 0.8) / 400) * 100 * 2)
          return <button key={i} type='button' title={`${l.nm} nm · ${l.source}`} onClick={() => onPick(l)} className={cxs('absolute top-0 h-full cursor-pointer', picked?.nm === l.nm && picked.source === l.source && 'outline outline-1 outline-white')} style={{ left: `${x(l.nm) - w / 2}%`, width: `${w}%`, background: wavelengthToColor(l.nm), opacity: Math.max(0.15, a) }} />
        })}
      </div>
      <div className='relative mt-0.5 h-3 text-[9px] text-slate-400'>{[400, 450, 500, 550, 600, 650, 700, 750].map((nm) => <span key={nm} className='absolute -translate-x-1/2' style={{ left: `${x(nm)}%` }}>{nm}</span>)}</div>
    </div>
  )
}

function FlameScene({ colour, brightness, airHole, inFlame, loopSalt, onDip, onClean, onLoop }: { colour: string; brightness: number; airHole: 'open' | 'closed'; inFlame: boolean; loopSalt: string | null; onDip: (id: string) => void; onClean: () => void; onLoop: () => void }) {
  const outer = useRef<THREE.Mesh>(null)
  const inner = useRef<THREE.Mesh>(null)
  const loop = useRef<THREE.Group>(null)
  const light = useRef<THREE.PointLight>(null)
  const c = useMemo(() => new THREE.Color(), [])
  useFrame((state, dt) => {
    const t = state.clock.elapsedTime
    c.set(colour)
    const flick = 1 + 0.05 * Math.sin(t * 23) + 0.03 * Math.sin(t * 37)
    if (outer.current) { outer.current.scale.set(1, flick * (airHole === 'closed' ? 1.5 : 1), 1); (outer.current.material as THREE.MeshBasicMaterial).color.copy(c); (outer.current.material as THREE.MeshBasicMaterial).opacity = Math.min(0.9, 0.25 + 0.2 * brightness) }
    if (inner.current) inner.current.visible = airHole === 'open'
    if (light.current) { light.current.color.copy(c); light.current.intensity = 2 + 4 * brightness }
    if (loop.current) {
      const target = inFlame ? new THREE.Vector3(0, 1.15, 0) : new THREE.Vector3(0.9, 1.15, 0.3)
      loop.current.position.lerp(target, 1 - Math.exp(-dt * 6))
    }
  })
  const saltPos = (i: number): [number, number, number] => [-1.6 + (i % 4) * 0.45, 0.02, 0.6 + Math.floor(i / 4) * 0.45]
  return (
    <group>
      <mesh position={[0, -0.02, 0]} receiveShadow><boxGeometry args={[5, 0.04, 2.6]} /><meshStandardMaterial color='#1e293b' roughness={0.9} /></mesh>
      <mesh position={[0, 0.06, 0]}><cylinderGeometry args={[0.25, 0.3, 0.08, 32]} /><meshStandardMaterial color='#334155' metalness={0.6} /></mesh>
      <mesh position={[0, 0.45, 0]}><cylinderGeometry args={[0.06, 0.06, 0.75, 20]} /><meshStandardMaterial color='#94a3b8' metalness={0.8} roughness={0.25} /></mesh>
      <mesh position={[0, 0.2, 0]}><torusGeometry args={[0.07, 0.015, 8, 20]} /><meshStandardMaterial color={airHole === 'open' ? '#0f172a' : '#94a3b8'} /></mesh>
      <mesh ref={outer} position={[0, 1.1, 0]}><coneGeometry args={[0.14, 0.7, 24, 1, true]} /><meshBasicMaterial transparent opacity={0.5} depthWrite={false} side={THREE.DoubleSide} blending={THREE.AdditiveBlending} /></mesh>
      <mesh ref={inner} position={[0, 0.93, 0]}><coneGeometry args={[0.07, 0.3, 20, 1, true]} /><meshBasicMaterial color='#38bdf8' transparent opacity={0.6} depthWrite={false} blending={THREE.AdditiveBlending} /></mesh>
      <pointLight ref={light} position={[0, 1.1, 0.2]} distance={6} decay={1.6} />
      <group ref={loop} position={[0.9, 1.15, 0.3]} onClick={(e) => { e.stopPropagation(); onLoop() }}>
        <mesh rotation={[0, 0, Math.PI / 2]} position={[0.5, 0, 0]}><cylinderGeometry args={[0.006, 0.006, 1, 6]} /><meshStandardMaterial color='#cbd5e1' metalness={0.9} /></mesh>
        <mesh position={[0, 0, 0]}><torusGeometry args={[0.03, 0.006, 6, 16]} /><meshStandardMaterial color='#e2e8f0' metalness={0.9} emissive={inFlame ? '#f97316' : '#000'} emissiveIntensity={inFlame ? 0.8 : 0} /></mesh>
        <mesh position={[1.05, 0, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.03, 0.03, 0.25, 10]} /><meshStandardMaterial color='#78350f' /></mesh>
        <Label position={[0.6, 0.12, 0]} small>{loopSalt ? `loop (${loopSalt})` : 'loop: click to move'}</Label>
      </group>
      {FLAME_SALTS.map((s, i) => (
        <group key={s.id} position={saltPos(i)} onClick={(e) => { e.stopPropagation(); onDip(s.id) }}>
          <mesh><cylinderGeometry args={[0.17, 0.12, 0.05, 24]} /><meshPhysicalMaterial color='#e2e8f0' transparent opacity={0.5} /></mesh>
          <mesh position={[0, 0.03, 0]}><sphereGeometry args={[0.08, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2]} /><meshStandardMaterial color={s.id === 'Cu' ? '#2dd4bf' : '#f8fafc'} roughness={0.9} /></mesh>
          <Label position={[0, 0.18, 0]} small>{s.salt}</Label>
        </group>
      ))}
      <group position={[1.6, 0, -0.5]} onClick={(e) => { e.stopPropagation(); onClean() }}>
        <mesh position={[0, 0.2, 0]}><cylinderGeometry args={[0.16, 0.16, 0.4, 24, 1, true]} /><meshPhysicalMaterial color='#e0f2fe' transparent opacity={0.3} side={THREE.DoubleSide} /></mesh>
        <mesh position={[0, 0.13, 0]}><cylinderGeometry args={[0.15, 0.15, 0.25, 24]} /><meshStandardMaterial color='#bae6fd' transparent opacity={0.5} /></mesh>
        <Label position={[0, 0.5, 0]} small>HCl (clean)</Label>
      </group>
    </group>
  )
}
