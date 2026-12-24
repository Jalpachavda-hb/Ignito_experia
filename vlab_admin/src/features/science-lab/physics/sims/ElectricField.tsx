/** Electric charges and fields: Coulomb superposition, traced field lines, potential map and a test-charge probe. */
import { useEffect, useMemo, useState } from 'react'
import { Line } from '@react-three/drei'
import * as THREE from 'three'
import { SimLayout } from '../../engine/Shell'
import { Btn, Note, Range, Readout, Segmented, Toggle } from '../../engine/ui'
import { Label, useDrag } from '../../engine/three'
import { K_E, coulomb, fieldAt, traceLine, type Charge } from '../science/em'

const HALF = 1 // the board spans ±1 m
const SC = 2 // scene units per metre
const PRESETS: Record<string, { name: string; charges: Charge[] }> = {
  single: { name: 'Single charge', charges: [{ x: 0, y: 0, q: 2 }] },
  dipole: { name: 'Dipole (+ and −)', charges: [{ x: -0.35, y: 0, q: 2 }, { x: 0.35, y: 0, q: -2 }] },
  like: { name: 'Two like charges', charges: [{ x: -0.35, y: 0, q: 2 }, { x: 0.35, y: 0, q: 2 }] },
  plates: { name: 'Parallel plates', charges: [...Array.from({ length: 9 }, (_, i) => ({ x: -0.4, y: -0.6 + i * 0.15, q: 0.6 })), ...Array.from({ length: 9 }, (_, i) => ({ x: 0.4, y: -0.6 + i * 0.15, q: -0.6 }))] },
}

