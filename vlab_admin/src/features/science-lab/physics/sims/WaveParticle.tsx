/**
 * Wave–particle duality.
 * Double slit: each electron's landing point is drawn by rejection sampling from the far-field two-slit
 * probability |ψ|² at the de Broglie wavelength. With a which-path detector the slits act incoherently, so the
 * single-slit envelope is used instead.
 * Particle in a box: Eₙ = n²h²/8mL², ψₙ = √(2/L) sin(nπx/L). "Measure position" draws a position from |ψₙ|² (the Born rule).
 */
import { useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { SimLayout } from '../../engine/Shell'
import { Graph } from '../../engine/Graph'
import { Btn, Note, Readout, Slider, Toggle } from '../../engine/ui'
import { useOnReset, useParams, useSim, useTicker } from '../../engine/core'
import { Label, Polyline } from '../../engine/three'
import { boxEnergyEv, boxPsi, doubleSlit, electronLambdaNm, HC_EV_NM } from '../science/modern'

type Mode = 'slits' | 'box'
export default function WaveParticle() {
  const [mode, setMode] = useState<Mode>('slits')
  const { clock } = useSim()
  const mp = { modes: [{ value: 'slits', label: 'Electron double slit' }, { value: 'box', label: 'Particle in a box' }], mode, onMode: (m: string) => { clock.reset(); setMode(m as Mode) } }
  return mode === 'slits' ? <Slits {...mp} /> : <Box {...mp} />
}
type MP = { modes: { value: string; label: string }[]; mode: Mode; onMode: (m: string) => void }

const MAXHITS = 6000
const BINS = 120
const SCREEN_MM = 2 // half-width of the detector (mm)
const L_M = 1 // slit-to-screen distance (m)

function Slits(mp: MP) {
  const { p, set, spec } = useParams()
  const { clock } = useSim()
  useTicker(8)
  const [which, setWhich] = useState(false)
  const lam = electronLambdaNm(p.voltage) // nm
  const d = p.slitSep // nm
  const a = Math.min(50, d * 0.5) // slit width (nm)
  // Probability density on the screen, y in mm (both λ, d, a in nm; L in mm).
  const prob = useMemo(() => {
    const Lmm = L_M * 1000
    return (y: number) => (which ? doubleSlit(y, lam, 0, a, Lmm) : doubleSlit(y, lam, d, a, Lmm))
  }, [lam, d, a, which])
  const hits = useRef<{ y: number; z: number }[]>([])
  const hist = useRef(new Float32Array(BINS))
  const spawn = useRef(0)
  const mesh = useRef<THREE.InstancedMesh>(null)
  const m4 = useMemo(() => new THREE.Matrix4(), [])
  const clear = () => { hits.current = []; hist.current = new Float32Array(BINS); spawn.current = 0 }
  useOnReset(clear)
  const sample = () => {
    for (let k = 0; k < 2000; k++) { const y = (Math.random() * 2 - 1) * SCREEN_MM; if (Math.random() < prob(y)) return y }
    return (Math.random() * 2 - 1) * SCREEN_MM
  }
  const addHit = () => {
    if (hits.current.length >= MAXHITS) return
    const y = sample()
    hits.current.push({ y, z: (Math.random() - 0.5) * 1.4 })
    const b = Math.floor(((y + SCREEN_MM) / (2 * SCREEN_MM)) * BINS)
    if (b >= 0 && b < BINS) hist.current[b]++
  }
  useFrame((_, rdt) => {
    if (clock.playing) {
      spawn.current += p.rate * Math.min(rdt, 0.05) * clock.speed
      while (spawn.current >= 1) { spawn.current--; addHit() }
    }
    const m = mesh.current
    if (!m) return
    hits.current.forEach((h, i) => { m4.makeTranslation(3, (h.y / SCREEN_MM) * 1.4, h.z); m.setMatrixAt(i, m4) })
    m.count = hits.current.length
    m.instanceMatrix.needsUpdate = true
  })
  const n = hits.current.length
  const binW = (2 * SCREEN_MM) / BINS
  const histPts: [number, number][] = Array.from(hist.current, (c, i) => [-SCREEN_MM + (i + 0.5) * binW, c])
  const norm = useMemo(() => { let s = 0; for (let i = 0; i < 400; i++) s += prob(-SCREEN_MM + ((i + 0.5) * 2 * SCREEN_MM) / 400); return s / 400 }, [prob])
  const theory: [number, number][] = Array.from({ length: 401 }, (_, i) => { const y = -SCREEN_MM + (i * 2 * SCREEN_MM) / 400; return [y, (prob(y) / norm) * (n / BINS)] })
  const fringe = (lam / d) * L_M * 1000 // mm
  return (
    <SimLayout
      {...mp}
      camera={{ position: [0, 1.5, 6], target: [0.5, 0, 0] }}
      dark
      scene={<group>
        <mesh position={[-3, 0, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.25, 0.3, 0.8, 24]} /><meshStandardMaterial color='#64748b' metalness={0.7} /></mesh>
        <Label position={[-3, -0.6, 0]} color='#e2e8f0' small always>Electron gun {p.voltage} V</Label>
        {/* Slit plate with two openings. */}
        {[[0, 1.05, 1.3], [0, -1.05, 1.3], [0, 0, 0.16]].map(([x, y, h], i) => <mesh key={i} position={[x, y, 0]}><boxGeometry args={[0.06, h, 1.6]} /><meshStandardMaterial color='#94a3b8' /></mesh>)}
        {which && [0.28, -0.28].map((y) => <mesh key={y} position={[0.15, y, 0.85]}><boxGeometry args={[0.15, 0.15, 0.15]} /><meshStandardMaterial color='#f59e0b' emissive='#b45309' /></mesh>)}
        <Label position={[0, 1.9, 0]} color='#e2e8f0' small always>d = {d} nm</Label>
        <mesh position={[3.02, 0, 0]}><boxGeometry args={[0.02, 2.9, 1.6]} /><meshStandardMaterial color='#0f172a' /></mesh>
        <instancedMesh ref={mesh} args={[undefined, undefined, MAXHITS]}><sphereGeometry args={[0.012, 5, 4]} /><meshBasicMaterial color='#4ade80' /></instancedMesh>
        <Label position={[3, -1.7, 0]} color='#e2e8f0' small always>screen ±{SCREEN_MM} mm, {L_M} m away</Label>
      </group>}
      graph={<Graph title='Detected electrons along the screen' xLabel='y (mm)' yLabel='count per bin' series={[{ label: 'Counts', color: '#16a34a', points: histPts }, { label: which ? 'Expected |ψ|² (no interference)' : 'Expected |ψ|² (two-slit)', color: '#94a3b8', points: theory, dashed: true }]} height={160} />}
      controls={<div className='space-y-3'>
        <Slider spec={spec('voltage')} value={p.voltage} onChange={(v) => { set('voltage', v); clear() }} />
        <Slider spec={spec('slitSep')} value={p.slitSep} onChange={(v) => { set('slitSep', v); clear() }} />
        <Slider spec={spec('rate')} value={p.rate} onChange={(v) => set('rate', v)} />
        <Toggle label='Which-slit detector on' checked={which} onChange={(v) => { setWhich(v); clear() }} />
        <div className='grid grid-cols-2 gap-1'><Btn onClick={addHit}>Fire one electron</Btn><Btn onClick={clear}>Clear screen</Btn></div>
        <Note>Press Play to fire electrons one at a time at the chosen rate. Changing a setting clears the screen.</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='de Broglie wavelength λ = h/p' value={lam * 1000} unit='pm' strong />
        <Readout label='Electron momentum p' value={(6.62607015e-34 / (lam * 1e-9)).toExponential(3)} unit='kg·m/s' />
        <Readout label='Fringe spacing λL/d' value={fringe} unit='mm' strong />
        <Readout label='Slit width' value={a} unit='nm' />
        <Readout label='Electrons detected' value={n} />
        <Readout label='Pattern' value={which ? 'No fringes: the path is known' : 'Interference fringes'} />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>Individual electrons arrive at random points; only after many hits do fringes appear.</li><li>A higher voltage gives a larger momentum, a shorter λ and closer fringes.</li><li>Detecting which slit each electron passes through destroys the interference.</li></ul>}
    />
  )
}

function Box(mp: MP) {
  const { p, set, spec } = useParams()
  const [n, setN] = useState(1)
  const [marks, setMarks] = useState<number[]>([])
  const Lnm = p.boxL
  const E = (k: number) => boxEnergyEv(k, Lnm)
  const W = 4 // scene width of the box
  const psi: [number, number][] = Array.from({ length: 201 }, (_, i) => { const x = (i / 200) * Lnm; return [x, boxPsi(n, x, Lnm)] })
  const prob: [number, number][] = psi.map(([x, y]) => [x, y * y])
  const peak = 2 / Lnm
  const measure = (count: number) => {
    const out: number[] = []
    for (let c = 0; c < count; c++) for (let k = 0; k < 500; k++) { const x = Math.random() * Lnm; if (Math.random() * peak < boxPsi(n, x, Lnm) ** 2) { out.push(x); break } }
    setMarks((m) => [...m, ...out].slice(-400))
  }
  const pts3 = prob.map(([x, y]) => [(x / Lnm - 0.5) * W, (y / peak) * 1.6 + 0.02, 0] as [number, number, number])
  const wave3 = psi.map(([x, y]) => [(x / Lnm - 0.5) * W, (y / Math.sqrt(peak)) * 0.8 + 2.2, 0] as [number, number, number])
  const photon = n > 1 ? HC_EV_NM / (E(n) - E(n - 1)) : null
  return (
    <SimLayout
      {...mp}
      camera={{ position: [0, 1.6, 6], target: [0, 1.2, 0] }}
      scene={<group>
        {[-W / 2, W / 2].map((x) => <mesh key={x} position={[x, 1.6, 0]}><boxGeometry args={[0.08, 3.4, 0.6]} /><meshStandardMaterial color='#475569' /></mesh>)}
        <mesh position={[0, 0, 0]}><boxGeometry args={[W, 0.02, 0.6]} /><meshStandardMaterial color='#cbd5e1' /></mesh>
        <Polyline points={pts3} color='#7c3aed' radius={0.02} />
        <Polyline points={wave3} color='#2563eb' radius={0.015} />
        <mesh position={[0, 2.2, -0.01]}><boxGeometry args={[W, 0.005, 0.005]} /><meshBasicMaterial color='#94a3b8' /></mesh>
        <Label position={[-W / 2 - 0.5, 2.2, 0]} small always>ψ</Label>
        <Label position={[-W / 2 - 0.5, 0.8, 0]} small always>|ψ|²</Label>
        {marks.map((x, i) => <mesh key={i} position={[(x / Lnm - 0.5) * W, 0.06, ((i * 0.618) % 1 - 0.5) * 0.4]}><sphereGeometry args={[0.03, 6, 5]} /><meshBasicMaterial color='#dc2626' /></mesh>)}
      </group>}
      graph={<Graph title={`Wavefunction ψ${n} and probability |ψ${n}|²`} xLabel='x (nm)' yLabel='ψ (nm^-½), |ψ|² (nm⁻¹)' series={[{ label: 'ψ', color: '#2563eb', points: psi }, { label: '|ψ|²', color: '#7c3aed', points: prob }]} height={150} />}
      controls={<div className='space-y-3'>
        <Slider spec={spec('boxL')} value={p.boxL} onChange={(v) => { set('boxL', v); setMarks([]) }} />
        <div className='grid grid-cols-6 gap-1'>{[1, 2, 3, 4, 5, 6].map((k) => <Btn key={k} tone={k === n ? 'primary' : 'default'} onClick={() => { setN(k); setMarks([]) }}>n={k}</Btn>)}</div>
        <div className='grid grid-cols-3 gap-1'><Btn onClick={() => measure(1)}>Measure position</Btn><Btn onClick={() => measure(100)}>Measure 100×</Btn><Btn onClick={() => setMarks([])}>Clear</Btn></div>
        <Note>Each measurement finds the electron at one place, drawn from |ψ|². Many measurements reproduce the curve.</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label={`Energy E${n} = n²h²/8mL²`} value={E(n)} unit='eV' strong />
        <Readout label='Ground state E₁' value={E(1)} unit='eV' />
        <Readout label='Nodes inside the box' value={n - 1} />
        {photon && <Readout label={`Photon for n=${n}→${n - 1}`} value={photon} unit='nm' />}
        <Readout label='Measurements' value={marks.length} />
        <Readout label='Fraction in the left half' value={marks.length ? marks.filter((x) => x < Lnm / 2).length / marks.length : '—'} />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>Only discrete energies are allowed, rising as n²; halving L quadruples every energy.</li><li>The lowest energy is not zero: a confined particle cannot be at rest.</li><li>The electron is never found at a node, where |ψ|² = 0.</li></ul>}
    />
  )
}
