/** Experiment 6 (Linear Algebra): rank and nullity — space collapses onto the image while the kernel goes to 0. */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { SimLayout } from '../../engine/Shell'
import { Note, Range, Readout } from '../../engine/ui'
import { useOnReset, useSim, useSimFrame, useTicker } from '../../engine/core'
import { Chips, COLORS, InfiniteLine, M, MathStage, MatrixInput, PlaneSurface } from '../scene'
import { columnSpace, cross, distanceTo, I3, lerpM, matVec, norm, nullSpace, num, orthonormalBasis, rank, type Mat3, type Vec3 } from '../science/linalg'

const PRESETS: { id: string; label: string; A: Mat3 }[] = [
  { id: 'r3', label: 'Rank 3 (invertible)', A: [[1.2, 0.3, 0], [0, 1, 0.4], [0.2, 0, 0.8]] },
  { id: 'r2', label: 'Rank 2', A: [[1, 0, 1], [0, 1, 1], [1, 1, 2]] },
  { id: 'proj', label: 'Projection onto xy', A: [[1, 0, 0], [0, 1, 0], [0, 0, 0]] },
  { id: 'r1', label: 'Rank 1', A: [[1, 2, 0.5], [0.5, 1, 0.25], [1, 2, 0.5]] },
  { id: 'r0', label: 'Rank 0 (zero map)', A: [[0, 0, 0], [0, 0, 0], [0, 0, 0]] },
]

export default function RankNullity() {
  const { clock } = useSim()
  useTicker(12)
  const [A, setA] = useState<Mat3>(PRESETS[1].A)
  const [preset, setPreset] = useState('r2')
  const t = useRef(0)
  const { r, kernel, image, kerBasis, imBasis } = useMemo(() => {
    const kernel = nullSpace(A) as Vec3[], image = columnSpace(A)
    return { r: rank(A), kernel, image, kerBasis: orthonormalBasis(kernel), imBasis: orthonormalBasis(image) }
  }, [A])
  useEffect(() => { t.current = 0; clock.play() }, [A, clock])
  useOnReset(() => { t.current = 0 })
  useSimFrame((dt) => { t.current = Math.min(1, t.current + dt * 0.4); if (t.current >= 1) clock.pause() })
  const playing = clock.playing
  useEffect(() => { if (playing && t.current >= 1) t.current = 0 }, [playing])

  // a 9×9×9 lattice in [−2, 2]³ plus points sampled on the kernel so it is always visible
  const domain = useMemo(() => {
    const pts: Vec3[] = []
    for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) for (let k = 0; k < 9; k++) pts.push([-2 + i * 0.5, -2 + j * 0.5, -2 + k * 0.5])
    for (const kb of kerBasis) for (let s = -6; s <= 6; s++) if (s) pts.push([kb[0] * s * 0.4, kb[1] * s * 0.4, kb[2] * s * 0.4])
    if (kerBasis.length === 2) for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) pts.push(kerBasis[0].map((x, i) => (x * a + kerBasis[1][i] * b) * 0.5) as Vec3)
    return pts
  }, [kerBasis])
  const inKernel = useMemo(() => domain.map((x) => kerBasis.length === 3 || (kerBasis.length > 0 && distanceTo(x, kerBasis) < 1e-6 && norm(x) > 1e-9)), [domain, kerBasis])
  const imageNormal: Vec3 | null = r === 2 ? cross(imBasis[0], imBasis[1]) : null
  const kernelNormal: Vec3 | null = kerBasis.length === 2 ? cross(kerBasis[0], kerBasis[1]) : null
  return (
    <SimLayout
      camera={{ position: [6.5, 5.5, 7.5], target: [0, 0.4, 0], maxDistance: 40 }}
      scene={<group>
        <MathStage size={4} ticks={false} />
        <Cloud domain={domain} red={inKernel} getA={() => lerpM(I3(), A, t.current)} />
        {/* image (cyan) and kernel (red) */}
        {r === 1 && <InfiniteLine dir={imBasis[0]} half={4} color={COLORS.accent} width={5} opacity={0.8} />}
        {r === 2 && imageNormal && <PlaneSurface n={imageNormal} size={7} opacity={0.16} />}
        {kerBasis.length === 1 && <InfiniteLine dir={kerBasis[0]} half={4} color={COLORS.danger} width={4} dashed />}
        {kernelNormal && <PlaneSurface n={kernelNormal} size={6} color={COLORS.danger} opacity={0.1} />}
      </group>}
      controls={<div className='space-y-3'>
        <Chips value={preset} options={PRESETS.map((x) => ({ value: x.id, label: x.label }))} onChange={(id) => { setPreset(id); setA(PRESETS.find((x) => x.id === id)!.A) }} />
        <MatrixInput value={A} onChange={(m) => { setPreset(''); setA(m) }} />
        <Range label='Progress t (x → Ax)' value={t.current} min={0} max={1} step={0.01} onChange={(x) => { clock.pause(); t.current = x }} />
        <Note>Every point x moves along (1 − t)x + tAx. Red points are in the kernel and land on 0; at t = 1 every point lies in the image (cyan).</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='rank A = dim im A' value={r} strong />
        <Readout label='nullity A = dim ker A' value={3 - r} strong />
        <Readout label='rank + nullity' value={`${r} + ${3 - r} = 3`} />
        <Readout label='Image basis' value={image.length ? image.map((v) => `(${v.map((x) => num(x)).join(', ')})`).join(', ') : '{0}'} />
        <Readout label='Kernel basis' value={kernel.length ? kernel.map((v) => `(${v.map((x) => num(x)).join(', ')})`).join(', ') : '{0}'} />
        <Readout label='Injective / surjective' value={`${r === 3 ? 'yes' : 'no'} / ${r === 3 ? 'yes' : 'no'}`} />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'>
        <li>{['Everything collapses to the single point 0.', 'Space is crushed onto a line: two dimensions are lost.', 'Space is flattened onto a plane: one dimension (the kernel direction) is lost.', 'No collapse: A is invertible and only 0 maps to 0.'][r]}</li>
        <li>Points that differ by a kernel vector land on the same image point: A(x + k) = Ax.</li>
        {kernel.length > 0 && <li>Check a kernel vector: A·({kernel[0].map((x) => num(x)).join(', ')}) = ({matVec(A, kernel[0]).map((x) => num(x)).join(', ')}).</li>}
      </ul>}
    />
  )
}

