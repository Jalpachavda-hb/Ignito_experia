/**
 * Reusable laboratory instruments for the physics simulations: digital meters, an oscilloscope, a liquid
 * thermometer, a compass needle and an observation table with CSV export. Every instrument only displays
 * values passed to it by the simulation; none generates readings of its own.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import * as THREE from 'three'
import { Html, Line } from '@react-three/drei'
import type { V3 } from '../engine/three'
import { Btn } from '../engine/ui'

/** Bench digital meter with an LCD face. */
export function Meter3D({ position, label, value, unit, digits = 3, color = '#facc15', rotation = [0, 0, 0] }: { position: V3; label: string; value: number | null | undefined; unit: string; digits?: number; color?: string; rotation?: V3 }) {
  const shown = value === null || value === undefined || !Number.isFinite(value) ? '----' : Math.abs(value) >= 1e5 || (Math.abs(value) < 1e-3 && value !== 0) ? value.toExponential(2) : value.toFixed(digits)
  return (
    <group position={position} rotation={rotation}>
      <mesh castShadow><boxGeometry args={[0.62, 0.42, 0.22]} /><meshStandardMaterial color='#1f2937' roughness={0.6} /></mesh>
      <mesh position={[0, 0.04, 0.112]}><planeGeometry args={[0.52, 0.2]} /><meshBasicMaterial color='#0b1d12' /></mesh>
      <Html position={[0, 0.04, 0.115]} center transform distanceFactor={1.15} zIndexRange={[15, 0]} style={{ pointerEvents: 'none' }}>
        <div style={{ width: 150, textAlign: 'right', fontFamily: 'ui-monospace, monospace', color, fontSize: 22, lineHeight: '24px' }}>{shown}<span style={{ fontSize: 12, marginLeft: 4 }}>{unit}</span></div>
      </Html>
      <Html position={[0, -0.14, 0.115]} center transform distanceFactor={1.15} zIndexRange={[15, 0]} style={{ pointerEvents: 'none' }}>
        <div style={{ color: '#e2e8f0', fontSize: 11, fontFamily: 'ui-sans-serif' }}>{label}</div>
      </Html>
    </group>
  )
}

export type Trace = { points: [number, number][]; color: string }
/**
 * Oscilloscope with a 10 × 8 division graticule. Traces are given in (time s, volts). The time base and
 * volts/div map the signal onto the screen; the part outside the screen is clipped, as on a real CRO.
 */
export function Scope3D({ position, traces, tDiv, vDiv, label, rotation = [0, 0, 0] }: { position: V3; traces: Trace[]; tDiv: number; vDiv: number | number[]; label?: string; rotation?: V3 }) {
  const W = 1.6, H = 1.28
  const grid = useMemo(() => {
    const g: V3[][] = []
    for (let i = 0; i <= 10; i++) g.push([[-W / 2 + (i * W) / 10, -H / 2, 0.001], [-W / 2 + (i * W) / 10, H / 2, 0.001]])
    for (let j = 0; j <= 8; j++) g.push([[-W / 2, -H / 2 + (j * H) / 8, 0.001], [W / 2, -H / 2 + (j * H) / 8, 0.001]])
    return g
  }, [])
  const lines = traces.map((tr, k) => {
    const vd = Array.isArray(vDiv) ? vDiv[k] ?? vDiv[0] : vDiv
    const pts: V3[] = []
    for (const [t, v] of tr.points) {
      const x = -W / 2 + (t / (10 * tDiv)) * W
      if (x < -W / 2 || x > W / 2) continue
      const y = Math.max(-H / 2, Math.min(H / 2, (v / (8 * vd)) * H))
      pts.push([x, y, 0.004])
    }
    return pts.length > 1 ? <Line key={k} points={pts} color={tr.color} lineWidth={2} /> : null
  })
  return (
    <group position={position} rotation={rotation}>
      <mesh position={[0.15, 0, -0.26]} castShadow><boxGeometry args={[W + 0.7, H + 0.4, 0.5]} /><meshStandardMaterial color='#cbd5e1' roughness={0.5} /></mesh>
      <mesh><planeGeometry args={[W, H]} /><meshBasicMaterial color='#052e16' /></mesh>
      {grid.map((g, i) => <Line key={i} points={g} color='#166534' lineWidth={i === 5 || i === 15 ? 1.4 : 0.6} />)}
      {lines}
      {[0, 1, 2].map((i) => <mesh key={i} position={[W / 2 + 0.3, 0.35 - i * 0.3, 0]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.07, 0.07, 0.06, 20]} /><meshStandardMaterial color='#334155' /></mesh>)}
      <Html position={[0, -H / 2 - 0.1, 0]} center transform distanceFactor={1.15} zIndexRange={[15, 0]} style={{ pointerEvents: 'none' }}>
        <div style={{ color: '#0f172a', fontSize: 11, fontFamily: 'ui-monospace, monospace', whiteSpace: 'nowrap' }}>{label ? `${label} · ` : ''}{fmtDiv(tDiv, 's')}/div · {(Array.isArray(vDiv) ? vDiv : [vDiv]).map((v) => fmtDiv(v, 'V')).join(', ')}/div</div>
      </Html>
    </group>
  )
}
function fmtDiv(v: number, u: string) {
  const a = Math.abs(v)
  if (a >= 1) return `${+v.toPrecision(3)} ${u}`
  if (a >= 1e-3) return `${+(v * 1e3).toPrecision(3)} m${u}`
  if (a >= 1e-6) return `${+(v * 1e6).toPrecision(3)} µ${u}`
  return `${+(v * 1e9).toPrecision(3)} n${u}`
}

