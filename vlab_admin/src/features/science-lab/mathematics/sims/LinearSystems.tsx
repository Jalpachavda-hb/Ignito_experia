/**
 * Experiments 7 and 8 (Linear Algebra).
 *  • system: three equations aᵢx + bᵢy + cᵢz = dᵢ as planes, their pairwise lines and the common solution set.
 *  • map: T(x) = Ax from a domain copy of R³ to a codomain copy — image, pre-image of b, solution set x_p + ker A.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { SimLayout } from '../../engine/Shell'
import { Note, Readout, Slider } from '../../engine/ui'
import { useOnReset, useParams, useSim, useSimFrame } from '../../engine/core'
import { Axes, Chips, COLORS, FloorGrid, GlideArrow, GlidePoint, InfiniteLine, M, MatrixInput, MatrixView, MLabel, NumberCell, PlaneSurface } from '../scene'
import { add, columnSpace, cross, matVec, norm, nullSpace, num, orthonormalBasis, planeIntersection, planePair, rank, rref, scale, solveSystem, type Mat3, type Vec3 } from '../science/linalg'

type Row = [number, number, number, number]
const SYSTEMS: { id: string; label: string; rows: [Row, Row, Row]; note: string }[] = [
  { id: 'unique', label: 'Unique point', rows: [[1, 1, 1, 3], [1, -1, 0.5, 0.5], [0.5, 1, -1, 0.5]], note: 'Three planes in general position meet in exactly one point.' },
  { id: 'line', label: 'Common line', rows: [[1, 0, 1, 1], [0, 1, 1, 1], [1, 1, 2, 2]], note: 'The third equation is the sum of the first two: the planes share a line (one free parameter).' },
  { id: 'coincident', label: 'Coincident planes', rows: [[1, 1, 1, 2], [2, 2, 2, 4], [-1, -1, -1, -2]], note: 'All three equations describe the same plane: two free parameters.' },
  { id: 'parallel', label: 'Parallel planes', rows: [[0, 0, 1, 1], [0, 0, 1, -1.5], [1, 0, 0, 0.5]], note: 'Two planes are parallel (same normal, different d): no point lies on both.' },
  { id: 'prism', label: 'Triangular prism', rows: [[1, 0, 0, 1], [0, 1, 0, 1], [1, 1, 0, -1]], note: 'Each pair meets in a line, but the three lines are parallel and never meet: no solution.' },
]
const PLANE_COLORS = [COLORS.primary, COLORS.violet, COLORS.amber]
const MAPS: { id: string; label: string; A: Mat3 }[] = [
  { id: 'r2', label: 'Rank 2', A: [[1, 0, 1], [0, 1, 1], [1, 1, 2]] },
  { id: 'r3', label: 'Rank 3', A: [[1, 0.5, 0], [0, 1, 0.3], [0.4, 0, 1]] },
  { id: 'r1', label: 'Rank 1', A: [[1, 1, 0.5], [0.5, 0.5, 0.25], [1, 1, 0.5]] },
]

export default function LinearSystems({ initialMode }: { initialMode?: string }) {
  const [mode, setMode] = useState<'system' | 'map'>(initialMode === 'map' ? 'map' : 'system')
  return mode === 'system' ? <SystemView onMode={setMode} /> : <MapView onMode={setMode} />
}
const MODES = [{ value: 'system', label: 'Linear system' }, { value: 'map', label: 'Linear map' }]

/* ───────── three planes ───────── */
function SystemView({ onMode }: { onMode: (m: 'system' | 'map') => void }) {
  const [rows, setRows] = useState<[Row, Row, Row]>(SYSTEMS[0].rows)
  const [preset, setPreset] = useState('unique')
  const A = rows.map((r) => [r[0], r[1], r[2]]) as Mat3
  const b = rows.map((r) => r[3]) as Vec3
  const sol = solveSystem(A, b)
  const R = rref(rows.map((r) => [...r])).R
  const normals = rows.map((r) => [r[0], r[1], r[2]] as Vec3)
  const pairs = [[0, 1], [0, 2], [1, 2]].map(([i, j]) => {
    if (norm(normals[i]) < 1e-9 || norm(normals[j]) < 1e-9) return null
    const rel = planePair(normals[i], rows[i][3], normals[j], rows[j][3])
    return { i, j, rel, line: rel === 'intersect' ? planeIntersection(normals[i], rows[i][3], normals[j], rows[j][3]) : null }
  })
  const edit = (i: number, k: number, v: number) => { setPreset(''); setRows(rows.map((r, a) => (a === i ? r.map((x, c) => (c === k ? v : x)) : r)) as [Row, Row, Row]) }
  const label = sol.kind === 'unique' ? 'Unique solution' : sol.kind === 'none' ? 'No solution (inconsistent)' : sol.kind === 'line' ? 'Infinitely many: a line' : sol.kind === 'plane' ? 'Infinitely many: a plane' : 'Every point (0 = 0)'
  return (
    <SimLayout
      animated={false}
      modes={MODES} mode='system' onMode={(m) => onMode(m as 'system' | 'map')}
      camera={{ position: [8, 6.5, 9], target: [0, 0.6, 0], maxDistance: 40 }}
      scene={<group>
        <FloorGrid /><Axes size={4.5} />
        {rows.map((r, i) => norm(normals[i]) > 1e-9 && <PlaneSurface key={i} n={normals[i]} d={r[3]} size={8} color={PLANE_COLORS[i]} opacity={0.2} />)}
        {pairs.map((p, k) => p?.line && <InfiniteLine key={k} point={p.line.point} dir={p.line.dir} half={4.5} color='#475569' width={1.5} dashed />)}
        {sol.kind === 'unique' && sol.particular && <><GlidePoint key={preset} at={sol.particular} color={COLORS.ok} r={0.15} popIn={0.8} label={`(${sol.particular.map((x) => num(x)).join(', ')})`} /><Pulse at={sol.particular} /></>}
        {sol.kind === 'line' && sol.particular && <InfiniteLine point={sol.particular} dir={sol.directions[0]} half={4.5} color={COLORS.ok} width={6} />}
        {sol.kind === 'none' && <MLabel at={[0, 0, 4.3]} color={COLORS.danger} always>No common point</MLabel>}
      </group>}
      controls={<div className='space-y-3'>
        <Chips value={preset} options={SYSTEMS.map((x) => ({ value: x.id, label: x.label }))} onChange={(id) => { setPreset(id); setRows(SYSTEMS.find((x) => x.id === id)!.rows) }} />
        <div className='space-y-1.5'>
          {rows.map((r, i) => (
            <div key={i} className='grid grid-cols-[auto_repeat(4,minmax(0,1fr))] items-center gap-1 text-[11px]'>
              <span className='h-3 w-3 rounded-sm' style={{ background: PLANE_COLORS[i] }} />
              {r.map((x, k) => <NumberCell key={k} value={x} label={`equation ${i + 1} ${'xyzd'[k]}`} onChange={(v) => edit(i, k, v)} />)}
            </div>
          ))}
          <div className='grid grid-cols-[auto_repeat(4,minmax(0,1fr))] gap-1 text-center text-[10px] text-slate-500'><span className='w-3' /><span>x</span><span>y</span><span>z</span><span>= d</span></div>
        </div>
        {preset && <Note>{SYSTEMS.find((x) => x.id === preset)?.note}</Note>}
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Classification' value={label} strong />
        <Readout label='rank A, rank [A|b]' value={`${sol.rankA}, ${sol.rankAug}`} />
        <Readout label='Free parameters' value={sol.kind === 'none' ? '—' : 3 - sol.rankA} />
        {sol.particular && sol.kind !== 'unique' && <Readout label='Particular solution' value={`(${sol.particular.map((x) => num(x)).join(', ')})`} />}
        {sol.kind === 'line' && <Readout label='Direction' value={`(${sol.directions[0].map((x) => num(x)).join(', ')})`} />}
        {pairs.map((p, k) => p && <Readout key={k} label={`Planes ${p.i + 1} & ${p.j + 1}`} value={p.rel === 'intersect' ? 'meet in a line' : p.rel} />)}
        <div className='pt-1'><MatrixView A={R} label='rref[A|b]' /></div>
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'>
        <li>Solutions exist exactly when rank A = rank [A|b] (Rouché–Capelli). A row (0 0 0 | c) with c ≠ 0 in the echelon form means "0 = c": inconsistent.</li>
        <li>The number of free parameters is 3 − rank A: 0 → a point, 1 → a line, 2 → a plane.</li>
      </ul>}
    />
  )
}

