/** Crystal lattices in 3D: unit cells, Miller planes, packing, density and the computed X-ray powder pattern (Cu Kα). */
import { useMemo, useState } from 'react'
import { SimLayout } from '../../../engine/Shell'
import { Graph } from '../../../engine/Graph'
import { Readout, Select, Slider, Toggle } from '../../../engine/ui'
import { useParams } from '../../../engine/core'
import { Label, Polyline, type V3 } from '../../../engine/three'
import * as THREE from 'three'
import { LATTICES, atomsPerCell, bragg2Theta, latticeDensity, reflections } from '../../science/solidstate'

const SCALE = 0.5 // scene units per lattice constant
const COLORS = ['#3b82f6', '#22c55e']

/** Polygon where the plane hx + ky + lz = j cuts the unit cube [0,1]³, ordered around its centroid. */
function planePolygon(h: number, k: number, l: number, j: number): V3[] {
  const pts: THREE.Vector3[] = []
  const corners = [0, 1]
  const edges: [V3, V3][] = []
  for (const a of corners) for (const b of corners) { edges.push([[0, a, b], [1, a, b]]); edges.push([[a, 0, b], [a, 1, b]]); edges.push([[a, b, 0], [a, b, 1]]) }
  const f = (q: V3) => h * q[0] + k * q[1] + l * q[2] - j
  for (const [p0, p1] of edges) {
    const f0 = f(p0), f1 = f(p1)
    if (Math.abs(f0) < 1e-9) pts.push(new THREE.Vector3(...p0))
    if (f0 * f1 < 0) { const s = f0 / (f0 - f1); pts.push(new THREE.Vector3(p0[0] + s * (p1[0] - p0[0]), p0[1] + s * (p1[1] - p0[1]), p0[2] + s * (p1[2] - p0[2]))) }
  }
  const uniq = pts.filter((q, i) => pts.findIndex((r) => r.distanceTo(q) < 1e-6) === i)
  if (uniq.length < 3) return []
  const c = uniq.reduce((s, q) => s.add(q), new THREE.Vector3()).multiplyScalar(1 / uniq.length)
  const n = new THREE.Vector3(h, k, l).normalize()
  const u = new THREE.Vector3().subVectors(uniq[0], c).normalize(), v = new THREE.Vector3().crossVectors(n, u)
  return uniq.sort((a, b) => Math.atan2(new THREE.Vector3().subVectors(a, c).dot(v), new THREE.Vector3().subVectors(a, c).dot(u)) - Math.atan2(new THREE.Vector3().subVectors(b, c).dot(v), new THREE.Vector3().subVectors(b, c).dot(u))).map((q) => [q.x, q.y, q.z] as V3)
}
function Plane({ poly }: { poly: V3[] }) {
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry()
    const pos: number[] = []
    for (let i = 1; i < poly.length - 1; i++) pos.push(...poly[0], ...poly[i], ...poly[i + 1])
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos.map((x) => x * SCALE), 3))
    g.computeVertexNormals()
    return g
  }, [poly])
  return <mesh geometry={geo}><meshBasicMaterial color='#f59e0b' transparent opacity={0.35} side={THREE.DoubleSide} depthWrite={false} /></mesh>
}

