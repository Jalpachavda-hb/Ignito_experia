/**
 * Experiment 9 (Probability & Statistics): correlation in a 3D scatter plot. Data are X = L·Z with LLᵀ = R (Cholesky)
 * from fixed standard-normal draws Z, so moving a correlation slider deforms the same cloud continuously. Each pair
 * is also projected onto a wall of the box; the sample correlation matrix and Spearman's ρ are computed live.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { Line } from '@react-three/drei'
import { Shuffle } from 'lucide-react'
import { SimLayout } from '../../engine/Shell'
import { Btn, Note, Readout, Slider } from '../../engine/ui'
import { useParams } from '../../engine/core'
import { M, MatrixView, MLabel } from '../scene'
import { cholesky3, corrTest, linearFit, makeRng, pearson, randNormal, randomSeed, spearman } from '../science/stats'
import type { Vec3 } from '../science/linalg'

const B = 3.2 // half box size (data are standardised)

export default function Correlation() {
  const { p, set, spec } = useParams()
  const [seed, setSeed] = useState(17)
  const n = Math.round(p.n)
  const Z = useMemo(() => { const r = makeRng(seed); return Array.from({ length: 2000 }, () => [randNormal(r), randNormal(r), randNormal(r)] as Vec3) }, [seed])
  const R = [[1, p.rxy, p.rxz], [p.rxy, 1, p.ryz], [p.rxz, p.ryz, 1]]
  const L = cholesky3(R)
  const lastL = useRef<number[][]>([[1, 0, 0], [0, 1, 0], [0, 0, 1]])
  if (L) lastL.current = L
  const LL = lastL.current
  const data = useMemo(() => Z.slice(0, n).map((z) => [LL[0][0] * z[0], LL[1][0] * z[0] + LL[1][1] * z[1], LL[2][0] * z[0] + LL[2][1] * z[1] + LL[2][2] * z[2]] as Vec3), [Z, n, LL])
  const cols = [0, 1, 2].map((k) => data.map((d) => d[k]))
  const r = [[1, pearson(cols[0], cols[1]), pearson(cols[0], cols[2])], [0, 1, pearson(cols[1], cols[2])], [0, 0, 1]]
  r[1][0] = r[0][1]; r[2][0] = r[0][2]; r[2][1] = r[1][2]
  const fit = linearFit(cols[0], cols[1])
  const tt = corrTest(r[0][1], n)
  return (
    <SimLayout
      animated={false}
      camera={{ position: [7.5, 5.5, 8.5], target: [0, 0, 0], maxDistance: 40 }}
      scene={<group>
        <Walls />
        <Cloud data={data} />
        {/* least-squares line of Y on X, on the floor */}
        <Line points={[M([-B, fit.b0 - fit.b1 * B, -B]), M([B, fit.b0 + fit.b1 * B, -B])].map((q) => [q[0], q[1], Math.max(-B, Math.min(B, q[2]))] as [number, number, number])} color='#e11d48' lineWidth={2.5} />
        <MLabel at={[B + 0.5, 0, -B]} small always>X</MLabel>
        <MLabel at={[-B, B + 0.5, -B]} small always>Y</MLabel>
        <MLabel at={[-B, -B, B + 0.4]} small always>Z</MLabel>
      </group>}
      controls={<div className='space-y-3'>
        <Slider spec={spec('rxy')} value={p.rxy} onChange={(v) => set('rxy', v)} />
        <Slider spec={spec('rxz')} value={p.rxz} onChange={(v) => set('rxz', v)} />
        <Slider spec={spec('ryz')} value={p.ryz} onChange={(v) => set('ryz', v)} />
        <Slider spec={spec('n')} value={p.n} onChange={(v) => set('n', v)} />
        <Btn onClick={() => setSeed(randomSeed())}><Shuffle className='h-3.5 w-3.5' />Resample</Btn>
        {!L && <Note tone='warn'>These three correlations are impossible together: the matrix is not positive definite (no Cholesky factor). The cloud keeps the last valid matrix.</Note>}
        <Note>Use the Front (X–Z), Side (Y–Z) and Top (X–Y) views to look at each pair; the grey shadows on the walls show the same projections.</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <MatrixView A={r} label='r' digits={3} />
        <Readout label='Population ρ(X, Y) → sample r' value={`${p.rxy.toFixed(2)} → ${r[0][1].toFixed(3)}`} strong />
        <Readout label="Spearman's ρ(X, Y)" value={spearman(cols[0], cols[1])} digits={3} />
        <Readout label='t for H₀: ρ(X,Y) = 0' value={tt.t} digits={4} />
        <Readout label='p-value' value={tt.p} digits={3} />
        <Readout label='Fitted line Y = b₀ + b₁X' value={`Y = ${fit.b0.toFixed(3)} + ${fit.b1.toFixed(3)}X`} />
        <Readout label='r² = R² of the line' value={fit.r2} digits={4} />
        <Readout label='det R (must be > 0)' value={1 + 2 * p.rxy * p.rxz * p.ryz - p.rxy ** 2 - p.rxz ** 2 - p.ryz ** 2} digits={4} />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'>
        <li>r measures only linear association: the cloud stretches along a line as |ρ| → 1 and becomes round at 0.</li>
        <li>Correlations constrain each other: if X is strongly correlated with both Y and Z, then Y and Z cannot be strongly negatively correlated.</li>
      </ul>}
    />
  )
}

