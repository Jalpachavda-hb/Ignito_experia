/** Experiment 4 (Linear Algebra): linear independence, basis and dimension — the span grows one vector at a time. */
import { useState } from 'react'
import { Play } from 'lucide-react'
import { SimLayout } from '../../engine/Shell'
import { Btn, Note, Readout } from '../../engine/ui'
import { Chips, COLORS, GlideArrow, InfiniteLine, MathStage, MLabel, Parallelepiped, PlaneSurface, Reveal, useStages, VectorInput } from '../scene'
import { cross, dependency, det, fromColumns, norm, num, spanDim, type Vec3 } from '../science/linalg'

type Preset = { id: string; label: string; v: Vec3[]; note: string }
const PRESETS: Preset[] = [
  { id: 'basis', label: 'Three independent (a basis)', v: [[2, 0.3, 0], [0.4, 2, 0.2], [0.3, 0.5, 2]], note: 'Each new vector leaves the span of the earlier ones, so the dimension rises 1 → 2 → 3.' },
  { id: 'pair', label: 'Independent pair', v: [[2, 1, 0], [0, 1.5, 1.5]], note: 'Two non-parallel vectors span a plane: dimension 2.' },
  { id: 'collinear', label: 'Collinear', v: [[1, 1, 1], [2, 2, 2], [-1.5, -1.5, -1.5]], note: 'All three lie on one line: dimension stays 1, and each is a multiple of the first.' },
  { id: 'coplanar', label: 'Coplanar', v: [[2, 0, 0], [0, 2, 1], [2, 2, 1]], note: 'The third is v₁ + v₂: it lies in their plane, so the parallelepiped is flat and det = 0.' },
  { id: 'standard', label: 'Standard basis', v: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], note: 'e₁, e₂, e₃: the unit cube has volume det I = 1.' },
]
const COLS = [COLORS.primary, COLORS.violet, COLORS.amber]

export default function Independence() {
  const [vs, setVs] = useState<Vec3[]>(PRESETS[0].v)
  const [preset, setPreset] = useState('basis')
  const [run, setRun] = useState(0)
  // vector k appears at 0.4 + 1.3k seconds
  const { stage, restart } = useStages(vs.map((_, k) => 0.4 + 1.3 * k))
  const replay = () => { restart(); setRun((r) => r + 1) }
  const shown = vs.slice(0, stage)
  const dimNow = spanDim(shown)
  const dimAll = spanDim(vs)
  const independent = dimAll === vs.length
  const dep = independent ? null : dependency(vs)
  const D = vs.length === 3 ? det(fromColumns(vs[0], vs[1], vs[2])) : null
  const planeN: Vec3 | null = dimNow === 2 ? [cross(shown[0], shown[1]), ...(shown[2] ? [cross(shown[0], shown[2]), cross(shown[1], shown[2])] : [])].sort((a, b) => norm(b) - norm(a))[0] : null
  const lineDir = dimNow === 1 ? shown.find((v) => norm(v) > 1e-9) ?? null : null
  const pick = (id: string) => { const pr = PRESETS.find((x) => x.id === id)!; setPreset(id); setVs(pr.v); restart(); setRun((r) => r + 1) }
  return (
    <SimLayout
      animated={false}
      camera={{ position: [7.5, 6, 8.5], target: [0, 1, 0], maxDistance: 40 }}
      scene={<group key={run}>
        <MathStage />
        {shown.map((v, i) => <GlideArrow key={i} vec={v} color={COLS[i]} radius={0.05} growIn={0.9} label={`v${'₁₂₃'[i]}`} />)}
        {/* span of the vectors shown so far */}
        <Reveal key={`span-${dimNow}`} seconds={0.9}>
          {dimNow === 1 && lineDir && <InfiniteLine dir={lineDir} half={5} color={COLORS.accent} width={4} opacity={0.7} />}
          {dimNow === 2 && planeN && <PlaneSurface n={planeN} size={9} grid opacity={0.2} />}
          {dimNow === 3 && <mesh><boxGeometry args={[9, 9, 9]} /><meshStandardMaterial color={COLORS.accent} transparent opacity={0.05} depthWrite={false} /></mesh>}
        </Reveal>
        {stage >= 3 && vs.length === 3 && <Reveal seconds={1}><Parallelepiped a={vs[0]} b={vs[1]} c={vs[2]} color={independent ? COLORS.violet : COLORS.danger} opacity={0.16} /></Reveal>}
        {stage >= 1 && <MLabel at={[0, 0, 4.2]} color={COLORS.primary} always>dim span = {dimNow}</MLabel>}
      </group>}
      controls={<div className='space-y-3'>
        <Chips value={preset} options={PRESETS.map((x) => ({ value: x.id, label: x.label }))} onChange={pick} />
        {vs.map((v, i) => <VectorInput key={i} label={`v${'₁₂₃'[i]}`} value={v} color={COLS[i]} onChange={(nv) => { setVs(vs.map((x, k) => (k === i ? nv : x))); setPreset('') }} />)}
        <Btn tone='primary' onClick={replay}><Play className='h-3.5 w-3.5' />Replay: add vectors one by one</Btn>
        {preset && <Note>{PRESETS.find((x) => x.id === preset)?.note}</Note>}
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Linearly independent' value={independent ? 'yes' : 'no'} strong />
        <Readout label='rank = dim span' value={`${dimAll} of ${vs.length} vectors`} />
        {D !== null && <Readout label='det [v₁ v₂ v₃] (signed volume)' value={D} digits={4} />}
        {dimAll === 3 && vs.length === 3 && <Readout label='Basis of R³' value='yes: 3 independent vectors' />}
        {dep && <Readout label='Dependence relation' value={`${dep.map((c, i) => `${num(c)}·v${'₁₂₃'[i]}`).join(' + ')} = 0`} />}
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'>
        <li>A vector adds a dimension exactly when it is not in the span of the vectors before it.</li>
        <li>In R³ any 3 independent vectors form a basis, and any 4 vectors are dependent: the dimension is 3.</li>
        {D !== null && <li>|det| is the volume of the parallelepiped; it is 0 exactly when the three vectors are dependent.</li>}
      </ul>}
    />
  )
}