export default function CrystalStructure() {
  const { p, set, spec } = useParams()
  const [lid, setLid] = useState('fcc')
  const [fill, setFill] = useState(false)
  const L = LATTICES.find((x) => x.id === lid)!
  const n = Math.round(p.cells)
  const h = Math.round(p.h), k = Math.round(p.k), l = Math.round(p.l)
  const atoms = useMemo(() => {
    const out: { pos: V3; sp: number }[] = []
    const a1 = L.hex ? [1, 0, 0] : [1, 0, 0], a2 = L.hex ? [-0.5, Math.sqrt(3) / 2, 0] : [0, 1, 0], a3 = L.hex ? [0, 0, 1.624] : [0, 0, 1]
    for (let i = -1; i <= n; i++) for (let j = -1; j <= n; j++) for (let m = -1; m <= n; m++) for (const [bx, by, bz, sp] of L.basis) {
      const f = [i + bx, j + by, m + bz]
      if (f.some((x) => x < -1e-6 || x > n + 1e-6)) continue
      const x = f[0] * a1[0] + f[1] * a2[0] + f[2] * a3[0], y = f[0] * a1[1] + f[1] * a2[1] + f[2] * a3[1], z = f[0] * a1[2] + f[1] * a2[2] + f[2] * a3[2]
      out.push({ pos: [x * SCALE, z * SCALE, y * SCALE], sp }) // lattice z is drawn upward
    }
    return out
  }, [L, n])
  const hasPlane = !L.hex && (h || k || l)
  const planes = useMemo(() => {
    if (!hasPlane) return []
    const lo = Math.min(0, h) + Math.min(0, k) + Math.min(0, l), hi = Math.max(0, h) + Math.max(0, k) + Math.max(0, l)
    const out: V3[][] = []
    for (let j = lo; j <= hi; j++) { const poly = planePolygon(h, k, l, j); if (poly.length >= 3) out.push(poly.map(([x, y, z]) => [x, z, y] as V3)) }
    return out
  }, [h, k, l, hasPlane])
  const allowed = hasPlane ? L.extinction(h, k, l) : null
  const b = hasPlane ? bragg2Theta(L.a, h, k, l) : null
  const refl = L.hex ? [] : reflections(L)
  const sticks: [number, number][] = []
  for (const r of refl) { const hk = r.hkl.split('').map(Number), mult = new Set(permsSigns(hk)).size; const th = (r.twoTheta * Math.PI) / 360; const lp = (1 + Math.cos(2 * th) ** 2) / (Math.sin(th) ** 2 * Math.cos(th)); sticks.push([r.twoTheta, 0], [r.twoTheta, mult * lp], [r.twoTheta, 0]) }
  const maxI = Math.max(1, ...sticks.map((s) => s[1]))
  const rAtom = fill ? L.rOverA * SCALE : 0.05
  const edgeLines: V3[][] = []
  if (!L.hex) { const c = [0, 1]; for (const a of c) for (const bb of c) { edgeLines.push([[0, a, bb], [1, a, bb]].map(([x, y, z]) => [x * SCALE, z * SCALE, y * SCALE] as V3)); edgeLines.push([[a, 0, bb], [a, 1, bb]].map(([x, y, z]) => [x * SCALE, z * SCALE, y * SCALE] as V3)); edgeLines.push([[a, bb, 0], [a, bb, 1]].map(([x, y, z]) => [x * SCALE, z * SCALE, y * SCALE] as V3)) } }
  return (
    <SimLayout
      dark
      camera={{ position: [1.6, 1.4, 1.9], target: [0.25 * n, 0.25 * n, 0.25 * n] }}
      scene={<group>
        {atoms.map((a, i) => <mesh key={i} position={a.pos}><sphereGeometry args={[a.sp ? rAtom * 1.2 : rAtom, 20, 14]} /><meshStandardMaterial color={COLORS[a.sp]} metalness={0.3} roughness={0.35} transparent={fill} opacity={fill ? 0.85 : 1} /></mesh>)}
        {edgeLines.map((e, i) => <Polyline key={i} points={e} color='#e2e8f0' radius={0.004} />)}
        {planes.map((poly, i) => <Plane key={i} poly={poly} />)}
        <Label position={[0.25, 0.75, 0.25]} small always color='#f8fafc'>{L.name} · {L.example}</Label>
      </group>}
      graph={<Graph title='Computed powder pattern (Cu Kα, 1.5406 Å)' xLabel='2θ (°)' yLabel='relative intensity' series={[{ label: 'reflections', color: '#7c3aed', points: sticks.map(([x, y]) => [x, (100 * y) / maxI] as [number, number]) }]} vlines={b && allowed ? [{ x: b.twoTheta, label: `(${h}${k}${l})` }] : []} xDomain={[20, 120]} height={150} legend={false} />}
      controls={<div className='space-y-3'>
        <Select label='Lattice' value={lid} onChange={setLid} options={LATTICES.map((x) => ({ value: x.id, label: x.name }))} />
        <Slider spec={spec('cells')} value={p.cells} onChange={(v) => set('cells', v)} />
        <Toggle label='Space-filling atoms (touching spheres)' checked={fill} onChange={setFill} />
        <Slider spec={spec('h')} value={p.h} onChange={(v) => set('h', v)} disabled={!!L.hex} />
        <Slider spec={spec('k')} value={p.k} onChange={(v) => set('k', v)} disabled={!!L.hex} />
        <Slider spec={spec('l')} value={p.l} onChange={(v) => set('l', v)} disabled={!!L.hex} />
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Atoms per conventional cell' value={atomsPerCell(L)} digits={0} />
        <Readout label='Coordination number' value={L.cn} digits={0} />
        <Readout label='Packing fraction' value={L.apf * 100} unit='%' strong />
        <Readout label='Lattice constant a' value={L.a * 1e10} unit='Å' digits={4} />
        <Readout label='Density' value={latticeDensity(L)} unit='kg/m³' digits={0} />
        {hasPlane && <>
          <Readout label={`d(${h}${k}${l}) = a/√(h²+k²+l²)`} value={b ? b.d * 1e10 : (L.a / Math.hypot(h, k, l)) * 1e10} unit='Å' />
          <Readout label='Bragg 2θ (Cu Kα)' value={b ? b.twoTheta : null} unit='°' strong />
          <Readout label='Reflection' value={allowed ? 'Allowed' : 'Systematically absent (structure factor zero)'} />
        </>}
        {L.hex && <Readout label='Note' value='Miller planes shown for cubic lattices only' />}
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>FCC reflects only when h, k, l are all odd or all even; BCC only when h + k + l is even.</li><li>FCC and HCP both pack 74 %: they differ only in the stacking order of close-packed layers.</li></ul>}
    />
  )
}

/** All sign and order permutations of (h, k, l): the multiplicity of a cubic reflection. */
function permsSigns(hkl: number[]) {
  const out: string[] = []
  const perms = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]
  for (const pm of perms) for (const sx of [1, -1]) for (const sy of [1, -1]) for (const sz of [1, -1]) out.push(`${sx * hkl[pm[0]]},${sy * hkl[pm[1]]},${sz * hkl[pm[2]]}`)
  return out
}
