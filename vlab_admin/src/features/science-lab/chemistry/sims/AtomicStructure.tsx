/** Atomic structure explorer: build atoms, ions and isotopes; Bohr, cloud and orbital views; excitation. */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { Line } from '@react-three/drei'
import * as THREE from 'three'
import { Minus, Plus, Zap } from 'lucide-react'
import { SimLayout } from '../../engine/Shell'
import { useOnReset, useSim } from '../../engine/core'
import { Btn, Note, Readout, Segmented, Select } from '../../engine/ui'
import { Label } from '../../engine/three'
import { ELEMENTS, BY_Z, CATEGORIES } from '../science/elements'
import { commonMassNumber, configuration, hydrogenLevel, isotopeStatus, photonNm, shells, shortConfig, subshellName, unpaired, valenceElectrons } from '../science/atom'
import { sampleOrbital } from '../science/orbitals'
import { wavelengthToColor } from '../../engine/three'

type View = 'bohr' | 'cloud' | 'orbital'
const SHELL_R = (n: number) => 1.1 + n * 0.75

/** Nucleons packed in a sphere (golden-spiral shells) so Z and N stay countable. */
function Nucleus({ z, n }: { z: number; n: number }) {
  const pts = useMemo(() => {
    const total = z + n
    const r0 = 0.12
    const out: { p: [number, number, number]; proton: boolean }[] = []
    const R = r0 * Math.cbrt(total) * 1.15
    const ga = Math.PI * (3 - Math.sqrt(5))
    for (let i = 0; i < total; i++) {
      const f = (i + 0.5) / total
      const rr = R * Math.cbrt(f)
      const y = 1 - 2 * ((i * 0.618034) % 1)
      const rad = Math.sqrt(1 - y * y)
      const th = ga * i
      out.push({ p: [Math.cos(th) * rad * rr, y * rr, Math.sin(th) * rad * rr], proton: false })
    }
    // Interleave protons evenly through the nucleus.
    const step = total / Math.max(1, z)
    for (let k = 0; k < z; k++) out[Math.min(total - 1, Math.floor(k * step))].proton = true
    return out
  }, [z, n])
  return <group>{pts.map((x, i) => <mesh key={i} position={x.p} castShadow><sphereGeometry args={[0.1, 16, 12]} /><meshStandardMaterial color={x.proton ? '#e11d48' : '#94a3b8'} roughness={0.4} /></mesh>)}</group>
}

function Bohr({ perShell, excite }: { perShell: number[]; excite: React.MutableRefObject<{ t: number; from: number; to: number } | null> }) {
  const group = useRef<THREE.Group>(null)
  const { clock } = useSim()
  const electrons = useRef<THREE.Mesh[]>([])
  const photon = useRef<THREE.Mesh>(null)
  const list = useMemo(() => perShell.flatMap((count, s) => Array.from({ length: count }, (_, k) => ({ shell: s + 1, k, count }))), [perShell])
  const outer = list.length - 1
  useFrame((_, delta) => {
    const t = clock.time
    list.forEach((e, i) => {
      const m = electrons.current[i]
      if (!m) return
      let r = SHELL_R(e.shell)
      const ex = excite.current
      if (ex && i === outer) {
        // 0–1 s: jump up, 1–2.5 s: excited, 2.5–3.5 s: fall back and emit.
        const p = ex.t
        const target = SHELL_R(ex.to)
        r = p < 1 ? SHELL_R(ex.from) + (target - SHELL_R(ex.from)) * p : p < 2.5 ? target : p < 3.5 ? target + (SHELL_R(ex.from) - target) * (p - 2.5) : SHELL_R(ex.from)
      }
      const w = 0.9 / Math.sqrt(e.shell)
      const a = (2 * Math.PI * e.k) / e.count + t * w
      const tilt = e.shell * 0.5
      m.position.set(Math.cos(a) * r, Math.sin(a) * r * Math.sin(tilt) * 0.35, Math.sin(a) * r)
    })
    const ex = excite.current
    if (ex) {
      ex.t += delta
      if (photon.current) {
        const on = ex.t > 2.5 && ex.t < 5
        photon.current.visible = on
        if (on) { const d = (ex.t - 2.5) * 3 + SHELL_R(ex.from); photon.current.position.set(d, 0.4, 0) }
      }
      if (ex.t > 5) excite.current = null
    } else if (photon.current) photon.current.visible = false
  })
  return (
    <group ref={group}>
      {perShell.map((_, s) => {
        const r = SHELL_R(s + 1)
        const pts = Array.from({ length: 97 }, (_, i) => { const a = (i / 96) * Math.PI * 2; return new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r * Math.sin((s + 1) * 0.5) * 0.35, Math.sin(a) * r) })
        return <group key={s}><Line points={pts} color='#94a3b8' lineWidth={1} transparent opacity={0.6} /><Label position={[r + 0.15, 0.2, 0]} small measure>n = {s + 1} ({perShell[s]})</Label></group>
      })}
      {list.map((_, i) => <mesh key={i} ref={(m) => { if (m) electrons.current[i] = m }}><sphereGeometry args={[0.09, 14, 10]} /><meshStandardMaterial color='#2563eb' emissive='#1d4ed8' emissiveIntensity={0.4} /></mesh>)}
      <mesh ref={photon} visible={false}><sphereGeometry args={[0.12, 12, 10]} /><meshBasicMaterial color='#facc15' /></mesh>
    </group>
  )
}

