/**
 * Bohr model of hydrogen-like atoms (H, He⁺, Li²⁺). Level energies are Eₙ = −13.606 Z²/n² eV. Emitted or absorbed
 * photon wavelengths use the reduced-mass Rydberg relation. Absorption happens only when the photon energy matches
 * a transition from the current level (the tolerance is the slider resolution).
 */
import { useMemo, useRef, useState } from 'react'
// Frames are relayed through the simulation clock: this component is rendered outside the <Canvas>.
import { useAnyFrame as useFrame } from '../../engine/core'
import * as THREE from 'three'
import { SimLayout } from '../../engine/Shell'
import { Btn, Note, Readout, Segmented, Range, Toggle } from '../../engine/ui'
import { useOnReset, useSim } from '../../engine/core'
import { Label, wavelengthToColor } from '../../engine/three'
import { HC_EV_NM, SERIES, bohrRadiusPm, levelEv, transitionNm } from '../science/modern'

const NMAX = 6
const ATOMS = [{ z: 1, label: 'Hydrogen H', mu: 0.99945568 }, { z: 2, label: 'Helium ion He⁺', mu: 0.99986295 }, { z: 3, label: 'Lithium ion Li²⁺', mu: 0.99992097 }] as const
const rDisp = (n: number) => 0.35 * n * n
type Line = { nm: number; ni: number; nf: number; kind: 'emission' | 'absorption' }
const seriesOf = (nf: number) => SERIES.find((s) => s.nf === nf)
const colourOf = (nm: number) => (nm >= 380 && nm <= 750 ? wavelengthToColor(nm) : nm < 380 ? '#a78bfa' : '#f87171')

