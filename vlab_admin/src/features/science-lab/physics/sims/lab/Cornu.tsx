/**
 * Cornu's method. A beam under four-point bending takes an anticlastic shape. The air film under an optical flat gives
 * hyperbolic fringes. Fringe positions along x and y give R and σ (slope_x / slope_y of x², y² against fringe order).
 */
import { useState } from 'react'
import { SimLayout } from '../../../engine/Shell'
import { Graph } from '../../../engine/Graph'
import { Btn, Note, Readout, Select, Slider } from '../../../engine/ui'
import { useParams } from '../../../engine/core'
import { Bench, Label } from '../../../engine/three'
import { ObsTable, PatternScreen, useObservations } from '../../instruments'
import { CORNU_MATERIALS, cornuGap, cornuRadius, type CornuId } from '../../science/solidstate'
import { linfit } from '../../science/heatlab'

const LAMBDA = 589.3e-9, B = 0.025, D = 0.003, A_ARM = 0.1, T0 = 5e-6, WIN = 2e-3

export default function Cornu() {
  const { p, set, spec } = useParams()
  const [mat, setMat] = useState<CornuId>('glass')
  const M = CORNU_MATERIALS[mat]
  const W = p.load * 9.81
  const R = cornuRadius(M.E, B, D, W, A_ARM)
  const axis = p.axis >= 0.5 ? 'y' : 'x'
  const c = p.cross / 1000
  const cx = axis === 'x' ? c : 0, cy = axis === 'y' ? c : 0
  const obs = useObservations<{ axis: string; m: number; pos: number; pos2: number }>()
  const fitFor = (a: string) => { const r = obs.rows.filter((o) => o.axis === a); return r.length >= 2 ? linfit(r.map((o) => [o.m, o.pos2] as [number, number])) : null }
  const fx = fitFor('x'), fy = fitFor('y')
  const sigma = fx && fy ? Math.abs(fx.m / fy.m) : null
  const Rmeas = fx ? (fx.m * 1e-6) / LAMBDA : null // pos² in mm²
  const Emeas = Rmeas ? (Rmeas * W * A_ARM) / ((B * D ** 3) / 12) : null
  const nextM = obs.rows.filter((o) => o.axis === axis).length + 1
  return (
    <SimLayout
      camera={{ position: [0.3, 1.0, 1.7], target: [0, 0.35, 0] }}
      scene={<group>
        <Bench width={2.6} depth={1.4} />
        {[-0.3, 0.3].map((x) => <mesh key={x} position={[x, 0.15, 0]}><boxGeometry args={[0.03, 0.12, 0.15]} /><meshStandardMaterial color='#334155' /></mesh>)}
        <mesh position={[0, 0.23, 0]}><boxGeometry args={[1.0, 0.03, 0.1]} /><meshPhysicalMaterial color={mat === 'steel' || mat === 'aluminium' ? '#cbd5e1' : '#e0f2fe'} metalness={mat === 'steel' || mat === 'aluminium' ? 0.8 : 0} transparent opacity={0.8} /></mesh>
        {[-0.48, 0.48].map((x) => <group key={x}><mesh position={[x, 0.08, 0]}><boxGeometry args={[0.005, 0.3, 0.005]} /><meshBasicMaterial color='#1f2937' /></mesh><mesh position={[x, -0.08 + 0.04 * (1 - p.load / 3), 0]}><cylinderGeometry args={[0.04, 0.04, 0.04 + p.load * 0.03, 20]} /><meshStandardMaterial color='#b45309' metalness={0.6} /></mesh></group>)}
        <mesh position={[0, 0.255, 0]}><boxGeometry args={[0.1, 0.01, 0.08]} /><meshPhysicalMaterial color='#f0f9ff' transparent opacity={0.5} /></mesh>
        <mesh position={[0, 0.55, 0]}><cylinderGeometry args={[0.035, 0.045, 0.4, 16]} /><meshStandardMaterial color='#1f2937' /></mesh>
        <Label position={[0, 0.8, 0]} small always>microscope ({axis}-traverse {p.cross.toFixed(3)} mm)</Label>
        <PatternScreen position={[0.75, 0.55, 0]} rotation={[0, -0.5, 0]} size={0.45} res={220} round version={`${R}|${M.sigma}|${cx}|${cy}`} color={[255, 196, 64]} intensity={(u, v) => {
          if (Math.abs(u) < 0.006 || Math.abs(v) < 0.006) return 0.05
          const t = cornuGap(cx + u * WIN, cy + v * WIN, R, M.sigma, T0)
          return 0.05 + 0.95 * Math.sin((2 * Math.PI * t) / LAMBDA) ** 2
        }} />
        <Label position={[0.75, 0.85, 0]} small always>eyepiece view</Label>
      </group>}
      graph={<Graph title='Fringe position² against order' xLabel='fringe number m' yLabel='pos² (mm²)' series={[{ label: 'along x', color: '#dc2626', dots: true, points: obs.rows.filter((o) => o.axis === 'x').map((o) => [o.m, o.pos2] as [number, number]) }, { label: 'along y', color: '#2563eb', dots: true, points: obs.rows.filter((o) => o.axis === 'y').map((o) => [o.m, o.pos2] as [number, number]) }]} height={160} />}
      controls={<div className='space-y-3'>
        <Select label='Beam material' value={mat} onChange={(v) => { setMat(v); obs.clear() }} options={(Object.keys(CORNU_MATERIALS) as CornuId[]).map((k) => ({ value: k, label: CORNU_MATERIALS[k].name }))} />
        <Slider spec={spec('load')} value={p.load} onChange={(v) => { set('load', v); obs.clear() }} />
        <Slider spec={spec('axis')} value={p.axis} onChange={(v) => set('axis', v)} label='Traverse direction (0 = along length x, 1 = across width y)' />
        <Slider spec={spec('cross')} value={p.cross} onChange={(v) => set('cross', v)} />
        <Btn tone='primary' onClick={() => obs.add({ axis, m: nextM, pos: p.cross, pos2: p.cross * p.cross })}>Record dark fringe {nextM} ({axis})</Btn>
        <ObsTable columns={[{ key: 'axis', label: 'axis' }, { key: 'm', label: 'm', digits: 0 }, { key: 'pos', label: 'pos (mm)', digits: 3 }, { key: 'pos2', label: 'pos² (mm²)', digits: 4 }]} rows={obs.rows} onClear={obs.clear} file='cornu' />
        <Note>Step outward from the centre and record successive dark fringes on the cross-wire, first along x, then along y.</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Air film under the cross-wire' value={cornuGap(cx, cy, R, M.sigma, T0) * 1e6} unit='µm' digits={4} />
        <Readout label='Slope along x' value={fx ? fx.m : null} unit='mm²' />
        <Readout label='Slope along y' value={fy ? fy.m : null} unit='mm²' />
        <Readout label="Poisson's ratio σ = slope_x/slope_y" value={sigma} digits={3} strong hint={`Handbook ${M.sigma}`} />
        <Readout label='Radius of curvature R = slope_x/λ' value={Rmeas} unit='m' />
        <Readout label="Young's modulus E = R·W·a/I_A" value={Emeas ? Emeas / 1e9 : null} unit='GPa' strong />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>The fringes are hyperbolas: the beam curves one way along its length and the other way across it.</li><li>The asymptote angle satisfies tan²α = σ.</li></ul>}
    />
  )
}