/** Electron cloud: radial densities of every occupied subshell (hydrogen-like, scaled by shell). */
function Cloud({ config, orbitalOnly }: { config: { n: number; l: number; electrons: number }[]; orbitalOnly: boolean }) {
  const geom = useMemo(() => {
    const positions: number[] = [], colours: number[] = []
    const palette = ['#0ea5e9', '#14b8a6', '#a855f7', '#f59e0b']
    const subs = orbitalOnly ? config.slice(-1) : config
    subs.forEach((s) => {
      const keys = s.l === 0 ? ['s'] : s.l === 1 ? ['px', 'py', 'pz'] : s.l === 2 ? ['dz2', 'dxz', 'dyz', 'dxy', 'dx2y2'] : ['fz3', 'fxz2', 'fyz2', 'fxyz', 'fzx2y2', 'fxx23y2', 'fy3x2y2']
      const per = Math.ceil((orbitalOnly ? 9000 : 1800 * s.electrons) / keys.length)
      const col = new THREE.Color(palette[s.l])
      keys.forEach((k, j) => {
        const { positions: p } = sampleOrbital(s.n, k, per, 1, j + 1)
        const sc = SHELL_R(s.n) / (s.n * s.n * 1.6 + 1)
        for (let i = 0; i < p.length; i += 3) { positions.push(p[i] * sc, p[i + 1] * sc, p[i + 2] * sc); colours.push(col.r, col.g, col.b) }
      })
    })
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3))
    return g
  }, [config, orbitalOnly])
  useEffect(() => () => geom.dispose(), [geom])
  return <points geometry={geom}><pointsMaterial size={0.035} vertexColors transparent opacity={0.55} depthWrite={false} /></points>
}