export default function AtomicSpectra() {
  const { clock } = useSim()
  const [zi, setZi] = useState(0)
  const atom = ATOMS[zi]
  const Z = atom.z
  const [n, setN] = useState(1)
  const [mode, setMode] = useState<'emission' | 'absorption'>('emission')
  const [lines, setLines] = useState<Line[]>([])
  const [last, setLast] = useState<Line | null>(null)
  const [probe, setProbe] = useState(121.6)
  const [msg, setMsg] = useState<string | null>(null)
  const [discharge, setDischarge] = useState(false)
  const photon = useRef<{ t: number; nm: number; out: boolean } | null>(null)
  const nRef = useRef(n); nRef.current = n
  const timer = useRef(0)
  useOnReset(() => { setN(1); setLines([]); setLast(null); setMsg(null) })

  const nm = (ni: number, nf: number) => transitionNm(ni, nf, Z, atom.mu)
  const emit = (to: number) => {
    const from = nRef.current
    if (to >= from) return
    const l: Line = { nm: nm(from, to), ni: from, nf: to, kind: 'emission' }
    setLines((ls) => [...ls.slice(-199), l]); setLast(l); setN(to); nRef.current = to
    photon.current = { t: 0, nm: l.nm, out: true }
    setMsg(null)
  }
  const excite = (to: number) => { if (to > nRef.current) { setN(to); nRef.current = to; setMsg(`Excited to n = ${to} by an electron collision in the discharge.`) } }
  const fire = () => {
    // Absorbed only if the photon energy equals a level gap from the current level, within the slider resolution.
    const Eph = HC_EV_NM / probe
    let hit: number | null = null
    for (let m = n + 1; m <= 30; m++) { const need = nm(m, n); if (Math.abs(need - probe) <= Math.max(0.05, need * 2e-4)) { hit = m; break } }
    const ion = -levelEv(n, Z) * atom.mu
    photon.current = { t: 0, nm: probe, out: false }
    if (Eph >= ion) { setMsg(`Ionised: the photon (${Eph.toFixed(2)} eV) exceeds the binding energy ${ion.toFixed(2)} eV; the electron leaves with ${(Eph - ion).toFixed(2)} eV.`); setN(1); nRef.current = 1; return }
    if (hit && hit > NMAX) { setMsg(`Absorbed: n = ${n} → ${hit} (above the levels drawn); the electron is put back in n = ${n} for display.`); return }
    if (hit) { const l: Line = { nm: probe, ni: n, nf: hit, kind: 'absorption' }; setLines((ls) => [...ls.slice(-199), l]); setLast(l); setN(hit); nRef.current = hit; setMsg(`Absorbed: n = ${l.ni} → ${hit}.`) }
    else setMsg(`Not absorbed: ${Eph.toFixed(3)} eV does not match any gap from n = ${n}. The photon passes through.`)
  }

  // Discharge tube: random excitations and cascades (downward jumps picked with equal probability; a stated simplification, not true Einstein A-coefficients).
  useFrame((_, dt) => {
    if (photon.current) { photon.current.t += dt; if (photon.current.t > 1.6) photon.current = null }
    if (!discharge || !clock.playing) return
    timer.current += dt * clock.speed
    if (timer.current < 0.35) return
    timer.current = 0
    if (nRef.current === 1) excite(2 + Math.floor(Math.random() * (NMAX - 1)))
    else emit(1 + Math.floor(Math.random() * (nRef.current - 1)))
  })

  const seriesLines = useMemo(() => SERIES.slice(0, 3).map((s) => ({ ...s, lines: Array.from({ length: NMAX - s.nf }, (_, i) => ({ ni: s.nf + 1 + i, nm: transitionNm(s.nf + 1 + i, s.nf, Z, atom.mu) })) })), [Z, atom.mu])

  return (
    <SimLayout
      camera={{ position: [0, 9, 14], target: [0, 0, 0] }}
      dark
      scene={<group>
        <mesh><sphereGeometry args={[0.18 + Z * 0.04, 24, 16]} /><meshStandardMaterial color='#ef4444' emissive='#7f1d1d' /></mesh>
        {Array.from({ length: NMAX }, (_, i) => i + 1).map((k) => (
          <mesh key={k} rotation={[-Math.PI / 2, 0, 0]} onClick={(e) => { e.stopPropagation(); if (mode === 'emission') { if (k > n) excite(k); else emit(k) } }}>
            <ringGeometry args={[rDisp(k) - 0.03, rDisp(k) + 0.03, 128]} />
            <meshBasicMaterial color={k === n ? '#38bdf8' : '#475569'} side={THREE.DoubleSide} />
          </mesh>
        ))}
        {Array.from({ length: NMAX }, (_, i) => i + 1).map((k) => <Label key={k} position={[rDisp(k), 0.2, 0]} color='#cbd5e1' small>n={k}</Label>)}
        <Electron n={n} Z={Z} />
        <Photon state={photon} n={n} />
      </group>}
      overlay={<LevelDiagram Z={Z} n={n} last={last} onPick={(k) => { if (mode !== 'emission') return; if (k > n) excite(k); else emit(k) }} />}
      graph={<Spectrum lines={lines} seriesLines={seriesLines} />}
      controls={<div className='space-y-3'>
        <Segmented label='Atom' value={String(zi)} onChange={(v) => { setZi(Number(v)); setN(1); nRef.current = 1; setLines([]); setLast(null) }} options={ATOMS.map((a, i) => ({ value: String(i), label: a.label }))} />
        <Segmented label='Experiment' value={mode} onChange={setMode} options={[{ value: 'emission', label: 'Emission' }, { value: 'absorption', label: 'Absorption' }]} />
        {mode === 'emission' ? <>
          <Note>Click a higher orbit or level to excite the electron; click a lower one to make it drop and emit a photon.</Note>
          <div className='grid grid-cols-3 gap-1'>{Array.from({ length: NMAX }, (_, i) => i + 1).map((k) => <Btn key={k} tone={k === n ? 'primary' : 'default'} onClick={() => (k > n ? excite(k) : emit(k))}>n = {k}</Btn>)}</div>
          <Toggle label='Discharge tube (random excitations while playing)' checked={discharge} onChange={setDischarge} />
        </> : <>
          <Range label='Photon wavelength' unit='nm' value={probe} min={Z === 1 ? 90 : 10} max={Z === 1 ? 2000 : 1100} step={0.1} onChange={setProbe} />
          <div className='grid grid-cols-2 gap-1'>
            <Btn tone='primary' onClick={fire}>Fire photon</Btn>
            <Btn onClick={() => setProbe(Math.round(nm(n + 1, n) * 10) / 10)}>Tune to n→{n + 1}</Btn>
          </div>
        </>}
        {msg && <Note tone={msg.startsWith('Not') ? 'warn' : 'ok'}>{msg}</Note>}
        <Btn onClick={() => { setLines([]); setLast(null) }}>Clear spectrum</Btn>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Current level' value={`n = ${n}`} strong />
        <Readout label='Energy Eₙ = −13.606 Z²/n²' value={levelEv(n, Z)} unit='eV' />
        <Readout label='Orbit radius rₙ = n²a₀/Z' value={bohrRadiusPm(n, Z)} unit='pm' />
        <Readout label='Ionisation energy from ground' value={-levelEv(1, Z) * atom.mu} unit='eV' />
        {last && <Readout label={`Last photon (${last.kind}) n=${Math.max(last.ni, last.nf)}↔${Math.min(last.ni, last.nf)}`} value={last.nm} unit='nm' strong />}
        {last && <Readout label='Photon energy' value={HC_EV_NM / last.nm} unit='eV' />}
        {last && <Readout label='Series / region' value={Z === 1 ? `${seriesOf(Math.min(last.ni, last.nf))?.name ?? '—'} (${last.nm < 380 ? 'UV' : last.nm > 750 ? 'IR' : 'visible'})` : last.nm < 380 ? 'ultraviolet' : last.nm > 750 ? 'infrared' : 'visible'} />}
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'>
        <li>Only the energy differences between allowed levels appear as lines, so the spectrum is a set of sharp lines, not a continuum.</li>
        <li>Transitions that end on n = 2 (Balmer) give hydrogen's visible lines: 656, 486, 434 and 410 nm.</li>
        <li>An absorption line appears only when the photon energy matches a level gap exactly.</li>
        <li>For He⁺ the energies scale by Z² = 4, so every wavelength is about four times shorter.</li>
      </ul>}
    />
  )
}

