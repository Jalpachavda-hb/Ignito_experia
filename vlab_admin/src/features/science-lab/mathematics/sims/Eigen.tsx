/**
 * Experiment 9 (Linear Algebra): eigenvalues and eigenvectors. A unit vector v sweeps around the sphere while Av is
 * drawn; on an eigen-direction Av lines up with v. The unit sphere is mapped to its image under A(t) = (1 − t)I + tA.
 */
import { useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { Play } from 'lucide-react'
import { SimLayout } from '../../engine/Shell'
import { Btn, Note, Readout, Slider } from '../../engine/ui'
import { useAnyFrame, useParams, useSimFrame, useTicker } from '../../engine/core'
import { Chips, COLORS, GlideArrow, InfiniteLine, M4, MathStage, MatrixInput, MLabel } from '../scene'
import { angle, charPoly, complexStr, det, dot, eigen, I3, lerpM, matVec, num, trace, type Mat3, type Vec3 } from '../science/linalg'

const PRESETS: { id: string; label: string; A: Mat3 }[] = [
  { id: 'sym', label: 'Symmetric', A: [[3, 1, 0], [1, 2, 0.5], [0, 0.5, 1]] },
  { id: 'tri', label: 'Triangular', A: [[2, 1, 0], [0, 3, 1], [0, 0, 1]] },
  { id: 'diag', label: 'Diagonal', A: [[2, 0, 0], [0, 0.5, 0], [0, 0, 1.5]] },
  { id: 'shear', label: 'Shear (defective)', A: [[1, 1, 0], [0, 1, 0], [0, 0, 1.5]] },
  { id: 'rot', label: 'Rotation × scale (complex)', A: [[0.8, -1.2, 0], [1.2, 0.8, 0], [0, 0, 1.4]] },
]
const EIG_COLORS = ['#e11d48', '#16a34a', '#7c3aed']
const unit = (thDeg: number, phDeg: number): Vec3 => { const th = (thDeg * Math.PI) / 180, ph = (phDeg * Math.PI) / 180; return [Math.cos(ph) * Math.cos(th), Math.cos(ph) * Math.sin(th), Math.sin(ph)] }
const toAngles = (v: Vec3) => { const th = (Math.atan2(v[1], v[0]) * 180) / Math.PI; return { theta: (th + 360) % 360, phi: (Math.asin(Math.max(-1, Math.min(1, v[2]))) * 180) / Math.PI } }

export default function Eigen() {
  const { p, set, spec, setAll } = useParams()
  useTicker(12)
  const [A, setA] = useState<Mat3>(PRESETS[0].A)
  const [preset, setPreset] = useState('sym')
  const eig = useMemo(() => eigen(A), [A])
  const real = eig.filter((e) => Math.abs(e.value.im) < 1e-9)
  // sweep the direction of v while playing
  useSimFrame((dt) => setAll((o) => ({ ...o, theta: (o.theta + dt * 35) % 360, phi: 25 * Math.sin(((o.theta + dt * 35) * Math.PI) / 90) })))
  // transform animation for t
  const t = useRef(p.t)
  const animating = useRef(false)
  useAnyFrame((_, dt) => {
    if (animating.current) { t.current = Math.min(1, t.current + dt * 0.6); if (t.current >= 1) animating.current = false }
  })
  const transform = () => { t.current = 0; animating.current = true }
  const v = unit(p.theta, p.phi)
  const Av = matVec(A, v)
  const ang = (angle(v, Av) * 180) / Math.PI
  const aligned = Math.min(ang, 180 - ang) < 1.5 && Math.hypot(...Av) > 1e-6
  const rayleigh = dot(v, Av)
  const At = () => lerpM(I3(), A, t.current)
  const [a, b, c] = charPoly(A)
  return (
    <SimLayout
      camera={{ position: [6.5, 5, 7.5], target: [0, 0.5, 0], maxDistance: 40 }}
      scene={<group>
        <MathStage size={4} ticks={false} />
        <SphereImage getA={At} />
        {real.flatMap((e, i) => e.vectors.map((vec, k) => <group key={`${i}-${k}`}>
          <InfiniteLine dir={vec} half={4} color={EIG_COLORS[i % 3]} width={2} dashed />
          <MLabel at={vec.map((x) => x * 3.6) as Vec3} small color={EIG_COLORS[i % 3]}>λ = {num(e.value.re, 3)}</MLabel>
        </group>))}
        <GlideArrow vec={v} color='#64748b' radius={0.04} glide={false} label='v' />
        <GlideArrow track={() => matVec(At(), v)} color={aligned ? COLORS.ok : COLORS.amber} radius={0.055} label={aligned ? `Av = ${num(rayleigh, 3)}·v` : 'Av'} />
      </group>}
      controls={<div className='space-y-3'>
        <Chips value={preset} options={PRESETS.map((x) => ({ value: x.id, label: x.label }))} onChange={(id) => { setPreset(id); setA(PRESETS.find((x) => x.id === id)!.A) }} />
        <MatrixInput value={A} onChange={(m) => { setPreset(''); setA(m) }} />
        <Slider spec={spec('theta')} value={p.theta} onChange={(x) => set('theta', x)} />
        <Slider spec={spec('phi')} value={p.phi} onChange={(x) => set('phi', x)} />
        <div className='space-y-1'>
          <div className='text-xs font-medium text-slate-700'>Snap v to an eigenvector</div>
          <div className='flex flex-wrap gap-1'>{real.flatMap((e, i) => e.vectors.map((vec, k) => (
            <button key={`${i}${k}`} type='button' onClick={() => setAll((o) => ({ ...o, ...toAngles(vec) }))} className='rounded-full border px-2 py-0.5 text-[11px] font-medium hover:bg-slate-50' style={{ borderColor: EIG_COLORS[i % 3], color: EIG_COLORS[i % 3] }}>λ = {num(e.value.re, 2)}{e.vectors.length > 1 ? ` #${k + 1}` : ''}</button>
          )))}{real.length === 0 && <span className='text-[11px] text-slate-500'>No real eigenvectors.</span>}</div>
        </div>
        <Btn tone='primary' onClick={transform}><Play className='h-3.5 w-3.5' />Transform v and the sphere (I → A)</Btn>
        <Note>Press Play to sweep v around the sphere. Av turns green when it is parallel to v: that direction is an eigenvector and the ratio is λ.</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Eigenvalues' value={eig.flatMap((e) => Array(e.algebraic).fill(complexStr(e.value))).join(', ')} strong />
        {eig.map((e, i) => <Readout key={i} label={`λ = ${complexStr(e.value)}`} value={Math.abs(e.value.im) > 1e-9 ? 'complex: rotation, no real eigenvector' : `alg. mult. ${e.algebraic}, geom. mult. ${e.vectors.length}: ${e.vectors.map((x) => `(${x.map((y) => num(y)).join(', ')})`).join(', ')}`} />)}
        <Readout label='Angle between v and Av' value={`${num(ang, 1)}°`} />
        <Readout label='Rayleigh quotient vᵀAv' value={rayleigh} digits={4} />
        <Readout label='Σλ = tr A' value={`${num(trace(A), 3)}`} />
        <Readout label='Πλ = det A' value={`${num(det(A), 3)}`} />
        <Readout label='det(λI − A)' value={`λ³ ${a < 0 ? '−' : '+'} ${num(Math.abs(a))}λ² ${b < 0 ? '−' : '+'} ${num(Math.abs(b))}λ ${c < 0 ? '−' : '+'} ${num(Math.abs(c))}`} />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'>
        <li>Along an eigenvector the map only stretches (λ &gt; 1), shrinks (0 &lt; λ &lt; 1) or flips (λ &lt; 0) — the direction is preserved during the whole transformation.</li>
        {eig.some((e) => e.vectors.length < e.algebraic && Math.abs(e.value.im) < 1e-9) && <li>This matrix is defective: a repeated eigenvalue has fewer independent eigenvectors than its multiplicity, so it cannot be diagonalised.</li>}
        {eig.some((e) => Math.abs(e.value.im) > 1e-9) && <li>The complex pair means a rotation in a plane: no real vector in that plane keeps its direction.</li>}
        {preset === 'sym' && <li>Symmetric matrices have real eigenvalues and mutually perpendicular eigenvectors: the sphere becomes an ellipsoid with axes along them.</li>}
      </ul>}
    />
  )
}

/** The unit sphere (wireframe) and its image under A(t) (translucent), via the group's matrix. */
function SphereImage({ getA }: { getA: () => Mat3 }) {
  const g = useRef<THREE.Group>(null)
  const fn = useRef(getA)
  fn.current = getA
  useFrame(() => { if (g.current) { M4(fn.current(), g.current.matrix); g.current.matrixWorldNeedsUpdate = true } })
  return <>
    <mesh><sphereGeometry args={[1, 32, 20]} /><meshBasicMaterial color='#94a3b8' wireframe transparent opacity={0.25} /></mesh>
    <group ref={g} matrixAutoUpdate={false}>
      <mesh><sphereGeometry args={[1, 48, 32]} /><meshStandardMaterial color={COLORS.accent} transparent opacity={0.22} side={THREE.DoubleSide} depthWrite={false} /></mesh>
      <mesh><sphereGeometry args={[1, 24, 16]} /><meshBasicMaterial color={COLORS.primary} wireframe transparent opacity={0.18} /></mesh>
    </group>
  </>
}
