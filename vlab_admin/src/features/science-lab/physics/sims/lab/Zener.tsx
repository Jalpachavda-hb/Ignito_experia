/** Zener diode: I–V characteristic (forward and reverse breakdown) and the shunt voltage regulator. */
import { useState } from 'react'
import { SimLayout } from '../../../engine/Shell'
import { Graph } from '../../../engine/Graph'
import { Btn, Note, Readout, Segmented, Select, Slider } from '../../../engine/ui'
import { useParams } from '../../../engine/core'
import { Bench, Label } from '../../../engine/three'
import { Meter3D, ObsTable, useObservations } from '../../instruments'
import { ZENERS, zenerCircuit, type ZenerId } from '../../science/solidstate'
import { linfit } from '../../science/heatlab'

type Mode = 'characteristics' | 'regulator'

export default function Zener({ initialMode }: { initialMode?: string }) {
  const { p, set, spec } = useParams()
  const [mode, setMode] = useState<Mode>(initialMode === 'regulator' ? 'regulator' : 'characteristics')
  const [id, setId] = useState<ZenerId>('z62')
  const [burnt, setBurnt] = useState(false)
  const z = ZENERS[id]
  const reg = mode === 'regulator'
  const Vs = reg ? Math.abs(p.Vs) : p.Vs
  const op = zenerCircuit(Vs, p.Rs, id, reg ? p.RL : Infinity, reg)
  const over = op.Pz > z.Pmax
  if (over && !burnt) queueMicrotask(() => setBurnt(true))
  // A burnt Zener fails short (as most do): the node is clamped near 0 V.
  const V = burnt ? 0.02 : op.V
  const Id = burnt ? Vs / p.Rs : op.Id
  const ch = useObservations<{ Vs: number; V: number; ImA: number }>()
  const rg = useObservations<{ Vs: number; RL: number; Vout: number; IzmA: number; ILmA: number }>()
  const [xAxis, setXAxis] = useState<'Vs' | 'IL'>('Vs')
  // Breakdown voltage where the reverse current reaches 5 mA (interpolated), and rz from the two steepest reverse points.
  const rev = ch.rows.filter((r) => r.V < 0).map((r) => [-r.V, -r.ImA] as [number, number]).sort((a, b) => a[1] - b[1])
  let VzObs: number | null = null
  for (let k = 1; k < rev.length; k++) if (rev[k - 1][1] < 5 && rev[k][1] >= 5) VzObs = rev[k - 1][0] + ((5 - rev[k - 1][1]) * (rev[k][0] - rev[k - 1][0])) / (rev[k][1] - rev[k - 1][1])
  const steep = rev.filter((r) => r[1] > 5)
  const rzFit = steep.length >= 2 ? linfit(steep.map(([v, i]) => [i / 1000, v] as [number, number])) : null
  const fwd = ch.rows.filter((r) => r.V > 0).map((r) => [r.V, r.ImA] as [number, number]).sort((a, b) => a[0] - b[0])
  let Vknee: number | null = null
  for (let k = 1; k < fwd.length; k++) if (fwd[k - 1][1] < 1 && fwd[k][1] >= 1) Vknee = fwd[k - 1][0] + ((1 - fwd[k - 1][1]) * (fwd[k][0] - fwd[k - 1][0])) / (fwd[k][1] - fwd[k - 1][1])
  const lineReg = (() => { const rows = rg.rows.filter((r) => r.RL === p.RL && r.IzmA > 1).sort((a, b) => a.Vs - b.Vs); return rows.length >= 2 ? ((rows[rows.length - 1].Vout - rows[0].Vout) / (rows[rows.length - 1].Vs - rows[0].Vs)) * 100 : null })()
  return (
    <SimLayout
      camera={{ position: [0, 1.1, 2.0], target: [0, 0.35, 0] }}
      scene={<group>
        <Bench width={3} depth={1.4} />
        <mesh position={[-0.3, 0.08, 0]}><boxGeometry args={[1.2, 0.04, 0.7]} /><meshStandardMaterial color='#f5f5f4' /></mesh>
        <mesh position={[-0.55, 0.14, 0]}><boxGeometry args={[0.2, 0.05, 0.05]} /><meshStandardMaterial color='#c2410c' /></mesh>
        <Label position={[-0.55, 0.25, 0]} small always>R_s {p.Rs} Ω</Label>
        <group position={[-0.15, 0.14, 0]} rotation={[0, 0, Math.PI / 2]}>
          <mesh><cylinderGeometry args={[0.025, 0.025, 0.1, 16]} /><meshStandardMaterial color={burnt ? '#1c1917' : '#ea580c'} /></mesh>
          <mesh position={[0, reg ? 0.04 : -0.04, 0]}><cylinderGeometry args={[0.026, 0.026, 0.015, 16]} /><meshStandardMaterial color='#111827' /></mesh>
        </group>
        <Label position={[-0.15, 0.3, 0]} small always>{z.name}{reg ? ' (reverse biased)' : ''}{burnt ? ' — BURNT' : ''}</Label>
        {reg && <><mesh position={[0.15, 0.14, 0]}><boxGeometry args={[0.18, 0.05, 0.05]} /><meshStandardMaterial color='#1d4ed8' /></mesh><Label position={[0.15, 0.25, 0]} small always>R_L {p.RL} Ω</Label></>}
        <mesh position={[0.9, 0.3, 0]}><boxGeometry args={[0.8, 0.45, 0.5]} /><meshStandardMaterial color='#334155' /></mesh>
        <Meter3D position={[0.75, 0.4, 0.26]} label={reg ? 'V_out' : 'V_D'} value={V} unit='V' digits={3} />
        <Meter3D position={[1.05, 0.4, 0.26]} label='I_Z' value={Id * 1000} unit='mA' digits={2} color='#4ade80' />
        {burnt && <mesh position={[-0.15, 0.3, 0]}><sphereGeometry args={[0.06, 12, 10]} /><meshBasicMaterial color='#57534e' transparent opacity={0.5} /></mesh>}
      </group>}
      graph={!reg
        ? <Graph title='Zener I–V characteristic' xLabel='V (V)' yLabel='I (mA)' series={[{ label: 'readings', color: '#dc2626', dots: true, points: ch.rows.slice().sort((a, b) => a.V - b.V).map((r) => [r.V, r.ImA] as [number, number]) }]} markers={[{ x: V, y: Id * 1000 }]} height={160} legend={false} />
        : <Graph title={xAxis === 'Vs' ? 'Line regulation' : 'Load regulation'} xLabel={xAxis === 'Vs' ? 'V_in (V)' : 'I_L (mA)'} yLabel='V_out (V)' series={[{ label: 'readings', color: '#2563eb', dots: true, points: rg.rows.slice().sort((a, b) => (xAxis === 'Vs' ? a.Vs - b.Vs : a.ILmA - b.ILmA)).map((r) => [xAxis === 'Vs' ? r.Vs : r.ILmA, r.Vout] as [number, number]) }]} height={160} legend={false} />}
      controls={<div className='space-y-3'>
        <Segmented label='Experiment' value={mode} onChange={(m) => { setMode(m); setBurnt(false) }} options={[{ value: 'characteristics', label: 'Characteristics' }, { value: 'regulator', label: 'Voltage regulator' }]} />
        <Select label='Zener diode' value={id} onChange={(v) => { setId(v); setBurnt(false); ch.clear(); rg.clear() }} options={(Object.keys(ZENERS) as ZenerId[]).map((k) => ({ value: k, label: ZENERS[k].name }))} />
        <Slider spec={spec('Vs')} value={p.Vs} onChange={(v) => set('Vs', v)} label={reg ? 'Input voltage (magnitude used)' : 'Supply voltage (negative = reverse bias)'} />
        <Slider spec={spec('Rs')} value={p.Rs} onChange={(v) => set('Rs', v)} />
        {reg && <Slider spec={spec('RL')} value={p.RL} onChange={(v) => set('RL', v)} />}
        {!reg
          ? <><Btn tone='primary' disabled={burnt} onClick={() => ch.add({ Vs, V, ImA: Id * 1000 })}>Record (V, I)</Btn>
            <ObsTable columns={[{ key: 'Vs', label: 'V_s (V)', digits: 2 }, { key: 'V', label: 'V_D (V)', digits: 3 }, { key: 'ImA', label: 'I (mA)', digits: 3 }]} rows={ch.rows} onClear={ch.clear} file='zener-characteristics' /></>
          : <><div className='flex gap-2'><Btn tone='primary' disabled={burnt} onClick={() => rg.add({ Vs, RL: p.RL, Vout: V, IzmA: Id * 1000, ILmA: (V / p.RL) * 1000 })}>Record</Btn><Segmented value={xAxis} onChange={setXAxis} options={[{ value: 'Vs', label: 'vs V_in' }, { value: 'IL', label: 'vs I_L' }]} /></div>
            <ObsTable columns={[{ key: 'Vs', label: 'V_in', digits: 2 }, { key: 'RL', label: 'R_L (Ω)', digits: 0 }, { key: 'Vout', label: 'V_out', digits: 3 }, { key: 'IzmA', label: 'I_Z (mA)', digits: 2 }, { key: 'ILmA', label: 'I_L (mA)', digits: 2 }]} rows={rg.rows} onClear={rg.clear} file='zener-regulator' /></>}
        {burnt && <div className='space-y-2'><Note tone='warn'>Power exceeded {z.Pmax} W: the diode has failed short. Increase R_s, then replace it.</Note><Btn onClick={() => setBurnt(false)}>Replace diode</Btn></div>}
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label={reg ? 'Output voltage' : 'Diode voltage'} value={V} unit='V' strong />
        <Readout label='Zener current' value={Id * 1000} unit='mA' />
        <Readout label='Zener power' value={burnt ? null : op.Pz} unit='W' hint={`Rating ${z.Pmax} W`} />
        {!reg ? <>
          <Readout label='Forward knee (1 mA)' value={Vknee} unit='V' />
          <Readout label='Breakdown voltage at 5 mA' value={VzObs} unit='V' strong />
          <Readout label='Dynamic resistance r_z' value={rzFit ? rzFit.m : null} unit='Ω' />
        </> : <>
          <Readout label='Supply current I_s' value={burnt ? Vs / p.Rs * 1000 : op.Is * 1000} unit='mA' />
          <Readout label='Load current I_L' value={(V / p.RL) * 1000} unit='mA' />
          <Readout label='Line regulation ΔV_out/ΔV_in' value={lineReg} unit='%' strong hint='same R_L, diode in breakdown' />
          <Readout label='Regulating?' value={!burnt && op.Id > 1e-3 ? 'Yes: I_Z > 1 mA' : 'No: diode out of breakdown'} />
        </>}
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>Forward: an ordinary diode with a knee near 0.7 V. Reverse: almost no current until V_Z, then a steep rise.</li><li>In the regulator, V_out stays close to V_Z as long as the Zener carries some current: too small an R_L starves it.</li></ul>}
    />
  )
}
