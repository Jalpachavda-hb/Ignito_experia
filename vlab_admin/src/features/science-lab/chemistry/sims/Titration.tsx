/** Acid–base titration: burette, stopcock, falling drops, flask colour from the indicator, live pH curve. */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { Droplet, FlaskConical } from 'lucide-react'
import { SimLayout } from '../../engine/Shell'
import { useOnReset, useParams, useSim, useTicker, formula } from '../../engine/core'
import { Btn, Note, Readout, Select, Slider, Toggle, Range } from '../../engine/ui'
import { Graph } from '../../engine/Graph'
import { Bench, Label, glassProps } from '../../engine/three'
import { INDICATORS, PAIRS, SPECIES, basicFraction, equivalenceVolume, indicatorColor, titrationCurve, titrationPH } from '../science/acidbase'

const DROP_ML = 0.05
const BURETTE_ML = 50
const BURETTE_TOP = 3.4, BURETTE_BOTTOM = 1.4 // scene y of the 0 mL and 50 mL marks
const FLASK_Y = 0.02

/** Conical flask profile (radius vs height, scene units); 1 scene unit³ ≈ 400 mL. */
const PROFILE: [number, number][] = [[0, 0], [0.5, 0], [0.55, 0.04], [0.52, 0.12], [0.16, 0.72], [0.14, 0.78], [0.14, 0.98], [0.16, 1.0]]
const radiusAt = (y: number) => { for (let i = 1; i < PROFILE.length; i++) { const [r0, y0] = PROFILE[i - 1], [r1, y1] = PROFILE[i]; if (y <= y1) return r0 + ((r1 - r0) * (y - y0)) / (y1 - y0 || 1) } return 0.14 }
const ML_PER_UNIT3 = 400
function heightForVolume(ml: number) {
  let v = 0, y = 0
  const dy = 0.002
  while (y < 0.97) { v += Math.PI * radiusAt(y) ** 2 * dy * ML_PER_UNIT3; if (v >= ml) break; y += dy }
  return y
}

type Drop = { y: number; v: number; vol: number }

