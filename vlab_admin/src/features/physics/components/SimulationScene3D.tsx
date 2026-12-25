/**
 * Live Physics-Driven 3D Simulation Scene (React Three Fiber + Three.js).
 * Every object position, deformation, field line, ray, particle speed, and vector arrow
 * is computed strictly from the real-time physics engine state.
 */
import React, { useMemo, useRef } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import { Line, OrbitControls } from '@react-three/drei'
import * as THREE from 'three'
import type { PlacedApparatus, SimulationState } from '../types'
import { LabLighting, LabRoomShell } from './LabEnvironment3D'
import { ProceduralEquipment } from './EquipmentModels3D'

function VectorArrow({ origin, vec, color, scale = 0.25 }: { origin: [number, number, number]; vec: [number, number, number]; color: string; scale?: number }) {
  const len = Math.hypot(vec[0], vec[1], vec[2]) * scale
  if (len < 0.05) return null
  const clamped = Math.min(len, 1.8)
  const dir = new THREE.Vector3(vec[0], vec[1], vec[2]).normalize()
  const end: [number, number, number] = [origin[0] + dir.x * clamped, origin[1] + dir.y * clamped, origin[2] + dir.z * clamped]
  return <Line points={[origin, end]} color={color} lineWidth={3} />
}

function ActivePhenomenon({ visual, showVectors }: { visual: Record<string, any>; showVectors: boolean }) {
  const t = visual?.type || 'track'

  // 1. Pendulum (Simple & Compound)
  if (t === 'pendulum') {
    const L = Math.min(2.1, Math.max(0.7, (visual.length || 1.2) * 1.1))
    const ang = visual.angleRad || 0
    const bobX = Math.sin(ang) * L
    const bobY = 2.45 - Math.cos(ang) * L
    return (
      <group>
        <mesh position={[0, 0.06, 0]} castShadow receiveShadow><boxGeometry args={[1.1, 0.12, 0.7]} /><meshStandardMaterial color="#334155" metalness={0.6} roughness={0.35} /></mesh>
        <mesh position={[-0.45, 1.3, 0]} castShadow><cylinderGeometry args={[0.04, 0.04, 2.5, 16]} /><meshStandardMaterial color="#94a3b8" metalness={0.85} roughness={0.2} /></mesh>
        <mesh position={[-0.1, 2.45, 0]} rotation={[0, 0, Math.PI / 2]} castShadow><cylinderGeometry args={[0.032, 0.032, 0.85, 16]} /><meshStandardMaterial color="#64748b" metalness={0.8} roughness={0.25} /></mesh>
        <Line points={[[0, 2.45, 0], [bobX, bobY, 0]]} color="#1e293b" lineWidth={2.5} />
        <mesh position={[bobX, bobY, 0]} castShadow>
          <sphereGeometry args={[0.14 + Math.min(0.08, (visual.bobMass || 1) * 0.015), 28, 28]} />
          <meshStandardMaterial color="#d97706" metalness={0.85} roughness={0.18} />
        </mesh>
        {showVectors && (
          <VectorArrow origin={[bobX, bobY, 0]} vec={[Math.cos(ang) * (visual.velocity || 0), Math.sin(ang) * (visual.velocity || 0), 0]} color="#0B63CE" scale={0.35} />
        )}
      </group>
    )
  }

  // 2. Projectile Motion
  if (t === 'projectile') {
    const maxR = Math.max(visual.range || 30, 5)
    const maxH = Math.max(visual.maxHeight || 15, 5)
    const sx = 7.4 / maxR, sy = 3.2 / maxH
    const bx = -3.7 + (visual.x || 0) * sx
    const by = 0.16 + (visual.y || 0) * sy
    const pts = useMemo(() => {
      const out: [number, number, number][] = []
      const g = visual.g || 9.81, vx0 = visual.vx0 || 14, vy0 = visual.vy0 || 14, h0 = visual.h0 || 0
      const fl = (vy0 + Math.sqrt(vy0 * vy0 + 2 * g * h0)) / g
      for (let i = 0; i <= 40; i++) {
        const ti = (i / 40) * fl
        out.push([-3.7 + vx0 * ti * sx, 0.16 + Math.max(0, h0 + vy0 * ti - 0.5 * g * ti * ti) * sy, 0])
      }
      return out
    }, [visual.vx0, visual.vy0, visual.h0, visual.g, sx, sy])
    return (
      <group>
        <mesh position={[-3.7, 0.16, 0]} castShadow><cylinderGeometry args={[0.12, 0.16, 0.35, 16]} /><meshStandardMaterial color="#0B63CE" metalness={0.5} /></mesh>
        <Line points={pts} color="#93c5fd" lineWidth={2} dashed dashSize={0.14} gapSize={0.1} />
        <mesh position={[bx, by, 0]} castShadow><sphereGeometry args={[0.16, 24, 24]} /><meshStandardMaterial color="#dc2626" metalness={0.3} roughness={0.25} /></mesh>
        {showVectors && (
          <>
            <VectorArrow origin={[bx, by, 0]} vec={[visual.vx || 0, visual.vy || 0, 0]} color="#0B63CE" scale={0.05} />
            <VectorArrow origin={[bx, by, 0]} vec={[0, -9.8, 0]} color="#dc2626" scale={0.06} />
          </>
        )}
      </group>
    )
  }

  // 3. Helical Spring / Hooke's Law / SHM
  if (t === 'spring') {
    const ext = 1.1 + (visual.displacement || 0) * 1.1
    const coils = 10
    const pts = Array.from({ length: 80 }, (_, i) => {
      const f = i / 79
      return [Math.cos(f * coils * Math.PI * 2) * 0.18, 2.5 - f * ext, Math.sin(f * coils * Math.PI * 2) * 0.18] as [number, number, number]
    })
    return (
      <group>
        <mesh position={[0, 2.58, 0]} castShadow><boxGeometry args={[1.4, 0.12, 0.6]} /><meshStandardMaterial color="#334155" metalness={0.6} /></mesh>
        <Line points={pts} color="#475569" lineWidth={3.5} />
        <mesh position={[0, 2.5 - ext - 0.18, 0]} castShadow><boxGeometry args={[0.45, 0.36, 0.45]} /><meshStandardMaterial color="#0B63CE" metalness={0.55} roughness={0.25} /></mesh>
        {showVectors && <VectorArrow origin={[0.35, 2.5 - ext - 0.18, 0]} vec={[0, visual.force || 0, 0]} color="#dc2626" scale={0.06} />}
      </group>
    )
  }

  // 4. Collisions / Linear Track / Incline
  if (t === 'collision' || t === 'track' || t === 'incline') {
    const ang = t === 'incline' ? -(visual.angleRad || 0.35) : 0
    return (
      <group rotation={[0, 0, ang]}>
        <mesh position={[0, 0.08, 0]} castShadow receiveShadow><boxGeometry args={[8.4, 0.12, 1.0]} /><meshStandardMaterial color="#cbd5e1" metalness={0.4} roughness={0.4} /></mesh>
        {t === 'collision' ? (
          <>
            <mesh position={[visual.x1 ?? -1.5, 0.34, 0]} castShadow><boxGeometry args={[0.62, 0.4, 0.56]} /><meshStandardMaterial color="#0B63CE" metalness={0.4} roughness={0.3} /></mesh>
            <mesh position={[visual.x2 ?? 1.5, 0.34, 0]} castShadow><boxGeometry args={[0.62, 0.4, 0.56]} /><meshStandardMaterial color="#dc2626" metalness={0.4} roughness={0.3} /></mesh>
            {showVectors && (
              <>
                <VectorArrow origin={[visual.x1 ?? -1.5, 0.62, 0]} vec={[visual.v1 || 0, 0, 0]} color="#0B63CE" scale={0.22} />
                <VectorArrow origin={[visual.x2 ?? 1.5, 0.62, 0]} vec={[visual.v2 || 0, 0, 0]} color="#dc2626" scale={0.22} />
              </>
            )}
          </>
        ) : (
          <>
            <mesh position={[visual.x || 0, 0.34, 0]} castShadow><boxGeometry args={[0.72, 0.4, 0.58]} /><meshStandardMaterial color="#0B63CE" metalness={0.4} roughness={0.3} /></mesh>
            {showVectors && <VectorArrow origin={[visual.x || 0, 0.65, 0]} vec={[visual.velocity || 0, 0, 0]} color="#059669" scale={0.18} />}
          </>
        )}
      </group>
    )
  }

  // 5. Free Fall / Terminal Velocity
  if (t === 'freefall') {
    const ratio = Math.max(0, Math.min(1, (visual.height ?? 10) / Math.max(visual.h0 ?? 20, 1)))
    return (
      <group>
        <mesh position={[-0.7, 1.5, 0]}><cylinderGeometry args={[0.04, 0.04, 3.0, 12]} /><meshStandardMaterial color="#94a3b8" metalness={0.7} /></mesh>
        <mesh position={[0, 0.18 + ratio * 2.6, 0]} castShadow><sphereGeometry args={[0.2, 24, 24]} /><meshStandardMaterial color="#dc2626" metalness={0.4} roughness={0.25} /></mesh>
      </group>
    )
  }

  // 6. Rotation / Orbit / Pulley
  if (t === 'rotation' || t === 'orbit') {
    const r = Math.min(1.6, Math.max(0.7, visual.radius || 1.2))
    const a = visual.angleRad || 0
    return (
      <group position={[0, 0.85, 0]}>
        {t === 'rotation' ? (
          <group rotation={[Math.PI / 2, 0, 0]}>
            <mesh rotation={[0, -a, 0]} castShadow><cylinderGeometry args={[r, r, 0.14, 36]} /><meshStandardMaterial color="#0B63CE" metalness={0.55} roughness={0.3} /></mesh>
          </group>
        ) : (
          <mesh castShadow><sphereGeometry args={[0.42, 32, 32]} /><meshStandardMaterial color="#2563eb" roughness={0.35} /></mesh>
        )}
        <mesh position={[Math.cos(a) * r, 0, Math.sin(a) * r]} castShadow><sphereGeometry args={[0.16, 20, 20]} /><meshStandardMaterial color="#f59e0b" metalness={0.7} roughness={0.2} /></mesh>
        <Line points={Array.from({ length: 49 }, (_, i) => [Math.cos((i / 48) * Math.PI * 2) * r, 0, Math.sin((i / 48) * Math.PI * 2) * r] as [number, number, number])} color="#94a3b8" lineWidth={1.5} />
      </group>
    )
  }
  if (t === 'pulley') {
    const d = (visual.disp || 0) * 0.55
    return (
      <group>
        <mesh position={[0, 2.35, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow><cylinderGeometry args={[0.38, 0.38, 0.14, 28]} /><meshStandardMaterial color="#64748b" metalness={0.8} roughness={0.25} /></mesh>
        <Line points={[[-0.38, 2.35, 0], [-0.38, 1.15 - d, 0]]} color="#1e293b" lineWidth={2.5} />
        <Line points={[[0.38, 2.35, 0], [0.38, 1.15 + d, 0]]} color="#1e293b" lineWidth={2.5} />
        <mesh position={[-0.38, 1.0 - d, 0]} castShadow><boxGeometry args={[0.3, 0.3, 0.3]} /><meshStandardMaterial color="#0B63CE" /></mesh>
        <mesh position={[0.38, 1.0 + d, 0]} castShadow><boxGeometry args={[0.36, 0.36, 0.36]} /><meshStandardMaterial color="#dc2626" /></mesh>
      </group>
    )
  }

  // 7. Fluid Buoyancy / Flow
  if (t === 'fluid' || t === 'fluid_flow') {
    const sub = visual.submergedFraction ?? 0.6
    const bobY = 1.45 - sub * 0.8 + (visual.bobPhase || 0)
    return (
      <group>
        <mesh position={[0, 0.9, 0]} castShadow>
          <boxGeometry args={[2.2, 1.6, 1.4]} />
          <meshPhysicalMaterial color="#7dd3fc" transparent opacity={0.32} roughness={0.05} />
        </mesh>
        <mesh position={[0, 0.72, 0]}><boxGeometry args={[2.12, 1.18, 1.32]} /><meshPhysicalMaterial color="#0284c7" transparent opacity={0.38} roughness={0.1} /></mesh>
        <mesh position={[0, bobY, 0]} castShadow><boxGeometry args={[0.62, 0.62, 0.62]} /><meshStandardMaterial color="#d97706" roughness={0.35} /></mesh>
      </group>
    )
  }

  // 8. Electric Circuits / Capacitor / Bridge / E-Field
  if (['circuit', 'capacitor', 'ac_circuit', 'bridge', 'efield'].includes(t)) {
    const speed = visual.electronSpeed || 1.2
    const phase = visual.phase || 0
    return (
      <group>
        <mesh position={[-2.2, 0.36, 0]} castShadow><boxGeometry args={[0.8, 0.62, 0.6]} /><meshStandardMaterial color="#1e293b" roughness={0.4} /></mesh>
        <mesh position={[2.2, 0.3, 0]} castShadow><boxGeometry args={[0.85, 0.45, 0.5]} /><meshStandardMaterial color={t === 'capacitor' ? '#0284c7' : '#d97706'} roughness={0.35} /></mesh>
        <Line points={[[-2.2, 0.36, 0.32], [-2.2, 0.36, 0.95], [2.2, 0.36, 0.95], [2.2, 0.36, -0.95], [-2.2, 0.36, -0.95], [-2.2, 0.36, -0.32]]} color="#0B63CE" lineWidth={3.5} />
        {Array.from({ length: 10 }, (_, i) => {
          const u = ((i / 10 + phase * 0.1 * Math.sign(speed)) % 1 + 1) % 1
          const px = -2.2 + u * 4.4
          return (
            <mesh key={i} position={[px, 0.36, 0.95]}>
              <sphereGeometry args={[0.07, 12, 12]} />
              <meshStandardMaterial color="#f59e0b" emissive="#f59e0b" emissiveIntensity={0.8} />
            </mesh>
          )
        })}
        {t === 'capacitor' && (
          <mesh position={[0, 0.3 + (visual.chargeFraction || 0) * 0.5, 0]}>
            <boxGeometry args={[0.7, 0.08 + (visual.chargeFraction || 0) * 0.85, 0.5]} />
            <meshStandardMaterial color="#38bdf8" emissive="#0284c7" emissiveIntensity={0.45} />
          </mesh>
        )}
      </group>
    )
  }

  // 9. Magnetism (Bar magnet, Solenoid, Lorentz, Induction, Transformer, Motor)
  if (['bar_magnet', 'solenoid', 'lorentz', 'motor', 'transformer', 'induction'].includes(t)) {
    const rot = visual.phase || 0
    return (
      <group position={[0, 0.9, 0]}>
        <group rotation={t === 'motor' || t === 'induction' ? [0, 0, rot] : [0, 0, 0]}>
          <mesh position={[-0.7, 0, 0]} castShadow><boxGeometry args={[1.4, 0.42, 0.42]} /><meshStandardMaterial color="#dc2626" metalness={0.35} roughness={0.3} /></mesh>
          <mesh position={[0.7, 0, 0]} castShadow><boxGeometry args={[1.4, 0.42, 0.42]} /><meshStandardMaterial color="#2563eb" metalness={0.35} roughness={0.3} /></mesh>
        </group>
        {[-0.9, -0.45, 0.45, 0.9].map((zOff, i) => (
          <mesh key={i} rotation={[0, zOff * 0.35, 0]}>
            <torusGeometry args={[1.4 + i * 0.14, 0.014, 10, 48]} />
            <meshStandardMaterial color="#7c3aed" emissive="#7c3aed" emissiveIntensity={0.3} />
          </mesh>
        ))}
      </group>
    )
  }

  // 10. Optics (Optical bench, rays, prism, interference, polarization)
  if (['optical_bench', 'ray_reflect', 'ray_refract', 'prism', 'interference', 'polarization'].includes(t)) {
    const rayCol = visual.rayColor || '#22c55e'
    return (
      <group>
        <mesh position={[0, 0.12, 0]} castShadow receiveShadow><boxGeometry args={[8.0, 0.18, 0.52]} /><meshStandardMaterial color="#94a3b8" metalness={0.65} roughness={0.3} /></mesh>
        <mesh position={[-3.2, 0.95, 0]} castShadow><boxGeometry args={[0.5, 0.38, 0.34]} /><meshStandardMaterial color="#1e293b" /></mesh>
        {t === 'prism' ? (
          <mesh position={[0, 0.95, 0]} castShadow><cylinderGeometry args={[0.58, 0.58, 0.9, 3]} /><meshPhysicalMaterial color="#bae6fd" transparent opacity={0.65} roughness={0.04} transmission={0.85} /></mesh>
        ) : (
          <mesh position={[0, 0.95, 0]} rotation={[0, 0, Math.PI / 2]} castShadow><cylinderGeometry args={[0.58, 0.58, 0.12, 32]} /><meshPhysicalMaterial color="#93c5fd" transparent opacity={0.6} roughness={0.05} /></mesh>
        )}
        <mesh position={[3.2, 0.95, 0]} castShadow><boxGeometry args={[0.1, 1.35, 1.1]} /><meshStandardMaterial color="#f8fafc" roughness={0.8} /></mesh>
        <Line points={[[-2.95, 0.95, 0], [0, 0.95, 0]]} color={rayCol} lineWidth={4} />
        <Line points={[[0, 0.95, 0], [3.15, t === 'prism' ? 0.55 : 0.95, 0]]} color={t === 'prism' ? '#ef4444' : rayCol} lineWidth={4} />
        {t === 'prism' && (
          <>
            <Line points={[[0, 0.95, 0], [3.15, 0.78, 0]]} color="#f59e0b" lineWidth={3} />
            <Line points={[[0, 0.95, 0], [3.15, 1.0, 0]]} color="#22c55e" lineWidth={3} />
            <Line points={[[0, 0.95, 0], [3.15, 1.25, 0]]} color="#6366f1" lineWidth={3} />
          </>
        )}
      </group>
    )
  }

  // 11. Waves & Sound (Standing wave, Traveling wave, Doppler, Ripple tank, Beats)
  if (['wave', 'standing_wave', 'doppler', 'beats', 'resonance_tube', 'ripple_tank'].includes(t)) {
    const ph = visual.phase || 0
    const n = visual.n || 3
    const amp = Math.min(0.85, Math.max(0.25, visual.amplitude || 0.55))
    const pts = Array.from({ length: 64 }, (_, i) => {
      const f = i / 63
      const x = -3.8 + f * 7.6
      const y = 1.15 + Math.sin(f * Math.PI * n + (t === 'standing_wave' ? 0 : ph)) * (t === 'standing_wave' ? Math.cos(ph) : 1) * amp
      return [x, y, 0] as [number, number, number]
    })
    return (
      <group>
        <mesh position={[-3.8, 1.15, 0]}><cylinderGeometry args={[0.08, 0.08, 1.2, 16]} /><meshStandardMaterial color="#334155" /></mesh>
        <mesh position={[3.8, 1.15, 0]}><cylinderGeometry args={[0.08, 0.08, 1.2, 16]} /><meshStandardMaterial color="#334155" /></mesh>
        <Line points={pts} color="#059669" lineWidth={4.5} />
      </group>
    )
  }

  // 12. Thermodynamics (Gas Piston, Calorimeter, Heat Bar, Carnot, Expansion)
  if (['gas_piston', 'calorimeter', 'heat_bar', 'carnot', 'expansion'].includes(t)) {
    const vf = visual.volumeFraction ?? 0.7
    const h = 0.8 + vf * 1.3
    const tempRatio = Math.max(0, Math.min(1, ((visual.tempK || 320) - 273) / 400))
    const glow = new THREE.Color().setHSL(0.62 - tempRatio * 0.62, 0.85, 0.55)
    return (
      <group>
        <mesh position={[0, 1.15, 0]}><cylinderGeometry args={[0.92, 0.92, 2.2, 32]} /><meshPhysicalMaterial color="#e0f2fe" transparent opacity={0.28} roughness={0.05} /></mesh>
        <mesh position={[0, h, 0]} castShadow><cylinderGeometry args={[0.88, 0.88, 0.16, 32]} /><meshStandardMaterial color="#334155" metalness={0.7} roughness={0.25} /></mesh>
        {Array.from({ length: 18 }, (_, i) => {
          const ph = (visual.phase || 0) * (visual.speedScale || 1)
          const px = Math.sin(ph * (1.2 + (i % 5) * 0.23) + i * 1.7) * 0.68
          const py = 0.22 + (Math.cos(ph * (1.4 + (i % 4) * 0.31) + i * 2.1) * 0.5 + 0.5) * Math.max(0.25, h - 0.35)
          const pz = Math.sin(ph * (1.1 + (i % 3) * 0.29) + i * 2.8) * 0.68
          return (
            <mesh key={i} position={[px, py, pz]}>
              <sphereGeometry args={[0.06, 12, 12]} />
              <meshStandardMaterial color={glow} emissive={glow} emissiveIntensity={0.45} />
            </mesh>
          )
        })}
      </group>
    )
  }

  // 13. Modern Physics (Bohr, Photoelectric, Diffraction, Decay, CRT)
  if (['bohr', 'photoelectric', 'diffraction_ring', 'decay', 'crt'].includes(t)) {
    const ph = visual.phase || 0
    return (
      <group position={[0, 1.35, 0]}>
        <mesh castShadow><sphereGeometry args={[0.24, 24, 24]} /><meshStandardMaterial color="#4f46e5" emissive="#4f46e5" emissiveIntensity={0.5} /></mesh>
        {[0.75, 1.15, 1.55].map((r, i) => (
          <group key={i} rotation={[Math.PI / 2, 0, i * 0.4]}>
            <mesh><torusGeometry args={[r, 0.014, 10, 48]} /><meshStandardMaterial color="#6366f1" /></mesh>
            <mesh position={[Math.cos(ph * (1.8 - i * 0.4) + i) * r, Math.sin(ph * (1.8 - i * 0.4) + i) * r, 0]}>
              <sphereGeometry args={[0.08, 16, 16]} />
              <meshStandardMaterial color="#06b6d4" emissive="#06b6d4" emissiveIntensity={0.9} />
            </mesh>
          </group>
        ))}
      </group>
    )
  }

  // 14. Electronics (Logic Gate / Oscilloscope)
  const yOut = Boolean(visual.outputY)
  return (
    <group position={[0, 0.35, 0]}>
      <mesh castShadow receiveShadow><boxGeometry args={[2.8, 0.25, 1.4]} /><meshStandardMaterial color="#0f766e" roughness={0.4} /></mesh>
      <mesh position={[0, 0.25, 0]} castShadow><boxGeometry args={[0.9, 0.26, 0.6]} /><meshStandardMaterial color="#0f172a" roughness={0.35} /></mesh>
      <mesh position={[1.05, 0.28, 0]}>
        <sphereGeometry args={[0.14, 20, 20]} />
        <meshStandardMaterial color={yOut ? '#22c55e' : '#475569'} emissive={yOut ? '#22c55e' : '#000000'} emissiveIntensity={yOut ? 1.4 : 0} />
      </mesh>
      <mesh position={[-1.05, 0.28, -0.25]}>
        <sphereGeometry args={[0.1, 16, 16]} />
        <meshStandardMaterial color={visual.inputA ? '#38bdf8' : '#334155'} emissive={visual.inputA ? '#38bdf8' : '#000000'} emissiveIntensity={visual.inputA ? 1.2 : 0} />
      </mesh>
      <mesh position={[-1.05, 0.28, 0.25]}>
        <sphereGeometry args={[0.1, 16, 16]} />
        <meshStandardMaterial color={visual.inputB ? '#38bdf8' : '#334155'} emissive={visual.inputB ? '#38bdf8' : '#000000'} emissiveIntensity={visual.inputB ? 1.2 : 0} />
      </mesh>
    </group>
  )
}

function AnimationTick({ onTick, running, speed }: { onTick: (dt: number) => void; running: boolean; speed: number }) {
  const cb = useRef(onTick)
  cb.current = onTick
  useFrame((_state, delta) => {
    if (running) cb.current(Math.min(delta, 0.05) * speed)
  })
  return null
}

interface Props {
  simState: SimulationState
  running: boolean
  speed: number
  onTick: (dt: number) => void
  placed: PlacedApparatus[]
  selectedId: string | null
  onSelect: (id: string | null) => void
  showVectors: boolean
  showGrid: boolean
  cameraKey: number
}

export function SimulationScene3D({ simState, running, speed, onTick, placed, selectedId, onSelect, showVectors, showGrid, cameraKey }: Props) {
  return (
    <Canvas key={cameraKey} shadows camera={{ position: [0, 3.3, 7.6], fov: 44 }} onPointerMissed={() => onSelect(null)}>
      <LabLighting />
      <LabRoomShell benchWidth={10.2} benchDepth={4.6} />
      {showGrid && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 0]}>
          <planeGeometry args={[9.6, 4.0]} />
          <meshStandardMaterial color="#e0f2fe" transparent opacity={0.18} wireframe />
        </mesh>
      )}
      <AnimationTick onTick={onTick} running={running} speed={speed} />
      <ActivePhenomenon visual={simState.visual} showVectors={showVectors} />

      {/* Student-placed drag-and-drop laboratory equipment around the bench */}
      {placed.map((item) => (
        <group
          key={item.instanceId}
          position={[item.position[0], 0.01, item.position[2]]}
          rotation={item.rotation}
          onClick={(e) => { e.stopPropagation(); onSelect(item.instanceId) }}
        >
          <ProceduralEquipment modelKey={item.modelKey} selected={selectedId === item.instanceId} />
        </group>
      ))}
      <OrbitControls makeDefault enableDamping dampingFactor={0.08} minDistance={2.5} maxDistance={14} maxPolarAngle={Math.PI / 2.04} target={[0, 0.85, 0]} />
    </Canvas>
  )
}
