/** Experiment 2 (Linear Algebra): the subspaces of R³ and the subspace test (zero vector, closure). */
import { useMemo, useState } from 'react'
import { FlaskConical } from 'lucide-react'
import { SimLayout } from '../../engine/Shell'
import { Btn, Note, Readout, Segmented, Slider, Toggle } from '../../engine/ui'
import { useParams } from '../../engine/core'
import { COLORS, GlideArrow, InfiniteLine, M, MathStage, MLabel, MLine, PlaneSurface, Reveal, Spin, useStages, VectorInput } from '../scene'
import { Points3D } from '../plots3d'
import { add, combo, distanceTo, norm, normalize, num, orthonormalBasis, perpendicular, scale, sub, type Vec3 } from '../science/linalg'
import { makeRng } from '../science/stats'

type Kind = 'point' | 'line' | 'plane' | 'space'
const DIM: Record<Kind, number> = { point: 0, line: 1, plane: 2, space: 3 }

export default function Subspaces() {
  const { p, set, spec } = useParams()
  const [kind, setKind] = useState<Kind>('plane')
  const [dir, setDir] = useState<Vec3>([1, 2, 1])
  const [normal, setNormal] = useState<Vec3>([1, -1, 2])
  const [spin, setSpin] = useState(false)
  const { stage, restart } = useStages([0.8, 1.8, 2.8])
  const [run, setRun] = useState(0)
  const test = () => { restart(); setRun((r) => r + 1) }

  // basis of the direction space and the shift that makes it affine
  const basis: Vec3[] = useMemo(() => {
    if (kind === 'point') return []
    if (kind === 'line') return orthonormalBasis([dir])
    if (kind === 'plane') { const a = perpendicular(normal); return orthonormalBasis([a, normalize([normal[1] * a[2] - normal[2] * a[1], normal[2] * a[0] - normal[0] * a[2], normal[0] * a[1] - normal[1] * a[0]])]) }
    return [[1, 0, 0], [0, 1, 0], [0, 0, 1]]
  }, [kind, dir, normal])
  const shiftDir: Vec3 = kind === 'plane' ? normalize(normal) : kind === 'line' ? perpendicular(normalize(dir)) : normalize([1, 1, 1])
  const offset: Vec3 = kind === 'space' ? [0, 0, 0] : scale(shiftDir, p.offset)
  const dist = (x: Vec3) => (kind === 'space' ? 0 : distanceTo(sub(x, offset), basis))

  // u and v are taken from the set; their sum and multiple are then tested
  const u = add(offset, combo([1.6, 0.8, 0.5], basis))
  const v = add(offset, combo([-0.5, 1.4, -0.9], basis))
  const sum = add(u, v), cu = scale(u, p.c)
  const tol = 1e-6
  const containsZero = dist([0, 0, 0]) < tol, sumIn = dist(sum) < tol, scaledIn = dist(cu) < tol
  const isSubspace = containsZero && sumIn && scaledIn

  // sample points: on the set (cyan) and off it (grey)
  const cloud = useMemo(() => {
    const rng = makeRng(11)
    const pts: [number, number, number][] = [], cols: string[] = []
    for (let i = 0; i < 70; i++) {
      const x = add(offset, combo([0, 1, 2].map(() => (rng() * 2 - 1) * 4), basis))
      if (Math.max(...x.map(Math.abs)) <= 4.6) { pts.push(M(x)); cols.push(COLORS.accent) }
    }
    for (let i = 0; i < 70; i++) {
      const x: Vec3 = [0, 1, 2].map(() => (rng() * 2 - 1) * 4) as Vec3
      if (dist(x) > 0.3) { pts.push(M(x)); cols.push('#cbd5e1') }
    }
    return { pts, cols }
  }, [basis, offset[0], offset[1], offset[2], kind]) // eslint-disable-line react-hooks/exhaustive-deps

  const verdictColor = (ok: boolean) => (ok ? COLORS.ok : COLORS.danger)
  return (
    <SimLayout
      animated={false}
      modes={[{ value: 'point', label: '{0}' }, { value: 'line', label: 'Line' }, { value: 'plane', label: 'Plane' }, { value: 'space', label: 'R³' }]}
      mode={kind} onMode={(m) => { setKind(m as Kind); test() }}
      camera={{ position: [8, 6, 9], target: [0, 0.5, 0], maxDistance: 40 }}
      scene={<Spin on={spin}>
        <MathStage />
        <Points3D points={cloud.pts} colors={cloud.cols} r={0.065} />
        {/* the set itself, revealed from its centre whenever it changes kind */}
        <Reveal key={`${kind}-${run}`} at={offset} seconds={1}>
          <group position={M([-offset[0], -offset[1], -offset[2]])}>
            {kind === 'point' && <mesh position={M(offset)}><sphereGeometry args={[0.16, 24, 16]} /><meshStandardMaterial color={COLORS.accent} emissive={COLORS.accent} emissiveIntensity={0.3} /></mesh>}
            {kind === 'line' && <InfiniteLine point={offset} dir={dir} half={5} color={COLORS.accent} width={4} />}
            {kind === 'plane' && <PlaneSurface n={normal} d={p.offset * norm(normal)} size={9} grid />}
            {kind === 'space' && <mesh><boxGeometry args={[9, 9, 9]} /><meshStandardMaterial color={COLORS.accent} transparent opacity={0.07} depthWrite={false} /></mesh>}
          </group>
        </Reveal>
        {/* closure test: u, v, u + v (with its parallelogram) and c·u */}
        {kind !== 'point' && <group key={`test-${run}`}>
          {stage >= 1 && <>
            <GlideArrow vec={u} color={COLORS.primary} growIn={0.6} label='u' />
            <GlideArrow vec={v} color={COLORS.violet} growIn={0.6} label='v' />
          </>}
          {stage >= 2 && <>
            <MLine points={[u, sum, v]} dashed color='#64748b' />
            <GlideArrow vec={sum} color={verdictColor(sumIn)} growIn={0.8} radius={0.05} label={`u + v ${sumIn ? '∈' : '∉'} W`} />
          </>}
          {stage >= 3 && <GlideArrow vec={cu} color={verdictColor(scaledIn)} growIn={0.8} radius={0.035} label={`${num(p.c, 2)}·u ${scaledIn ? '∈' : '∉'} W`} />}
        </group>}
        <MLabel at={[0, 0, -0.45]} color={containsZero ? COLORS.ok : COLORS.danger}>{containsZero ? '0 ∈ W' : '0 ∉ W'}</MLabel>
      </Spin>}
      controls={<div className='space-y-3'>
        <Segmented label='Set W' value={kind} onChange={(k) => { setKind(k); test() }} options={[{ value: 'point', label: '{0}' }, { value: 'line', label: 'Line' }, { value: 'plane', label: 'Plane' }, { value: 'space', label: 'R³' }]} />
        {kind === 'line' && <VectorInput label='d' value={dir} onChange={(d) => norm(d) > 1e-9 && setDir(d)} color={COLORS.accent} />}
        {kind === 'plane' && <VectorInput label='n' value={normal} onChange={(n) => norm(n) > 1e-9 && setNormal(n)} color={COLORS.accent} />}
        {kind !== 'space' && <Slider spec={spec('offset')} value={p.offset} onChange={(v) => set('offset', v)} />}
        <Slider spec={spec('c')} value={p.c} onChange={(v) => set('c', v)} />
        <Btn tone='primary' onClick={test}><FlaskConical className='h-3.5 w-3.5' />Test closure</Btn>
        <Toggle label='Rotate the coordinate system' checked={spin} onChange={setSpin} />
        <Note>{kind === 'line' ? 'W = {t·d}' : kind === 'plane' ? 'W = {x : n·x = d}' : kind === 'point' ? 'W = {0}' : 'W = R³'}. Move the shift slider away from 0 to make W an affine set (a translate) and watch the test fail.</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Verdict' value={isSubspace ? `Subspace of dimension ${DIM[kind]}` : 'Not a subspace'} strong />
        <Readout label='Contains 0' value={containsZero ? 'yes' : `no (distance ${num(dist([0, 0, 0]), 3)})`} />
        <Readout label='u + v in W' value={sumIn ? 'yes' : `no (distance ${num(dist(sum), 3)})`} />
        <Readout label={`${num(p.c)}·u in W`} value={scaledIn ? 'yes' : `no (distance ${num(dist(cu), 3)})`} />
        <Readout label='u' value={`(${u.map((x) => num(x)).join(', ')})`} />
        <Readout label='v' value={`(${v.map((x) => num(x)).join(', ')})`} />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'>
        <li>The only subspaces of R³ are {'{0}'}, lines through 0, planes through 0 and R³ (dimensions 0–3).</li>
        {!containsZero && <li>A set that misses the origin can never be a subspace: c = 0 would give 0·u = 0 ∉ W.</li>}
        {kind === 'plane' && <li>Plane through 0 with normal n = ({normal.map((x) => num(x)).join(', ')}): x ∈ W ⇔ n·x = {num(p.offset * norm(normal))}.</li>}
      </ul>}
    />
  )
}