/** All domain points as one instanced mesh; positions are recomputed every frame from the current matrix. */
function Cloud({ domain, red, getA }: { domain: Vec3[]; red: boolean[]; getA: () => Mat3 }) {
  const ref = useRef<THREE.InstancedMesh>(null)
  const m = useMemo(() => new THREE.Matrix4(), [])
  const c = useMemo(() => new THREE.Color(), [])
  const fn = useRef(getA)
  fn.current = getA
  useEffect(() => {
    const mesh = ref.current
    if (!mesh) return
    domain.forEach((x, i) => {
      // colour by position (depth cue) unless in the kernel
      mesh.setColorAt(i, red[i] ? c.set(COLORS.danger) : c.setHSL(0.55 + 0.08 * (x[2] / 2), 0.75, 0.45 + 0.12 * (x[0] / 2)))
    })
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  }, [domain, red, c])
  useFrame(() => {
    const mesh = ref.current
    if (!mesh) return
    const A = fn.current()
    domain.forEach((x, i) => { const y = matVec(A, x); mesh.setMatrixAt(i, m.makeTranslation(...M(y))) })
    mesh.count = domain.length
    mesh.instanceMatrix.needsUpdate = true
  })
  return <instancedMesh ref={ref} args={[undefined, undefined, 1200]} frustumCulled={false}><sphereGeometry args={[0.045, 10, 8]} /><meshStandardMaterial color='#ffffff' roughness={0.4} /></instancedMesh>
}