export default function AtomicStructure() {
  const [z, setZ] = useState(6)
  const [neutrons, setNeutrons] = useState(6)
  const [electrons, setElectrons] = useState(6)
  const [view, setView] = useState<View>('bohr')
  const excite = useRef<{ t: number; from: number; to: number } | null>(null)
  const [lastPhoton, setLastPhoton] = useState<{ nm: number | null; from: number; to: number } | null>(null)
  const { clock } = useSim()

  const setElement = (newZ: number) => {
    const zz = Math.max(1, Math.min(118, newZ))
    setZ(zz); setElectrons(zz); setNeutrons(commonMassNumber(zz) - zz); setLastPhoton(null)
  }
  useOnReset(() => setElement(6))
  const el = BY_Z(z)
  const cfg = useMemo(() => configuration(z, electrons), [z, electrons])
  const perShell = shells(cfg)
  const A = z + neutrons
  const charge = z - electrons
  const iso = isotopeStatus(z, A)
  const valence = valenceElectrons(cfg)

  const doExcite = () => {
    if (electrons === 0) return
    const from = perShell.length, to = from + 1
    excite.current = { t: 0, from, to }
    if (!clock.playing) clock.play()
    // Exact photon wavelength only for one-electron species (H, He+, Li2+ …).
    setLastPhoton({ nm: electrons === 1 ? photonNm(hydrogenLevel(to, z) - hydrogenLevel(from, z)) : null, from, to })
  }

  return (
    <SimLayout
      camera={{ position: [0, 4, 9] }}
      modes={[{ value: 'bohr', label: 'Bohr model' }, { value: 'cloud', label: 'Electron cloud' }, { value: 'orbital', label: 'Outer orbital' }]}
      mode={view}
      onMode={(v) => setView(v as View)}
      scene={<group>
        <Nucleus z={Math.min(z, 60)} n={Math.min(neutrons, 90)} />
        <Label position={[0, -0.9, 0]} small>Nucleus: {z} p⁺, {neutrons} n⁰{z > 60 ? ' (drawn up to 150 nucleons)' : ''}</Label>
        {view === 'bohr' ? <Bohr perShell={perShell} excite={excite} /> : <Cloud config={cfg} orbitalOnly={view === 'orbital'} />}
      </group>}
      toolbarExtras={<button type='button' onClick={doExcite} className='inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium text-amber-700 hover:bg-amber-50' disabled={view !== 'bohr'} title='Promote the outermost electron one shell up'><Zap className='h-3.5 w-3.5' />Excite</button>}
      controls={<div className='space-y-3'>
        <Select label='Element' value={String(z)} options={ELEMENTS.map((e) => ({ value: String(e.atomicNumber), label: `${e.atomicNumber} ${e.symbol} — ${e.name}` }))} onChange={(v) => setElement(Number(v))} />
        {([['Protons', z, (d: number) => { const nz = Math.max(1, Math.min(118, z + d)); setZ(nz); setElectrons(Math.max(0, electrons + d)) }, '#e11d48'],
          ['Neutrons', neutrons, (d: number) => setNeutrons(Math.max(0, Math.min(200, neutrons + d))), '#64748b'],
          ['Electrons', electrons, (d: number) => setElectrons(Math.max(0, Math.min(z + 3, electrons + d))), '#2563eb']] as const).map(([label, v, change, colour]) => (
          <div key={label} className='flex items-center justify-between gap-2'>
            <span className='flex items-center gap-2 text-xs font-medium text-slate-700'><span className='h-2.5 w-2.5 rounded-full' style={{ background: colour }} />{label}</span>
            <span className='flex items-center gap-1'>
              <Btn onClick={() => change(-1)}><Minus className='h-3 w-3' /></Btn>
              <span className='w-8 text-center font-mono text-sm'>{v}</span>
              <Btn onClick={() => change(1)}><Plus className='h-3 w-3' /></Btn>
            </span>
          </div>
        ))}
        <Note>Changing protons changes the element; electrons follow so the atom stays neutral. Change electrons separately to make an ion (up to three extra).</Note>
        <Segmented label='View' value={view} onChange={setView} options={[{ value: 'bohr', label: 'Bohr' }, { value: 'cloud', label: 'Cloud' }, { value: 'orbital', label: 'Orbital' }]} />
      </div>}
      readouts={<div className='space-y-1.5'>
        <div className='flex items-center gap-3 rounded-lg border border-slate-200 p-2' style={{ background: `${CATEGORIES[el.category]?.color}33` }}>
          <div className='text-center'><div className='text-[10px] text-slate-500'>{z}</div><div className='text-2xl font-bold'>{el.symbol}</div><div className='text-[10px] text-slate-500'>{el.atomicMass}</div></div>
          <div className='text-xs'><div className='font-semibold'>{el.name}{charge !== 0 && ` ion (${charge > 0 ? `${charge}+` : `${-charge}−`})`}</div><div className='text-slate-500'>{el.categoryLabel}</div><div className='text-slate-500'>Group {el.group ?? '—'}, period {el.period}</div></div>
        </div>
        <Readout label='Atomic number Z' value={z} digits={1} />
        <Readout label='Mass number A = Z + N' value={A} digits={1} strong />
        <Readout label='Isotope' value={`${el.symbol}-${A}`} />
        <Readout label='Isotope status' value={iso.kind === 'stable' ? `Stable, ${iso.abundance}% natural` : iso.kind === 'radioactive' ? `Radioactive, t½ = ${iso.halfLife}` : 'Not a known stable isotope'} />
        <Readout label='Net charge' value={charge === 0 ? '0 (neutral atom)' : charge > 0 ? `+${charge} (cation)` : `${charge} (anion)`} strong />
        <Readout label='Configuration' value={electrons ? shortConfig(cfg) : '— (bare nucleus)'} />
        <Readout label='Electrons per shell' value={perShell.join(', ') || '—'} />
        <Readout label='Valence electrons' value={valence} digits={1} />
        <Readout label='Unpaired electrons' value={unpaired(cfg)} digits={1} />
        <Readout label='Outermost subshell' value={cfg.length ? subshellName(cfg[cfg.length - 1]) : '—'} />
      </div>}
      observations={<div className='space-y-2'>
        {lastPhoton && <Note tone='ok'>Electron promoted from n = {lastPhoton.from} to n = {lastPhoton.to}, then fell back emitting a photon{lastPhoton.nm ? <> of λ = {lastPhoton.nm.toFixed(1)} nm <span className='inline-block h-2 w-6 rounded align-middle' style={{ background: wavelengthToColor(lastPhoton.nm) }} /></> : ' (wavelength shown only for one-electron species; for this atom the Bohr picture is conceptual)'}.</Note>}
        {iso.kind === 'unknown' && <Note tone='warn'>{el.symbol}-{A} is not a naturally occurring or common isotope in the data set; such a nucleus would be very unstable or not observed.</Note>}
        {(el.group === 18 && charge === 0) && <Note>Noble gas: full outer shell, very unreactive.</Note>}
      </div>}
    />
  )
}
