/** Experiment 3 (Linear Algebra): linear combinations c₁v₁ + c₂v₂ + c₃v₃, tip-to-tail addition and the span. */
import { useState } from 'react'
import { Crosshair } from 'lucide-react'
import { SimLayout } from '../../engine/Shell'
import { Btn, Note, Readout, Slider, Toggle } from '../../engine/ui'
import { useParams } from '../../engine/core'
import { Chips, COLORS, GlideArrow, GlidePoint, InfiniteLine, MathStage, MLine, Parallelepiped, PlaneSurface, Reveal, VectorInput } from '../scene'
import { add, combo, cross, fromColumns, inverse, matVec, norm, num, scale, solveSystem, spanDim, type Vec3 } from '../science/linalg'

const PRESETS: { id: string; label: string; v: [Vec3, Vec3, Vec3]; third: boolean }[] = [
  { id: 'plane', label: 'Two independent', v: [[2, 0.5, 0], [0.5, 2, 1], [1, 1, 2]], third: false },
  { id: 'line', label: 'Two parallel', v: [[1, 1, 0.5], [-2, -2, -1], [0, 0, 2]], third: false },
  { id: 'space', label: 'Three independent', v: [[2, 0, 0], [0.5, 2, 0], [0.5, 0.5, 2]], third: true },
  { id: 'coplanar', label: 'Three coplanar', v: [[2, 0, 0.5], [0, 2, 0.5], [1, 1, 0.5]], third: true },
]