function Electron({ n, Z }: { n: number; Z: number }) {
  const ref = useRef<THREE.Mesh>(null)
  const ang = useRef(0)
  const { clock } = useSim()
  useFrame((_, dt) => {
    if (clock.playing) ang.current += (dt * clock.speed * 3 * Z * Z) / (n * n * n) // Bohr: ω ∝ Z²/n³
    ref.current?.position.set(rDisp(n) * Math.cos(ang.current), 0, -rDisp(n) * Math.sin(ang.current))
  })
  return <mesh ref={ref}><sphereGeometry args={[0.14, 16, 12]} /><meshStandardMaterial color='#38bdf8' emissive='#0ea5e9' emissiveIntensity={0.8} /></mesh>
}

function Photon({ state, n }: { state: React.MutableRefObject<{ t: number; nm: number; out: boolean } | null>; n: number }) {
  const ref = useRef<THREE.Mesh>(null)
  const mat = useRef<THREE.MeshBasicMaterial>(null)
  useFrame(() => {
    const s = state.current
    if (!ref.current) return
    ref.current.visible = !!s
    if (!s) return
    const r0 = rDisp(n)
    const d = s.out ? r0 + s.t * 8 : Math.max(r0, 14 - s.t * 8)
    ref.current.position.set(d * 0.7, 0.3, d * 0.7)
    mat.current?.color.set(colourOf(s.nm))
  })
  return <mesh ref={ref} visible={false}><sphereGeometry args={[0.22, 16, 12]} /><meshBasicMaterial ref={mat} /></mesh>
}

