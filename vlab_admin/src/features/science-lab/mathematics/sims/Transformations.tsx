/**
 * Experiment 5 (Linear Algebra): linear transformations of R³. The lattice, the unit cube, the basis vectors and a
 * test vector are all mapped by the same matrix A(t), from the identity (t = 0) to A (t = 1).
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { SimLayout } from '../../engine/Shell'
import { Note, Range, Readout, Select, Slider } from '../../engine/ui'
import { useOnReset, useParams, useSim, useSimFrame, useTicker } from '../../engine/core'
import { COLORS, GlideArrow, latticeGeometry, M, M4, MathStage, MatrixInput, MatrixView, VectorInput } from '../scene'
import { det, I3, lerpM, matVec, num, reflection, rotation, type Mat3, type Vec3 } from '../science/linalg'

type PresetId = 'rotx' | 'roty' | 'rotz' | 'scale' | 'reflect-xy' | 'reflect-diag' | 'shear' | 'project' | 'custom'
const PRESETS: { value: PresetId; label: string }[] = [
  { value: 'rotz', label: 'Rotation about z' }, { value: 'rotx', label: 'Rotation about x' }, { value: 'roty', label: 'Rotation about y' },
  { value: 'scale', label: 'Scaling (diagonal)' }, { value: 'reflect-xy', label: 'Reflection in the xy-plane' }, { value: 'reflect-diag', label: 'Reflection in the plane x = y' },
  { value: 'shear', label: 'Shear (x += 1·z)' }, { value: 'project', label: 'Projection onto the xy-plane' }, { value: 'custom', label: 'General matrix (type it)' },
]
const presetMatrix = (id: PresetId, deg: number, custom: Mat3): Mat3 => {
  const th = (deg * Math.PI) / 180
  switch (id) {
    case 'rotx': return rotation('x', th)
    case 'roty': return rotation('y', th)
    case 'rotz': return rotation('z', th)
    case 'scale': return [[1.6, 0, 0], [0, 0.6, 0], [0, 0, 1.3]]
    case 'reflect-xy': return reflection([0, 0, 1])
    case 'reflect-diag': return reflection([1, -1, 0])
    case 'shear': return [[1, 0, 1], [0, 1, 0], [0, 0, 1]]
    case 'project': return [[1, 0, 0], [0, 1, 0], [0, 0, 0]]
    case 'custom': return custom
  }
}
/** The map at progress t: rotations turn through tθ; everything else is (1 − t)I + tA. */
const atProgress = (id: PresetId, deg: number, A: Mat3, t: number): Mat3 => {
  const th = (deg * Math.PI * t) / 180
  if (id === 'rotx') return rotation('x', th)
  if (id === 'roty') return rotation('y', th)
  if (id === 'rotz') return rotation('z', th)
  return lerpM(I3(), A, t)
}