/** Liquid-in-glass thermometer; the column height is linear in T between min and max. */
export function Thermometer3D({ position, T, min = -10, max = 110, height = 1.2, label = true }: { position: V3; T: number; min?: number; max?: number; height?: number; label?: boolean }) {
  const f = Math.max(0, Math.min(1, (T - min) / (max - min)))
  return (
    <group position={position}>
      <mesh position={[0, height / 2, 0]}><cylinderGeometry args={[0.03, 0.03, height, 12]} /><meshPhysicalMaterial color='#e0f2fe' transparent opacity={0.35} /></mesh>
      <mesh position={[0, 0, 0]}><sphereGeometry args={[0.045, 16, 12]} /><meshStandardMaterial color='#dc2626' /></mesh>
      <mesh position={[0, (f * height) / 2, 0]}><cylinderGeometry args={[0.012, 0.012, Math.max(0.001, f * height), 8]} /><meshStandardMaterial color='#dc2626' /></mesh>
      {label && <Html position={[0.12, f * height, 0]} center zIndexRange={[15, 0]} style={{ pointerEvents: 'none' }}><div className='rounded bg-white/90 px-1 text-[10px] font-medium text-slate-800 shadow-sm'>{T.toFixed(1)} °C</div></Html>}
    </group>
  )
}

/** Magnetic compass: the needle points along the resultant horizontal field (angle in degrees from north, toward east). */
export function Compass3D({ position, angleDeg, radius = 0.35, scale = true }: { position: V3; angleDeg: number; radius?: number; scale?: boolean }) {
  const a = (-angleDeg * Math.PI) / 180
  return (
    <group position={position}>
      <mesh rotation={[-Math.PI / 2, 0, 0]}><cylinderGeometry args={[radius, radius, 0.04, 48]} /><meshStandardMaterial color='#f8fafc' /></mesh>
      {scale && Array.from({ length: 36 }, (_, i) => { const t = (i * 10 * Math.PI) / 180; return <mesh key={i} position={[Math.sin(t) * radius * 0.9, 0.025, -Math.cos(t) * radius * 0.9]} rotation={[0, -t, 0]}><boxGeometry args={[0.006, 0.004, i % 9 === 0 ? 0.07 : 0.035]} /><meshBasicMaterial color='#334155' /></mesh> })}
      <group rotation={[0, a, 0]} position={[0, 0.04, 0]}>
        <mesh position={[0, 0, -radius * 0.4]} rotation={[-Math.PI / 2, 0, 0]}><coneGeometry args={[0.035, radius * 0.8, 12]} /><meshStandardMaterial color='#dc2626' /></mesh>
        <mesh position={[0, 0, radius * 0.4]} rotation={[Math.PI / 2, 0, 0]}><coneGeometry args={[0.035, radius * 0.8, 12]} /><meshStandardMaterial color='#1e3a8a' /></mesh>
        <mesh position={[0, 0, 0]} rotation={[0, 0, Math.PI / 2]}><boxGeometry args={[0.004, radius * 1.6, 0.004]} /><meshBasicMaterial color='#94a3b8' /></mesh>
      </group>
      <mesh position={[0, 0.06, 0]}><cylinderGeometry args={[0.02, 0.02, 0.03, 12]} /><meshStandardMaterial color='#475569' /></mesh>
    </group>
  )
}