function LevelDiagram({ Z, n, last, onPick }: { Z: number; n: number; last: Line | null; onPick: (k: number) => void }) {
  const E1 = levelEv(1, Z)
  const y = (k: number) => 158 - (1 - levelEv(k, Z) / E1) * 150 // ground state at the bottom, 0 eV at the top
  return (
    <div className='rounded-md bg-slate-900/80 p-2 text-[10px] text-slate-200'>
      <div className='mb-1 font-semibold'>Energy levels</div>
      <svg width={170} height={170}>
        <line x1={4} x2={166} y1={8} y2={8} stroke='#64748b' strokeDasharray='3 3' />
        <text x={120} y={18} fill='#94a3b8' fontSize={8}>0 eV (ionised)</text>
        {Array.from({ length: NMAX }, (_, i) => i + 1).map((k) => (
          <g key={k} onClick={() => onPick(k)} style={{ cursor: 'pointer' }}>
            <rect x={4} y={y(k) - 5} width={162} height={10} fill='transparent' />
            <line x1={10} x2={110} y1={y(k)} y2={y(k)} stroke={k === n ? '#38bdf8' : '#cbd5e1'} strokeWidth={k === n ? 2.5 : 1} />
            {(k <= 3 || k === NMAX) && <text x={114} y={y(k) + 3} fill='#cbd5e1' fontSize={9}>n={k} {levelEv(k, Z).toFixed(2)}</text>}
          </g>
        ))}
        {last && <line x1={60} x2={60} y1={y(last.ni)} y2={y(last.nf)} stroke={colourOf(last.nm)} strokeWidth={2} markerEnd='url(#ah)' />}
        <defs><marker id='ah' markerWidth={6} markerHeight={6} refX={3} refY={3} orient='auto'><path d='M0,0 L6,3 L0,6 z' fill='#e2e8f0' /></marker></defs>
      </svg>
    </div>
  )
}

function Spectrum({ lines, seriesLines }: { lines: Line[]; seriesLines: { name: string; nf: number; lines: { ni: number; nm: number }[] }[] }) {
  // Logarithmic wavelength axis, 50–2000 nm.
  const x = (nm: number) => ((Math.log10(nm) - Math.log10(10)) / (Math.log10(2000) - Math.log10(10))) * 100
  const uniq = new Map<string, Line>(); lines.forEach((l) => uniq.set(`${l.kind}-${l.nm.toFixed(1)}`, l))
  const band = Array.from({ length: 8 }, (_, i) => wavelengthToColor(380 + (i / 7) * 370)).join(',')
  return (
    <div className='space-y-1 text-[10px] text-slate-600'>
      <div className='font-semibold text-slate-700'>Observed spectrum (logarithmic wavelength scale; the coloured band is the visible region)</div>
      <div className='relative h-10 overflow-hidden rounded bg-slate-900'>
        <div className='absolute top-0 h-1.5' style={{ left: `${x(380)}%`, width: `${x(750) - x(380)}%`, background: `linear-gradient(90deg, ${band})` }} />
        {[...uniq.values()].map((l, i) => <div key={i} title={`${l.nm.toFixed(1)} nm (${l.kind})`} className='absolute top-0 h-full' style={{ left: `${x(l.nm)}%`, width: 2, background: l.kind === 'emission' ? colourOf(l.nm) : '#e2e8f0', boxShadow: l.kind === 'emission' ? `0 0 6px ${colourOf(l.nm)}` : 'none', opacity: l.kind === 'emission' ? 1 : 0.5 }} />)}
      </div>
      <div className='relative h-4'>{[10, 50, 100, 200, 400, 700, 1000, 2000].map((w) => <span key={w} className='absolute -translate-x-1/2' style={{ left: `${x(w)}%` }}>{w}</span>)}</div>
      <div className='grid gap-1 sm:grid-cols-3'>{seriesLines.map((s) => <div key={s.name}><b>{s.name}</b> (→ n={s.nf}): {s.lines.map((l) => `${l.nm.toFixed(1)}`).join(', ')} nm</div>)}</div>
    </div>
  )
}