export default function ElectricField() {
  const [charges, setCharges] = useState<Charge[]>(PRESETS.dipole.charges)
  const [tool, setTool] = useState<'probe' | 'add+' | 'add-' | 'remove'>('probe')
  const [mag, setMag] = useState(2)
  const [probe, setProbe] = useState<[number, number]>([0, 0.45])
  const [showLines, setShowLines] = useState(true)
  const [showMap, setShowMap] = useState(true)
  const [testQ, setTestQ] = useState(1) // nC
  const f = fieldAt(charges, probe[0], probe[1])
  const lines = useMemo(() => {
    if (!showLines) return []
    const src = charges.filter((c) => c.q > 0).length ? charges.filter((c) => c.q > 0) : charges
    const dir: 1 | -1 = charges.some((c) => c.q > 0) ? 1 : -1
    const fld = (x: number, y: number): [number, number] => { const e = fieldAt(charges, x, y); return [e.ex, e.ey] }
    const stop = (x: number, y: number) => Math.abs(x) > HALF * 1.05 || Math.abs(y) > HALF * 1.05 || charges.some((c) => Math.hypot(x - c.x, y - c.y) < 0.025 && Math.sign(c.q) !== dir)
    const n = Math.max(6, Math.round(16 / Math.sqrt(src.length)))
    return src.flatMap((c) => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return traceLine(fld, c.x + 0.03 * Math.cos(a), c.y + 0.03 * Math.sin(a), dir, 0.012, 400, stop) }))
  }, [charges, showLines])
  const texture = useMemo(() => {
    const N = 128, data = new Uint8Array(N * N * 4)
    const vmax = K_E * 2e-6 / 0.15
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = -HALF + (2 * HALF * (i + 0.5)) / N, y = -HALF + (2 * HALF * (j + 0.5)) / N
      const V = fieldAt(charges, x, y).V
      const s = Math.max(-1, Math.min(1, V / vmax))
      const band = Math.abs(((V / vmax) * 8) % 1) < 0.06 ? 0.75 : 1 // equipotential contours
      const k = (j * N + i) * 4
      data[k] = (s > 0 ? 255 : 255 * (1 + s)) * band; data[k + 1] = 255 * (1 - Math.abs(s) * 0.85) * band; data[k + 2] = (s < 0 ? 255 : 255 * (1 - s)) * band; data[k + 3] = 255
    }
    const t = new THREE.DataTexture(data, N, N); t.needsUpdate = true; t.magFilter = THREE.LinearFilter
    return t
  }, [charges])
  useEffect(() => () => texture.dispose(), [texture])
  const plane = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), [])
  const click = (x: number, y: number) => {
    if (tool === 'probe') setProbe([x, y])
    else if (tool === 'remove') setCharges((cs) => cs.filter((c) => Math.hypot(c.x - x, c.y - y) > 0.08))
    else setCharges((cs) => [...cs, { x, y, q: tool === 'add+' ? mag : -mag }])
  }
  const F = f.E * testQ * 1e-9
  const pairForce = charges.length === 2 ? coulomb(charges[0].q, charges[1].q, Math.hypot(charges[0].x - charges[1].x, charges[0].y - charges[1].y)) : null
  return (
    <SimLayout
      camera={{ position: [0, 0, 4.6], target: [0, 0, 0], enableRotate: false }}
      scene={<group>
        <mesh position={[0, 0, -0.01]} onClick={(e) => { e.stopPropagation(); click(e.point.x / SC, e.point.y / SC) }}><planeGeometry args={[2 * HALF * SC, 2 * HALF * SC]} />{showMap ? <meshBasicMaterial map={texture} /> : <meshBasicMaterial color='#ffffff' />}</mesh>
        {lines.map((pts, i) => pts.length > 1 && <Line key={i} points={pts.map(([x, y]) => [x * SC, y * SC, 0.005] as [number, number, number])} color='#0f172a' lineWidth={1.2} />)}
        {charges.map((c, i) => <ChargeMesh key={i} c={c} plane={plane} onMove={(x, y) => setCharges((cs) => cs.map((q, k) => (k === i ? { ...q, x, y } : q)))} />)}
        <mesh position={[probe[0] * SC, probe[1] * SC, 0.03]}><sphereGeometry args={[0.04, 12, 8]} /><meshStandardMaterial color='#16a34a' /></mesh>
        {f.E > 0 && <Line points={[[probe[0] * SC, probe[1] * SC, 0.03], [probe[0] * SC + (f.ex / f.E) * 0.35, probe[1] * SC + (f.ey / f.E) * 0.35, 0.03]]} color='#16a34a' lineWidth={3} />}
        <Label position={[probe[0] * SC, probe[1] * SC + 0.15, 0.05]} measure>E = {f.E.toExponential(2)} N/C</Label>
      </group>}
      controls={<div className='space-y-3'>
        <Segmented label='Click on the board to' value={tool} onChange={setTool} options={[{ value: 'probe', label: 'Probe' }, { value: 'add+', label: 'Add +' }, { value: 'add-', label: 'Add −' }, { value: 'remove', label: 'Remove' }]} />
        <Range label='New charge magnitude (µC)' value={mag} min={0.5} max={5} step={0.5} onChange={setMag} />
        <Range label='Test charge (nC)' value={testQ} min={-5} max={5} step={0.5} onChange={setTestQ} />
        <Toggle label='Field lines' checked={showLines} onChange={setShowLines} />
        <Toggle label='Potential map (red +, blue −) with equipotentials' checked={showMap} onChange={setShowMap} />
        <div className='grid grid-cols-2 gap-1'>{Object.entries(PRESETS).map(([k, pr]) => <Btn key={k} onClick={() => setCharges(pr.charges)}>{pr.name}</Btn>)}</div>
        <Btn tone='danger' onClick={() => setCharges([])}>Remove all charges</Btn>
        <Note>Drag the charges to move them. Field lines start on + charges and end on − charges.</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Probe position' value={`(${probe[0].toFixed(2)}, ${probe[1].toFixed(2)}) m`} />
        <Readout label='Field strength |E|' value={f.E} unit='N/C' strong />
        <Readout label='Field direction' value={((Math.atan2(f.ey, f.ex) * 180) / Math.PI)} unit='°' />
        <Readout label='Potential V' value={f.V} unit='V' strong />
        <Readout label='Force on test charge F = qE' value={F} unit='N' />
        <Readout label='Potential energy of test charge qV' value={f.V * testQ * 1e-9} unit='J' />
        {pairForce != null && <Readout label='Coulomb force between the two charges' value={pairForce} unit={pairForce > 0 ? 'N (repulsive)' : 'N (attractive)'} />}
        <Readout label='Charges on board' value={charges.length} digits={0} />
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>Field lines are closest together where the field is strongest, and never cross.</li><li>Equipotential lines cross field lines at right angles; no work is done moving along them.</li><li>Between parallel plates the field is nearly uniform.</li></ul>}
    />
  )
}

function ChargeMesh({ c, plane, onMove }: { c: Charge; plane: THREE.Plane; onMove: (x: number, y: number) => void }) {
  const drag = useDrag(plane, (p) => onMove(Math.max(-HALF, Math.min(HALF, p.x / SC)), Math.max(-HALF, Math.min(HALF, p.y / SC))))
  const r = 0.05 + Math.sqrt(Math.abs(c.q)) * 0.03
  return <group position={[c.x * SC, c.y * SC, 0.05]}>
    <mesh {...drag}><sphereGeometry args={[r, 20, 14]} /><meshStandardMaterial color={c.q > 0 ? '#dc2626' : '#2563eb'} /></mesh>
    <Label position={[0, r + 0.08, 0]} small>{c.q > 0 ? '+' : '−'}{Math.abs(c.q)} µC</Label>
  </group>
}