/** Observation table: record rows from the simulation, review them and download a CSV file. */
export function useObservations<T extends Record<string, number | string>>() {
  const [rows, setRows] = useState<T[]>([])
  return { rows, add: (r: T) => setRows((x) => [...x, r].slice(-200)), clear: () => setRows([]), setRows }
}
export function ObsTable<T extends Record<string, number | string>>({ columns, rows, onClear, file = 'observations', extra }: { columns: { key: keyof T & string; label: string; digits?: number }[]; rows: T[]; onClear: () => void; file?: string; extra?: ReactNode }) {
  const csv = () => {
    const head = columns.map((c) => `"${c.label.replace(/"/g, '""')}"`).join(',')
    const body = rows.map((r) => columns.map((c) => { const v = r[c.key]; return typeof v === 'number' ? String(v) : `"${String(v).replace(/"/g, '""')}"` }).join(',')).join('\n')
    const url = URL.createObjectURL(new Blob([`${head}\n${body}\n`], { type: 'text/csv' }))
    const a = document.createElement('a'); a.href = url; a.download = `${file}.csv`; a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return (
    <div className='space-y-1'>
      <div className='flex items-center justify-between gap-2'>
        <span className='text-[11px] font-semibold text-slate-700'>Observation table ({rows.length})</span>
        <div className='flex gap-1'>{extra}<Btn onClick={csv} disabled={!rows.length}>CSV</Btn><Btn onClick={onClear} disabled={!rows.length}>Clear</Btn></div>
      </div>
      {rows.length > 0 && (
        <div className='max-h-40 overflow-auto rounded border border-slate-200'>
          <table className='w-full text-[10px]'>
            <thead className='sticky top-0 bg-slate-100'><tr><th className='px-1 text-left'>#</th>{columns.map((c) => <th key={c.key} className='px-1 text-right'>{c.label}</th>)}</tr></thead>
            <tbody>{rows.map((r, i) => <tr key={i} className='odd:bg-white even:bg-slate-50'><td className='px-1'>{i + 1}</td>{columns.map((c) => { const v = r[c.key]; return <td key={c.key} className='px-1 text-right font-mono'>{typeof v === 'number' ? (Math.abs(v) >= 1e5 || (Math.abs(v) < 1e-3 && v !== 0) ? v.toExponential(3) : v.toFixed(c.digits ?? 3)) : v}</td> })}</tr>)}</tbody>
          </table>
        </div>
      )}
    </div>
  )
}

/**
 * Screen whose texture is computed pixel by pixel. intensity(u, v) receives coordinates in [−1, 1] and returns
 * 0…1. Used for interference patterns. Redrawn only when `version` changes.
 */
export function PatternScreen({ position, rotation = [0, 0, 0], size, res = 200, intensity, color = [255, 255, 255], version, round = false }: { position: V3; rotation?: V3; size: number; res?: number; intensity: (u: number, v: number) => number; color?: [number, number, number]; version: string | number; round?: boolean }) {
  const { canvas, tex } = useMemo(() => {
    const c = document.createElement('canvas'); c.width = res; c.height = res
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace
    return { canvas: c, tex: t }
  }, [res])
  useEffect(() => {
    const ctx = canvas.getContext('2d'); if (!ctx) return
    const img = ctx.createImageData(res, res)
    for (let j = 0; j < res; j++) for (let i = 0; i < res; i++) {
      const u = (2 * (i + 0.5)) / res - 1, v = 1 - (2 * (j + 0.5)) / res
      const inside = !round || u * u + v * v <= 1
      const I = inside ? Math.max(0, Math.min(1, intensity(u, v))) : 0
      const k = 4 * (j * res + i)
      img.data[k] = color[0] * I; img.data[k + 1] = color[1] * I; img.data[k + 2] = color[2] * I; img.data[k + 3] = 255
    }
    ctx.putImageData(img, 0, 0)
    tex.needsUpdate = true
  }, [version, canvas, tex, res]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => tex.dispose(), [tex])
  return <mesh position={position} rotation={rotation}><planeGeometry args={[size, size]} /><meshBasicMaterial map={tex} toneMapped={false} /></mesh>
}
export const hexToRgb = (hex: string): [number, number, number] => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)]