/** A soft expanding ring marking the solution point. */
function Pulse({ at }: { at: Vec3 }) {
  const ref = useRef<THREE.Mesh>(null)
  useFrame(({ clock }) => {
    if (!ref.current) return
    const k = (clock.elapsedTime % 1.6) / 1.6
    ref.current.scale.setScalar(0.2 + k * 1.2)
    ;(ref.current.material as THREE.MeshBasicMaterial).opacity = 0.5 * (1 - k)
  })
  return <mesh ref={ref} position={M(at)}><sphereGeometry args={[0.4, 24, 16]} /><meshBasicMaterial color={COLORS.ok} transparent depthWrite={false} /></mesh>
}

/* ───────── domain → codomain ───────── */
const DOM: [number, number, number] = [-4.2, 0, 0], COD: [number, number, number] = [4.2, 0, 0]
function MapView({ onMode }: { onMode: (m: 'system' | 'map') => void }) {
  const { p, set, spec } = useParams()
  const { clock } = useSim()
  const [A, setA] = useState<Mat3>(MAPS[0].A)
  const [preset, setPreset] = useState('r2')
  const b: Vec3 = [p.b1, p.b2, p.b3]
  const sol = solveSystem(A, b)
  const { r, image, kernel } = useMemo(() => ({ r: rank(A), image: orthonormalBasis(columnSpace(A)), kernel: orthonormalBasis(nullSpace(A) as Vec3[]) }), [A])
  const imageNormal = r === 2 ? cross(image[0], image[1]) : null
  const kernelNormal = kernel.length === 2 ? cross(kernel[0], kernel[1]) : null
  // snap b into the image (closest point) so the student can see the solvable case
  const project = () => { const pb = image.reduce<Vec3>((s, q) => add(s, scale(q, q[0] * b[0] + q[1] * b[1] + q[2] * b[2])), [0, 0, 0]); set('b1', +pb[0].toFixed(3)); set('b2', +pb[1].toFixed(3)); set('b3', +pb[2].toFixed(3)) }
  const travellers = useMemo(() => {
    if (!sol.particular) return [] as Vec3[]
    if (!kernel.length) return [sol.particular]
    return [-2, -1, -0.5, 0, 0.5, 1, 2].map((s) => add(sol.particular!, scale(kernel[0], s * 1.2)))
  }, [sol.particular?.[0], sol.particular?.[1], sol.particular?.[2], kernel]) // eslint-disable-line react-hooks/exhaustive-deps
  const t = useRef(0)
  useOnReset(() => { t.current = 0 })
  useSimFrame((dt) => { t.current = Math.min(1, t.current + dt * 0.5); if (t.current >= 1) clock.pause() })
  const playing = clock.playing
  useEffect(() => { if (playing && t.current >= 1) t.current = 0 }, [playing])
  return (
    <SimLayout
      modes={MODES} mode='map' onMode={(m) => onMode(m as 'system' | 'map')}
      camera={{ position: [0, 7, 13], target: [0, 0.8, 0], maxDistance: 50 }}
      scene={<group>
        <FloorGrid />
        <group position={DOM}>
          <Axes size={3} ticks={false} />
          <MLabel at={[0, 0, 3.6]} color={COLORS.ink} always>Domain R³ (x)</MLabel>
          {kernel.length === 1 && <InfiniteLine dir={kernel[0]} half={3} color={COLORS.danger} width={2} dashed />}
          {kernelNormal && <PlaneSurface n={kernelNormal} size={5.5} color={COLORS.danger} opacity={0.1} />}
          {sol.particular && kernel.length === 1 && <InfiniteLine point={sol.particular} dir={kernel[0]} half={3} color={COLORS.ok} width={5} />}
          {sol.particular && kernelNormal && <PlaneSurface n={kernelNormal} d={kernelNormal[0] * sol.particular[0] + kernelNormal[1] * sol.particular[1] + kernelNormal[2] * sol.particular[2]} size={5.5} color={COLORS.ok} opacity={0.2} />}
          {sol.particular && <GlideArrow vec={sol.particular} color={COLORS.ok} radius={0.04} label='xₚ' />}
        </group>
        <group position={COD}>
          <Axes size={3} ticks={false} />
          <MLabel at={[0, 0, 3.6]} color={COLORS.ink} always>Codomain R³ (Ax)</MLabel>
          {r === 1 && <InfiniteLine dir={image[0]} half={3} color={COLORS.accent} width={5} opacity={0.8} />}
          {imageNormal && <PlaneSurface n={imageNormal} size={5.5} opacity={0.2} grid />}
          {r === 3 && <mesh><boxGeometry args={[6, 6, 6]} /><meshStandardMaterial color={COLORS.accent} transparent opacity={0.05} depthWrite={false} /></mesh>}
          <GlideArrow vec={b} color={sol.kind === 'none' ? COLORS.danger : COLORS.ok} radius={0.045} label={sol.kind === 'none' ? 'b ∉ im A' : 'b ∈ im A'} />
        </group>
        <Travellers points={travellers} A={A} t={t} />
      </group>}
      controls={<div className='space-y-3'>
        <Chips value={preset} options={MAPS.map((x) => ({ value: x.id, label: x.label }))} onChange={(id) => { setPreset(id); setA(MAPS.find((x) => x.id === id)!.A) }} />
        <MatrixInput value={A} onChange={(m) => { setPreset(''); setA(m) }} />
        <Slider spec={spec('b1')} value={p.b1} onChange={(v) => set('b1', v)} />
        <Slider spec={spec('b2')} value={p.b2} onChange={(v) => set('b2', v)} />
        <Slider spec={spec('b3')} value={p.b3} onChange={(v) => set('b3', v)} />
        <button type='button' onClick={project} className='text-xs font-medium text-sky-700 underline'>Move b onto the image (nearest point)</button>
        <Note>Press Play to send the solutions across: every point of x_p + ker A lands on the same b.</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Ax = b is' value={sol.kind === 'none' ? 'inconsistent' : sol.kind === 'unique' ? 'uniquely solvable' : 'solvable, infinitely many'} strong />
        <Readout label='rank A, rank [A|b]' value={`${sol.rankA}, ${sol.rankAug}`} />
        <Readout label='dim im A, dim ker A' value={`${r}, ${3 - r}`} />
        {sol.particular && <Readout label='Particular solution xₚ' value={`(${sol.particular.map((x) => num(x)).join(', ')})`} />}
        {sol.particular && <Readout label='Check A·xₚ' value={`(${matVec(A, sol.particular).map((x) => num(x)).join(', ')})`} />}
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'>
        <li>b is reachable only if it lies in the image (column space) of A.</li>
        <li>The solution set is the kernel shifted by one particular solution: it is parallel to ker A (red).</li>
      </ul>}
    />
  )
}

/** Solution points flying from the domain to their images along arcs (all land on b). */
function Travellers({ points, A, t }: { points: Vec3[]; A: Mat3; t: React.MutableRefObject<number> }) {
  const refs = useRef<(THREE.Mesh | null)[]>([])
  const a = useMemo(() => new THREE.Vector3(), [])
  const bb = useMemo(() => new THREE.Vector3(), [])
  useFrame(() => {
    const k = t.current, e = k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2
    points.forEach((x, i) => {
      const m = refs.current[i]
      if (!m) return
      a.set(...M(x)).add(new THREE.Vector3(...DOM))
      bb.set(...M(matVec(A, x))).add(new THREE.Vector3(...COD))
      m.position.lerpVectors(a, bb, e)
      m.position.y += Math.sin(Math.PI * e) * 2.2
    })
  })
  return <>{points.map((_, i) => <mesh key={i} ref={(el) => { refs.current[i] = el }}><sphereGeometry args={[0.09, 16, 12]} /><meshStandardMaterial color={COLORS.ok} emissive={COLORS.ok} emissiveIntensity={0.25} /></mesh>)}</>
}