export default function Span() {
  const { p, set, spec, setAll } = useParams()
  const [vs, setVs] = useState<[Vec3, Vec3, Vec3]>(PRESETS[0].v)
  const [useThird, setUseThird] = useState(false)
  const [target, setTarget] = useState<Vec3>([3, 2, 1])
  const [preset, setPreset] = useState('plane')
  const active = useThird ? vs : [vs[0], vs[1]]
  const c = useThird ? [p.c1, p.c2, p.c3] : [p.c1, p.c2]
  const w = combo(c, active)
  const dim = spanDim(active)
  const a1 = scale(vs[0], p.c1), a2 = scale(vs[1], p.c2), a3 = useThird ? scale(vs[2], p.c3) : ([0, 0, 0] as Vec3)
  const n = cross(vs[0], vs[1])
  // the plane (or line) spanned, for drawing
  const spanNormal: Vec3 | null = dim === 2 ? (norm(n) > 1e-9 ? n : cross(vs[0], vs[2])) : null
  const lineDir = dim === 1 ? active.find((v) => norm(v) > 1e-9) ?? null : null

  // coefficients that reach the target: exact when the system is solvable
  const solveTarget = () => {
    if (useThird) {
      const inv = inverse(fromColumns(vs[0], vs[1], vs[2]))
      const sol = inv ? matVec(inv, target) : solveSystem(fromColumns(vs[0], vs[1], vs[2]), target).particular
      if (sol) setAll((o) => ({ ...o, c1: sol[0], c2: sol[1], c3: sol[2] }))
    } else {
      const sol = solveSystem(fromColumns(vs[0], vs[1], [0, 0, 0]), target)
      if (sol.particular) setAll((o) => ({ ...o, c1: sol.particular![0], c2: sol.particular![1] }))
    }
  }
  const reachable = (() => {
    const sol = solveSystem(fromColumns(vs[0], vs[1], useThird ? vs[2] : [0, 0, 0]), target)
    return sol.kind !== 'none'
  })()
  return (
    <SimLayout
      animated={false}
      camera={{ position: [8, 6.5, 9], target: [0, 1, 0], maxDistance: 40 }}
      scene={<group>
        <MathStage />
        {/* the span */}
        <Reveal key={`${preset}-${useThird}-${dim}`} seconds={1}>
          {dim === 1 && lineDir && <InfiniteLine dir={lineDir} half={5} color={COLORS.accent} width={4} opacity={0.8} />}
          {dim === 2 && spanNormal && <PlaneSurface n={spanNormal} size={9} grid opacity={0.22} />}
          {dim === 3 && <mesh><boxGeometry args={[9, 9, 9]} /><meshStandardMaterial color={COLORS.accent} transparent opacity={0.06} depthWrite={false} /></mesh>}
        </Reveal>
        {/* the vectors themselves (faint) */}
        <GlideArrow vec={vs[0]} color={COLORS.primary} radius={0.03} opacity={0.45} label='v₁' />
        <GlideArrow vec={vs[1]} color={COLORS.violet} radius={0.03} opacity={0.45} label='v₂' />
        {useThird && <GlideArrow vec={vs[2]} color={COLORS.amber} radius={0.03} opacity={0.45} label='v₃' />}
        {/* scaled vectors placed tip to tail */}
        <GlideArrow vec={a1} color={COLORS.primary} radius={0.05} label={`${num(p.c1)}v₁`} />
        <GlideArrow from={a1} vec={a2} color={COLORS.violet} radius={0.05} label={`${num(p.c2)}v₂`} />
        {useThird && <GlideArrow from={add(a1, a2)} vec={a3} color={COLORS.amber} radius={0.05} label={`${num(p.c3)}v₃`} />}
        {/* parallelogram of the first two terms */}
        <MLine points={[[0, 0, 0], a2, add(a1, a2), a1]} dashed color='#94a3b8' />
        {useThird && dim === 3 && <Parallelepiped a={a1} b={a2} c={a3} opacity={0.08} />}
        <GlideArrow vec={w} color={COLORS.ok} radius={0.06} label={`w = (${w.map((x) => num(x, 1)).join(', ')})`} />
        <GlidePoint at={target} color={reachable ? '#f43f5e' : '#94a3b8'} r={0.1} label={reachable ? 'target' : 'target (outside the span)'} />
      </group>}
      controls={<div className='space-y-3'>
        <Chips value={preset} options={PRESETS.map((x) => ({ value: x.id, label: x.label }))} onChange={(id) => { const pr = PRESETS.find((x) => x.id === id)!; setPreset(id); setVs(pr.v); setUseThird(pr.third) }} />
        <VectorInput label='v₁' value={vs[0]} onChange={(v) => { setVs([v, vs[1], vs[2]]); setPreset('') }} color={COLORS.primary} />
        <VectorInput label='v₂' value={vs[1]} onChange={(v) => { setVs([vs[0], v, vs[2]]); setPreset('') }} color={COLORS.violet} />
        <Toggle label='Use a third vector v₃' checked={useThird} onChange={setUseThird} />
        {useThird && <VectorInput label='v₃' value={vs[2]} onChange={(v) => { setVs([vs[0], vs[1], v]); setPreset('') }} color={COLORS.amber} />}
        <Slider spec={spec('c1')} value={p.c1} onChange={(v) => set('c1', v)} />
        <Slider spec={spec('c2')} value={p.c2} onChange={(v) => set('c2', v)} />
        {useThird && <Slider spec={spec('c3')} value={p.c3} onChange={(v) => set('c3', v)} />}
        <VectorInput label='target' value={target} onChange={setTarget} color='#f43f5e' />
        <Btn onClick={solveTarget} disabled={!reachable}><Crosshair className='h-3.5 w-3.5' />Solve for the target</Btn>
        {!reachable && <Note tone='warn'>The target is not in the span, so no coefficients reach it.</Note>}
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='w = Σ cᵢvᵢ' value={`(${w.map((x) => num(x, 3)).join(', ')})`} strong />
        <Readout label='|w|' value={norm(w)} />
        <Readout label='dim span' value={`${dim} (${['the point 0', 'a line', 'a plane', 'all of R³'][dim]})`} />
        <Readout label='Target reachable' value={reachable ? 'yes' : 'no'} />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'>
        <li>Every combination stays inside the span: move any coefficient and w never leaves the {['point', 'line', 'plane', 'space'][dim]}.</li>
        {dim < active.length && <li>The vectors are dependent, so they span fewer dimensions than their number ({active.length}).</li>}
      </ul>}
    />
  )
}