function Apparatus({ st, colour, onLand, tap }: { st: React.MutableRefObject<{ dispensed: number; landed: number; acc: number; drops: Drop[]; liquidVol: number }>; colour: { color: string; alpha: number }; onLand: () => void; tap: number }) {
  const { clock } = useSim()
  const dropMeshes = useRef<THREE.InstancedMesh>(null)
  const buretteLiquid = useRef<THREE.Mesh>(null)
  const flaskLiquid = useRef<THREE.Mesh>(null)
  const flaskMat = useRef<THREE.MeshStandardMaterial>(null)
  const tapHandle = useRef<THREE.Mesh>(null)
  const m4 = useMemo(() => new THREE.Matrix4(), [])
  const flaskGeom = useMemo(() => new THREE.LatheGeometry(PROFILE.map(([r, y]) => new THREE.Vector2(r, y)), 48), [])
  useEffect(() => () => flaskGeom.dispose(), [flaskGeom])
  const liquidGeomRef = useRef<THREE.LatheGeometry | null>(null)
  const lastH = useRef(-1)

  useFrame(() => {
    const s = st.current, dt = clock.dt
    // Stopcock: flow rate up to 0.8 mL/s fully open, released as discrete 0.05 mL drops.
    if (dt > 0 && tap > 0 && s.dispensed < BURETTE_ML - DROP_ML) {
      s.acc += tap * 0.8 * dt
      while (s.acc >= DROP_ML && s.dispensed < BURETTE_ML - DROP_ML) { s.acc -= DROP_ML; s.dispensed += DROP_ML; s.drops.push({ y: BURETTE_BOTTOM - 0.35, v: 0, vol: DROP_ML }) }
    }
    if (dt > 0) {
      let landed = false
      for (const d of s.drops) { d.v += 9.81 * 0.35 * dt; d.y -= d.v * dt; if (d.y <= FLASK_Y + heightForVolume(s.liquidVol) + 0.02) { d.y = -10; s.landed += d.vol; landed = true } }
      s.drops = s.drops.filter((d) => d.y > -5)
      if (landed) onLand()
    }
    if (dropMeshes.current) {
      for (let i = 0; i < 24; i++) { const d = s.drops[i]; m4.makeTranslation(0, d ? d.y : -50, 0); dropMeshes.current.setMatrixAt(i, m4) }
      dropMeshes.current.instanceMatrix.needsUpdate = true
    }
    if (buretteLiquid.current) {
      const top = BURETTE_TOP - ((BURETTE_TOP - BURETTE_BOTTOM) * s.dispensed) / BURETTE_ML
      const h = Math.max(0.001, top - (BURETTE_BOTTOM - 0.25))
      buretteLiquid.current.scale.y = h
      buretteLiquid.current.position.y = BURETTE_BOTTOM - 0.25 + h / 2
    }
    const h = heightForVolume(s.liquidVol)
    if (flaskLiquid.current && Math.abs(h - lastH.current) > 0.002) {
      lastH.current = h
      const pts = PROFILE.filter(([, y]) => y < h).map(([r, y]) => new THREE.Vector2(r * 0.97, y + 0.005))
      pts.push(new THREE.Vector2(radiusAt(h) * 0.97, h), new THREE.Vector2(0, h))
      liquidGeomRef.current?.dispose()
      liquidGeomRef.current = new THREE.LatheGeometry(pts, 48)
      flaskLiquid.current.geometry = liquidGeomRef.current
    }
    if (flaskMat.current) { flaskMat.current.color.set(colour.color); flaskMat.current.opacity = colour.alpha }
    if (tapHandle.current) tapHandle.current.rotation.y = (tap * Math.PI) / 2
  })
  useEffect(() => () => liquidGeomRef.current?.dispose(), [])

  return (
    <group>
      <Bench width={4} depth={2.2} />
      {/* Retort stand */}
      <mesh position={[-0.9, 0.03, -0.3]} receiveShadow castShadow><boxGeometry args={[1.0, 0.06, 0.7]} /><meshStandardMaterial color='#334155' metalness={0.4} roughness={0.5} /></mesh>
      <mesh position={[-1.25, 1.9, -0.3]} castShadow><cylinderGeometry args={[0.025, 0.025, 3.8, 12]} /><meshStandardMaterial color='#94a3b8' metalness={0.8} roughness={0.25} /></mesh>
      <mesh position={[-0.62, 2.7, -0.15]} rotation={[0, 0.25, Math.PI / 2]} castShadow><cylinderGeometry args={[0.02, 0.02, 1.25, 10]} /><meshStandardMaterial color='#94a3b8' metalness={0.8} roughness={0.25} /></mesh>
      <mesh position={[0, 2.7, 0]}><torusGeometry args={[0.07, 0.015, 8, 24]} /><meshStandardMaterial color='#475569' /></mesh>
      {/* Burette */}
      <group>
        <mesh position={[0, (BURETTE_TOP + 0.15 + BURETTE_BOTTOM - 0.25) / 2, 0]}><cylinderGeometry args={[0.06, 0.06, BURETTE_TOP + 0.4 - BURETTE_BOTTOM, 24, 1, true]} /><meshPhysicalMaterial {...glassProps} opacity={0.35} /></mesh>
        <mesh ref={buretteLiquid} position={[0, 2, 0]}><cylinderGeometry args={[0.052, 0.052, 1, 20]} /><meshStandardMaterial color='#dbeafe' transparent opacity={0.6} /></mesh>
        {Array.from({ length: 11 }, (_, i) => { const y = BURETTE_TOP - ((BURETTE_TOP - BURETTE_BOTTOM) * i) / 10; return <group key={i}><mesh position={[0, y, 0.061]}><boxGeometry args={[0.05, 0.004, 0.002]} /><meshBasicMaterial color='#0f172a' /></mesh><Label position={[0.16, y, 0]} small measure>{i * 5}</Label></group> })}
        <mesh position={[0, BURETTE_BOTTOM - 0.3, 0]}><cylinderGeometry args={[0.02, 0.012, 0.15, 12]} /><meshPhysicalMaterial {...glassProps} opacity={0.5} /></mesh>
        <mesh ref={tapHandle} position={[0, BURETTE_BOTTOM - 0.2, 0]}><boxGeometry args={[0.24, 0.03, 0.03]} /><meshStandardMaterial color='#0f766e' /></mesh>
        <Label position={[-0.35, BURETTE_BOTTOM - 0.2, 0]} small>stopcock</Label>
      </group>
      <instancedMesh ref={dropMeshes} args={[undefined, undefined, 24]}><sphereGeometry args={[0.022, 10, 8]} /><meshStandardMaterial color='#bfdbfe' transparent opacity={0.85} /></instancedMesh>
      {/* Conical flask */}
      <group position={[0, FLASK_Y, 0]}>
        <mesh geometry={flaskGeom}><meshPhysicalMaterial {...glassProps} /></mesh>
        <mesh ref={flaskLiquid}><meshStandardMaterial ref={flaskMat} transparent depthWrite={false} roughness={0.2} side={THREE.DoubleSide} /></mesh>
      </group>
      <mesh position={[0, 0.005, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[1.3, 1.3]} /><meshStandardMaterial color='#ffffff' /></mesh>
      <Label position={[0.85, 0.15, 0.5]} small>white tile</Label>
    </group>
  )
}

export default function Titration() {
  const { p, set, spec, restore } = useParams()
  const [pairId, setPairId] = useState<(typeof PAIRS)[number]['id']>('CH3COOH-NaOH')
  const [indId, setIndId] = useState('phenolphthalein')
  const [tap, setTap] = useState(0)
  const [theory, setTheory] = useState(false)
  const pair = PAIRS.find((x) => x.id === pairId)!
  const ind = INDICATORS.find((i) => i.id === indId)!
  const fresh = () => ({ dispensed: 0, landed: 0, acc: 0, drops: [] as Drop[], liquidVol: p.analyteVol })
  const st = useRef(fresh())
  const [data, setData] = useState<[number, number][]>([])
  const { clock } = useSim()
  useTicker(8)
  const restart = () => { st.current = fresh(); setData([[0, titrationPH(pair.analyte, p.analyteConc, p.analyteVol, pair.titrant, p.titrantConc, 0)]]); setTap(0) }
  useEffect(restart, [pairId, p.analyteConc, p.analyteVol, p.titrantConc]) // eslint-disable-line react-hooks/exhaustive-deps
  useOnReset(() => { restart() })

  const onLand = () => {
    const s = st.current
    s.liquidVol = p.analyteVol + s.landed
    const pH = titrationPH(pair.analyte, p.analyteConc, p.analyteVol, pair.titrant, p.titrantConc, s.landed)
    setData((d) => [...d, [s.landed, pH]])
  }
  const addDrop = () => {
    const s = st.current
    if (s.dispensed >= BURETTE_ML - DROP_ML) return
    s.dispensed += DROP_ML; s.drops.push({ y: BURETTE_BOTTOM - 0.35, v: 0, vol: DROP_ML })
    if (!clock.playing) clock.play()
  }
  const vAdded = st.current.landed
  const pH = titrationPH(pair.analyte, p.analyteConc, p.analyteVol, pair.titrant, p.titrantConc, vAdded)
  const veq = equivalenceVolume(p.analyteConc, p.analyteVol, p.titrantConc)
  const colour = indicatorColor(ind, pH)
  const curve = useMemo(() => (theory ? titrationCurve(pair.analyte, p.analyteConc, p.analyteVol, pair.titrant, p.titrantConc, Math.min(50, veq * 2)) : []), [theory, pair, p.analyteConc, p.analyteVol, p.titrantConc, veq])
  const pHeq = titrationPH(pair.analyte, p.analyteConc, p.analyteVol, pair.titrant, p.titrantConc, veq)
  const fracNow = basicFraction(ind, pH)
  const startFrac = basicFraction(ind, data[0]?.[1] ?? pH)
  const endpoint = ind.id !== 'none' && Math.abs(fracNow - startFrac) > 0.5
  const analyte = SPECIES[pair.analyte], titrant = SPECIES[pair.titrant]

  return (
    <SimLayout
      camera={{ position: [1.8, 2.4, 4.2], target: [0, 1.4, 0] }}
      scene={<Apparatus st={st} colour={colour} onLand={onLand} tap={tap} />}
      overlay={<div className='rounded-lg border border-slate-200 bg-white/95 px-3 py-2 shadow-sm'><div className='text-[10px] font-semibold tracking-wide text-slate-500 uppercase'>pH meter</div><div className='font-mono text-2xl font-semibold text-slate-900'>{pH.toFixed(2)}</div></div>}
      graph={<Graph title='Titration curve' xLabel={`Volume of ${formula(titrant.formula)} added (mL)`} yLabel='pH' yDomain={[0, 14]} xDomain={[0, Math.max(5, Math.min(50, veq * 2))]}
        series={[{ label: 'Measured', color: '#0f766e', points: data }, ...(theory ? [{ label: 'Calculated curve', color: '#94a3b8', points: curve, dashed: true }] : [])]}
        vlines={[{ x: veq, label: `Veq = ${veq.toFixed(2)} mL` }]} hlines={ind.id !== 'none' ? [{ y: ind.range[0], color: '#f9a8d4' }, { y: ind.range[1], color: '#f9a8d4', label: `${ind.name} range` }] : []} height={190} />}
      controls={<div className='space-y-3'>
        <Select label='Titration' value={pairId} onChange={(v) => setPairId(v)} options={PAIRS.map((x) => ({ value: x.id, label: x.label }))} />
        <Select label='Indicator' value={indId} onChange={setIndId} options={INDICATORS.map((i) => ({ value: i.id, label: i.id === 'none' ? i.name : `${i.name} (pH ${i.range[0]}–${i.range[1]})` }))} />
        <Slider spec={spec('analyteConc')} value={p.analyteConc} onChange={(v) => set('analyteConc', v)} label={`${formula(analyte.formula)} concentration`} />
        <Slider spec={spec('analyteVol')} value={p.analyteVol} onChange={(v) => set('analyteVol', v)} />
        <Slider spec={spec('titrantConc')} value={p.titrantConc} onChange={(v) => set('titrantConc', v)} label={`${formula(titrant.formula)} concentration (burette)`} />
        <Range label='Stopcock opening' value={tap} min={0} max={1} step={0.05} onChange={(v) => { setTap(v); if (v > 0 && !clock.playing) clock.play() }} />
        <div className='flex flex-wrap gap-1'>
          <Btn onClick={addDrop}><Droplet className='h-3 w-3' />Add one drop</Btn>
          <Btn onClick={() => setTap(0)} tone='danger'>Close tap</Btn>
          <Btn onClick={() => { restore(); restart() }}><FlaskConical className='h-3 w-3' />Refill &amp; repeat</Btn>
        </div>
        <Toggle label='Show calculated curve' checked={theory} onChange={setTheory} />
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Burette reading' value={st.current.dispensed} unit='mL' digits={4} />
        <Readout label='Volume added to flask' value={vAdded} unit='mL' digits={4} strong />
        <Readout label='pH' value={pH} digits={3} strong />
        <Readout label='Equivalence volume (calculated)' value={veq} unit='mL' digits={4} />
        <Readout label='pH at equivalence' value={pHeq} digits={3} />
        {!analyte.strong && <Readout label='pKa (half-equivalence pH)' value={analyte.pKa! > 7 ? `${analyte.pKa} (NH₄⁺)` : analyte.pKa!} />}
        <Readout label='Indicator in base form' value={fracNow * 100} unit='%' />
        <Readout label='Total volume in flask' value={p.analyteVol + vAdded} unit='mL' />
      </div>}
      observations={<div className='space-y-2'>
        {endpoint ? <Note tone='ok'>End point: the indicator has changed colour at {vAdded.toFixed(2)} mL. Equivalence is at {veq.toFixed(2)} mL ({((vAdded - veq) >= 0 ? '+' : '')}{(vAdded - veq).toFixed(2)} mL).</Note> : <Note>Add titrant until the indicator colour change is permanent on swirling.</Note>}
        {ind.id !== 'none' && (pHeq < ind.range[0] - 0.5 || pHeq > ind.range[1] + 0.5) && <Note tone='warn'>{ind.name} changes colour between pH {ind.range[0]} and {ind.range[1]}, but this equivalence point is at pH {pHeq.toFixed(2)} — the end point will not match equivalence.</Note>}
        {st.current.dispensed >= BURETTE_ML - DROP_ML && <Note tone='warn'>The burette is empty. Refill to continue.</Note>}
      </div>}
    />
  )
}
