/** Natural convection from a heated vertical tube: transient warm-up, seven surface thermocouples, h_exp against Churchill–Chu. */
import { useMemo, useRef, useState } from 'react'
// Frames are relayed through the simulation clock: this component is rendered outside the <Canvas>.
import { useAnyFrame as useFrame } from '../../../engine/core'
import * as THREE from 'three'
import { SimLayout } from '../../../engine/Shell'
import { Graph } from '../../../engine/Graph'
import { Btn, Readout, Segmented, Slider } from '../../../engine/ui'
import { Series, substeps, useOnReset, useParams, useSim, useSimFrame, useTicker } from '../../../engine/core'
import { Label } from '../../../engine/three'
import { WARP3, hash } from '../../scene'
import { ObsTable, useObservations } from '../../instruments'
import { naturalH, radH } from '../../science/heatlab'

const D = 0.038, L = 0.5, AREA = Math.PI * D * L, CAP = 520 // J/K (brass tube + heater)
const NTC = 7
const N_PART = 220
const S = 3 // scene units per metre

export default function NaturalConvection() {
  const { p, set, spec } = useParams()
  useTicker(8)
  const { clock } = useSim()
  const [warp, setWarp] = useState('100')
  const st = useRef({ t: 0, Ts: p.Ta })
  const ser = useRef(new Series(2000))
  useOnReset(() => { st.current = { t: 0, Ts: p.Ta }; ser.current.clear() })
  useSimFrame((dt) => {
    const s = st.current
    substeps(dt * Number(warp), 0.5, (h) => {
      const hc = naturalH(s.Ts, p.Ta, L).h, hr = radH(s.Ts, p.Ta, p.eps)
      s.Ts += ((p.power - (hc + hr) * AREA * (s.Ts - p.Ta)) / CAP) * h
      s.t += h
    })
    ser.current.push(s.t, s.Ts)
  })
  const s = st.current
  const dT = s.Ts - p.Ta
  // Local surface temperatures for a constant-flux laminar surface: ΔT(x) ∝ x^{1/5}, scaled so the mean is ΔT.
  const local = Array.from({ length: NTC }, (_, i) => { const x = (i + 0.5) / NTC; return p.Ta + dT * 1.2 * x ** 0.2 })
  const meanLocal = local.reduce((a, b) => a + b, 0) / NTC
  const nc = naturalH(s.Ts, p.Ta, L)
  const qRad = radH(meanLocal, p.Ta, p.eps) * AREA * (meanLocal - p.Ta)
  const hExp = meanLocal - p.Ta > 0.2 ? (p.power - qRad) / (AREA * (meanLocal - p.Ta)) : null
  const pts = ser.current.points
  const rising = pts.length > 10 ? (pts[pts.length - 1][1] - pts[pts.length - 10][1]) / Math.max(1e-6, pts[pts.length - 1][0] - pts[pts.length - 10][0]) : 1
  const steady = s.t > 300 && Math.abs(rising) < 1e-3
  const obs = useObservations<{ P: number; Tmean: number; hExp: number; hTh: number; Ra: number }>()

  // Rising air: the characteristic natural-convection speed u ≈ √(gβΔT·x) inside a thin layer around the tube.
  const mesh = useRef<THREE.InstancedMesh>(null)
  const m4 = useMemo(() => new THREE.Matrix4(), [])
  const parts = useRef(Array.from({ length: N_PART }, (_, i) => ({ y: hash(i, 1) * L, a: hash(i, 2) * Math.PI * 2, r: D / 2 + 0.002 + hash(i, 3) * 0.012 })))
  useFrame((_, rdt) => {
    if (!mesh.current) return
    const beta = 1 / ((s.Ts + p.Ta) / 2 + 273.15)
    parts.current.forEach((q, i) => {
      if (clock.playing) {
        const u = 0.5 * Math.sqrt(9.81 * beta * Math.max(0, dT) * Math.max(0.01, q.y))
        q.y += u * Math.min(rdt, 0.05) * clock.speed
        if (q.y > L * 1.25) { q.y = 0; q.a = Math.random() * Math.PI * 2 }
      }
      const spread = q.y > L ? (q.y - L) * 0.4 : 0
      m4.makeTranslation(Math.cos(q.a) * (q.r + spread) * S, 0.3 + q.y * S, Math.sin(q.a) * (q.r + spread) * S)
      mesh.current!.setMatrixAt(i, m4)
    })
    mesh.current.instanceMatrix.needsUpdate = true
  })
  const tint = (T: number) => new THREE.Color().setHSL(0.66 * (1 - Math.min(1, Math.max(0, (T - p.Ta) / 80))), 0.8, 0.5)
  return (
    <SimLayout
      camera={{ position: [1.4, 1.4, 2.4], target: [0, 1.1, 0] }}
      scene={<group>
        <mesh position={[0, 1.15, 0]}><boxGeometry args={[0.7, 2.1, 0.7]} /><meshPhysicalMaterial color='#e0f2fe' transparent opacity={0.1} side={2} depthWrite={false} /></mesh>
        {local.map((T, i) => <mesh key={i} position={[0, 0.3 + ((i + 0.5) / NTC) * L * S, 0]}><cylinderGeometry args={[(D / 2) * S, (D / 2) * S, (L * S) / NTC, 24]} /><meshStandardMaterial color={tint(T)} metalness={0.6} roughness={0.35} /></mesh>)}
        {local.map((T, i) => <Label key={i} position={[0.22, 0.3 + ((i + 0.5) / NTC) * L * S, 0]} measure small>T{i + 1} {T.toFixed(1)} °C</Label>)}
        <instancedMesh ref={mesh} args={[undefined, undefined, N_PART]}><sphereGeometry args={[0.008, 6, 4]} /><meshBasicMaterial color='#f97316' transparent opacity={0.7} /></instancedMesh>
        <mesh position={[0, 0.1, 0]}><boxGeometry args={[0.9, 0.2, 0.9]} /><meshStandardMaterial color='#334155' /></mesh>
      </group>}
      graph={<Graph title='Mean surface temperature' xLabel='t (s)' yLabel='T (°C)' series={[{ label: 'T̄_s', color: '#dc2626', points: pts.slice() }]} hlines={[{ y: p.Ta, label: 'ambient' }]} height={150} legend={false} />}
      controls={<div className='space-y-3'>
        <Slider spec={spec('power')} value={p.power} onChange={(v) => set('power', v)} />
        <Slider spec={spec('Ta')} value={p.Ta} onChange={(v) => set('Ta', v)} />
        <Slider spec={spec('eps')} value={p.eps} onChange={(v) => set('eps', v)} />
        <Segmented label='Time warp' value={warp} onChange={setWarp} options={WARP3} />
        <Btn tone='primary' disabled={!hExp} onClick={() => obs.add({ P: p.power, Tmean: meanLocal, hExp: hExp ?? 0, hTh: nc.h, Ra: nc.Ra })}>Record steady readings</Btn>
        <ObsTable columns={[{ key: 'P', label: 'Q (W)', digits: 0 }, { key: 'Tmean', label: 'T̄s (°C)', digits: 2 }, { key: 'hExp', label: 'h exp', digits: 2 }, { key: 'hTh', label: 'h theory', digits: 2 }, { key: 'Ra', label: 'Ra' }]} rows={obs.rows} onClear={obs.clear} file='natural-convection' />
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Elapsed' value={s.t} unit='s' digits={4} />
        <Readout label='State' value={steady ? 'Steady state' : 'Warming up'} />
        <Readout label='Mean surface temperature' value={meanLocal} unit='°C' strong />
        <Readout label='Radiation loss' value={qRad} unit='W' />
        <Readout label='h experimental' value={hExp} unit='W/m²K' strong />
        <Readout label='h Churchill–Chu' value={nc.h} unit='W/m²K' />
        <Readout label='Rayleigh number Ra' value={nc.Ra.toExponential(3)} hint={nc.Ra < 1e9 ? 'laminar' : 'turbulent'} />
        <Readout label='Nusselt number Nu' value={nc.Nu} />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>The air layer warms as it rises, so the upper thermocouples read higher.</li><li>h grows only slowly with ΔT (as ΔT^¼ in laminar flow): convection is weaker than forced flow.</li><li>A polished tube (low ε) loses little by radiation, so almost all the power leaves by convection.</li></ul>}
    />
  )
}