/** The box: floor and two back walls, with grid lines. */
function Walls() {
  const g = useMemo(() => { const out: [number, number, number][][] = []; for (let v = -3; v <= 3; v++) { out.push([M([v, -B, -B]), M([v, B, -B])], [M([-B, v, -B]), M([B, v, -B])], [M([v, B, -B]), M([v, B, B])], [M([-B, B, v]), M([B, B, v])], [M([-B, v, -B]), M([-B, v, B])], [M([-B, -B, v]), M([-B, B, v])]) } return out }, [])
  return <group>
    <mesh position={M([0, 0, -B])} rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[2 * B, 2 * B]} /><meshStandardMaterial color='#ffffff' /></mesh>
    <mesh position={M([0, B, 0])}><planeGeometry args={[2 * B, 2 * B]} /><meshStandardMaterial color='#f8fafc' side={THREE.DoubleSide} /></mesh>
    <mesh position={M([-B, 0, 0])} rotation={[0, Math.PI / 2, 0]}><planeGeometry args={[2 * B, 2 * B]} /><meshStandardMaterial color='#f1f5f9' side={THREE.DoubleSide} /></mesh>
    {g.map((l, i) => <Line key={i} points={l} color='#e2e8f0' lineWidth={0.7} />)}
  </group>
}

/** Points and their three wall projections; positions glide to new values (one instanced mesh each). */
function Cloud({ data }: { data: Vec3[] }) {
  const main = useRef<THREE.InstancedMesh>(null), floor = useRef<THREE.InstancedMesh>(null), back = useRef<THREE.InstancedMesh>(null), side = useRef<THREE.InstancedMesh>(null)
  const cur = useRef<Float32Array>(new Float32Array(2000 * 3))
  const init = useRef(false)
  const m = useMemo(() => new THREE.Matrix4(), [])
  const c = useMemo(() => new THREE.Color(), [])
  const dataRef = useRef(data)
  dataRef.current = data
  useEffect(() => {
    const mesh = main.current
    if (!mesh) return
    data.forEach((d, i) => mesh.setColorAt(i, c.setHSL(0.6 - 0.12 * Math.tanh(d[2] / 2), 0.8, 0.45)))
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  }, [data, c])
  useFrame((_, dt) => {
    const D = dataRef.current, n = D.length
    const k = init.current ? 1 - Math.exp(-6 * Math.min(dt, 0.05)) : 1
    init.current = true
    const clamp = (v: number) => Math.max(-B + 0.05, Math.min(B - 0.05, v))
    for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) cur.current[i * 3 + j] += (D[i][j] - cur.current[i * 3 + j]) * k
    const set = (mesh: THREE.InstancedMesh | null, f: (x: number, y: number, z: number) => Vec3) => {
      if (!mesh) return
      for (let i = 0; i < n; i++) { const q = M(f(clamp(cur.current[i * 3]), clamp(cur.current[i * 3 + 1]), clamp(cur.current[i * 3 + 2]))); mesh.setMatrixAt(i, m.makeTranslation(q[0], q[1], q[2])) }
      mesh.count = n
      mesh.instanceMatrix.needsUpdate = true
    }
    set(main.current, (x, y, z) => [x, y, z])
    set(floor.current, (x, y) => [x, y, -B + 0.01])
    set(back.current, (x, _y, z) => [x, B - 0.01, z])
    set(side.current, (_x, y, z) => [-B + 0.01, y, z])
  })
  const shadow = (ref: React.RefObject<THREE.InstancedMesh | null>) => <instancedMesh ref={ref} args={[undefined, undefined, 2000]} frustumCulled={false}><sphereGeometry args={[0.03, 6, 4]} /><meshBasicMaterial color='#94a3b8' transparent opacity={0.5} /></instancedMesh>
  return <>
    <instancedMesh ref={main} args={[undefined, undefined, 2000]} castShadow frustumCulled={false}><sphereGeometry args={[0.055, 10, 8]} /><meshStandardMaterial color='#ffffff' roughness={0.35} /></instancedMesh>
    {shadow(floor)}{shadow(back)}{shadow(side)}
  </>
}