export default function Transformations() {
  const { p, set, spec } = useParams()
  const { clock } = useSim()
  useTicker(12)
  const [preset, setPreset] = useState<PresetId>('rotz')
  const [custom, setCustom] = useState<Mat3>([[1, 0.5, 0], [0.2, 1.2, 0.3], [0, -0.4, 0.9]])
  const [v, setV] = useState<Vec3>([1, 1, 1])
  const A = presetMatrix(preset, p.angle, custom)
  const t = useRef(1)
  const animate = () => { t.current = 0; clock.play() }
  useEffect(() => { animate() }, [preset]) // eslint-disable-line react-hooks/exhaustive-deps
  useOnReset(() => { t.current = 0 })
  useSimFrame((dt) => {
    t.current = Math.min(1, t.current + dt * 0.45)
    if (t.current >= 1) clock.pause()
  })
  // Play pressed at the end starts again from the identity
  const playing = clock.playing
  useEffect(() => { if (playing && t.current >= 1) t.current = 0 }, [playing])
  const At = () => atProgress(preset, p.angle, A, t.current)
  const Anow = At()
  const D = det(A)
  return (
    <SimLayout
      camera={{ position: [6.5, 5.5, 7.5], target: [0, 0.6, 0], maxDistance: 40 }}
      scene={<group>
        <MathStage size={3.5} ticks={false} />
        <Lattice getA={At} />
        <GlideArrow track={() => matVec(At(), [1, 0, 0])} color={COLORS.x} radius={0.045} label='T(e₁)' />
        <GlideArrow track={() => matVec(At(), [0, 1, 0])} color={COLORS.y} radius={0.045} label='T(e₂)' />
        <GlideArrow track={() => matVec(At(), [0, 0, 1])} color={COLORS.z} radius={0.045} label='T(e₃)' />
        <GlideArrow vec={v} color='#94a3b8' radius={0.03} opacity={0.6} label='v' />
        <GlideArrow track={() => matVec(At(), v)} color={COLORS.amber} radius={0.05} label='T(v)' />
      </group>}
      controls={<div className='space-y-3'>
        <Select label='Transformation' value={preset} options={PRESETS} onChange={(x) => setPreset(x)} />
        {(preset === 'rotx' || preset === 'roty' || preset === 'rotz') && <Slider spec={spec('angle')} value={p.angle} onChange={(x) => { set('angle', x); t.current = 1 }} />}
        {preset === 'custom' ? <MatrixInput value={custom} onChange={(m) => { setCustom(m); t.current = 1 }} /> : <MatrixView A={A} label='A' />}
        <Range label='Progress t (identity → A)' value={t.current} min={0} max={1} step={0.01} onChange={(x) => { clock.pause(); t.current = x }} />
        <VectorInput label='v' value={v} onChange={setV} color={COLORS.amber} />
        <Note>Press Play (or choose a transformation) to animate from the identity to A. Pause and drag the progress slider to inspect intermediate maps.</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <MatrixView A={Anow} label={`A(${num(t.current, 2)})`} />
        <Readout label='det A (volume scale)' value={D} digits={4} strong />
        <Readout label='Orientation' value={Math.abs(D) < 1e-9 ? 'collapsed (singular)' : D > 0 ? 'preserved' : 'reversed (mirror image)'} />
        <Readout label='T(e₁), T(e₂), T(e₃)' value='the columns of A' />
        <Readout label='T(v) = Av' value={`(${matVec(A, v).map((x) => num(x)).join(', ')})`} />
        <Readout label='Current det A(t)' value={det(Anow)} digits={4} />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'>
        <li>Grid lines stay straight, parallel and evenly spaced, and the origin stays fixed: that is what makes T linear.</li>
        <li>The unit cube becomes a parallelepiped of volume |det A| = {num(Math.abs(D), 3)}{D < 0 ? '; its orientation is reversed' : ''}.</li>
        {preset.startsWith('rot') && <li>Rotations preserve lengths and angles: AᵀA = I and det A = 1.</li>}
        {preset === 'project' && <li>The projection flattens space onto a plane: det A = 0 and the map cannot be undone.</li>}
      </ul>}
    />
  )
}

/** The original lattice (faint) and its image: one geometry, transformed by setting the group's matrix every frame. */
function Lattice({ getA }: { getA: () => Mat3 }) {
  const lattice = useMemo(() => latticeGeometry(2, 1), [])
  const cube = useMemo(() => { const g = new THREE.BoxGeometry(1, 1, 1); g.translate(...(M([0.5, 0.5, 0.5]) as [number, number, number])); return g }, [])
  useEffect(() => () => { lattice.dispose(); cube.dispose() }, [lattice, cube])
  const g = useRef<THREE.Group>(null)
  const ref = useRef(getA)
  ref.current = getA
  useFrame(() => {
    if (!g.current) return
    M4(ref.current(), g.current.matrix)
    g.current.matrixWorldNeedsUpdate = true
  })
  return (
    <group>
      <lineSegments geometry={lattice}><lineBasicMaterial color='#cbd5e1' transparent opacity={0.55} /></lineSegments>
      <group ref={g} matrixAutoUpdate={false}>
        <lineSegments geometry={lattice}><lineBasicMaterial color={COLORS.primary} transparent opacity={0.55} /></lineSegments>
        <mesh geometry={cube}><meshStandardMaterial color={COLORS.violet} transparent opacity={0.3} side={THREE.DoubleSide} depthWrite={false} /></mesh>
        <lineSegments><edgesGeometry args={[cube]} /><lineBasicMaterial color={COLORS.violet} /></lineSegments>
      </group>
    </group>
  )
}
