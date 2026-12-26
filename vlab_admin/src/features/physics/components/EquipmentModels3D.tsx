/** Reusable procedural 3D models for university physics equipment (no flat images). */
import React from 'react'

export function ProceduralEquipment({ modelKey, selected = false }: { modelKey: string; selected?: boolean }) {
  const hi = selected ? '#be2126' : undefined

  if (modelKey === 'pendulum_stand' || modelKey === 'simple_pendulum') {
    return (
      <group>
        <mesh position={[0, 0.03, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.38, 0.06, 0.28]} />
          <meshStandardMaterial color="#334155" metalness={0.6} roughness={0.4} />
        </mesh>
        <mesh position={[-0.12, 0.45, 0]} castShadow>
          <cylinderGeometry args={[0.015, 0.015, 0.84, 16]} />
          <meshStandardMaterial color="#94a3b8" metalness={0.85} roughness={0.2} />
        </mesh>
        <mesh position={[0.02, 0.82, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.012, 0.012, 0.32, 12]} />
          <meshStandardMaterial color="#64748b" metalness={0.8} roughness={0.25} />
        </mesh>
        {modelKey === 'simple_pendulum' && (
          <group position={[0.14, 0.82, 0]}>
            <mesh position={[0, -0.25, 0]}>
              <cylinderGeometry args={[0.004, 0.004, 0.5, 8]} />
              <meshStandardMaterial color="#475569" />
            </mesh>
            <mesh position={[0, -0.52, 0]} castShadow>
              <sphereGeometry args={[0.055, 24, 24]} />
              <meshStandardMaterial color={hi || '#d97706'} metalness={0.85} roughness={0.18} />
            </mesh>
          </group>
        )}
      </group>
    )
  }

  if (modelKey === 'dc_power_supply' || modelKey === 'ac_dc_supply' || modelKey === 'oscilloscope' || modelKey === 'frequency_generator') {
    const body = modelKey === 'oscilloscope' ? '#e2e8f0' : '#f1f5f9'
    const screen = modelKey === 'oscilloscope' ? '#0f172a' : '#0B63CE'
    return (
      <group>
        <mesh position={[0, 0.14, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.42, 0.28, 0.3]} />
          <meshStandardMaterial color={hi || body} metalness={0.15} roughness={0.45} />
        </mesh>
        <mesh position={[-0.07, 0.16, 0.152]}>
          <boxGeometry args={[0.2, 0.12, 0.01]} />
          <meshStandardMaterial color={screen} emissive={screen} emissiveIntensity={0.4} />
        </mesh>
        <mesh position={[0.12, 0.17, 0.155]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.025, 0.025, 0.025, 16]} />
          <meshStandardMaterial color="#334155" metalness={0.5} roughness={0.4} />
        </mesh>
        <mesh position={[0.12, 0.09, 0.155]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.016, 0.016, 0.03, 12]} />
          <meshStandardMaterial color="#dc2626" />
        </mesh>
        <mesh position={[0.06, 0.09, 0.155]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.016, 0.016, 0.03, 12]} />
          <meshStandardMaterial color="#1e293b" />
        </mesh>
      </group>
    )
  }

  if (modelKey === 'ammeter' || modelKey === 'voltmeter' || modelKey === 'galvanometer' || modelKey === 'multimeter' || modelKey === 'pressure_gauge' || modelKey === 'sound_level_meter') {
    const face = modelKey === 'ammeter' ? '#eff6ff' : modelKey === 'voltmeter' ? '#fef3c7' : '#f8fafc'
    return (
      <group>
        <mesh position={[0, 0.11, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.24, 0.22, 0.16]} />
          <meshStandardMaterial color={hi || '#334155'} roughness={0.4} metalness={0.2} />
        </mesh>
        <mesh position={[0, 0.14, 0.082]}>
          <boxGeometry args={[0.18, 0.1, 0.008]} />
          <meshStandardMaterial color={face} />
        </mesh>
        <mesh position={[0, 0.12, 0.088]} rotation={[0, 0, 0.4]}>
          <boxGeometry args={[0.006, 0.065, 0.004]} />
          <meshStandardMaterial color="#dc2626" />
        </mesh>
      </group>
    )
  }

  if (modelKey === 'convex_lens' || modelKey === 'concave_lens' || modelKey === 'glass_prism' || modelKey === 'polarizer' || modelKey === 'analyzer') {
    return (
      <group>
        <mesh position={[0, 0.03, 0]} castShadow>
          <boxGeometry args={[0.18, 0.06, 0.14]} />
          <meshStandardMaterial color="#1e293b" metalness={0.5} roughness={0.4} />
        </mesh>
        <mesh position={[0, 0.16, 0]}>
          <cylinderGeometry args={[0.012, 0.012, 0.2, 12]} />
          <meshStandardMaterial color="#94a3b8" metalness={0.8} roughness={0.2} />
        </mesh>
        {modelKey === 'glass_prism' ? (
          <mesh position={[0, 0.34, 0]} castShadow>
            <cylinderGeometry args={[0.13, 0.13, 0.22, 3]} />
            <meshPhysicalMaterial color={hi || '#bae6fd'} transparent opacity={0.62} roughness={0.05} metalness={0.05} transmission={0.85} thickness={0.25} />
          </mesh>
        ) : (
          <mesh position={[0, 0.34, 0]} rotation={[0, Math.PI / 2, 0]} castShadow>
            <cylinderGeometry args={[0.14, 0.14, modelKey === 'concave_lens' ? 0.05 : 0.04, 32]} />
            <meshPhysicalMaterial color={hi || '#93c5fd'} transparent opacity={0.55} roughness={0.05} transmission={0.85} />
          </mesh>
        )}
      </group>
    )
  }

  if (modelKey === 'bar_magnet' || modelKey === 'horseshoe_magnet') {
    return (
      <group>
        <mesh position={[-0.12, 0.05, 0]} castShadow>
          <boxGeometry args={[0.24, 0.08, 0.1]} />
          <meshStandardMaterial color={hi || '#dc2626'} metalness={0.4} roughness={0.35} />
        </mesh>
        <mesh position={[0.12, 0.05, 0]} castShadow>
          <boxGeometry args={[0.24, 0.08, 0.1]} />
          <meshStandardMaterial color="#2563eb" metalness={0.4} roughness={0.35} />
        </mesh>
      </group>
    )
  }

  if (modelKey === 'solenoid' || modelKey === 'electromagnet' || modelKey === 'inductor' || modelKey === 'induction_coils') {
    return (
      <group>
        <mesh position={[0, 0.12, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.09, 0.09, 0.36, 24]} />
          <meshStandardMaterial color={hi || '#b45309'} metalness={0.85} roughness={0.28} />
        </mesh>
        <mesh position={[0, 0.02, 0]} receiveShadow>
          <boxGeometry args={[0.42, 0.04, 0.22]} />
          <meshStandardMaterial color="#475569" roughness={0.5} />
        </mesh>
      </group>
    )
  }

  if (modelKey === 'calorimeter' || modelKey === 'fluid_tank' || modelKey === 'gas_chamber' || modelKey === 'piston_cylinder') {
    return (
      <group>
        <mesh position={[0, 0.18, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.14, 0.14, 0.36, 28]} />
          <meshPhysicalMaterial
            color={modelKey === 'calorimeter' ? '#c2410c' : '#bae6fd'}
            transparent={modelKey !== 'calorimeter'}
            opacity={modelKey === 'calorimeter' ? 1 : 0.45}
            metalness={modelKey === 'calorimeter' ? 0.8 : 0.1}
            roughness={modelKey === 'calorimeter' ? 0.25 : 0.08}
          />
        </mesh>
        <mesh position={[0, 0.37, 0]}>
          <cylinderGeometry args={[0.145, 0.145, 0.03, 28]} />
          <meshStandardMaterial color={hi || '#334155'} metalness={0.6} roughness={0.3} />
        </mesh>
      </group>
    )
  }

  // Generic modular lab instrument block (breadboard, resistor, stopwatch, sensors, IC, etc.)
  const palette: Record<string, string> = {
    resistor: '#e2c799',
    breadboard: '#f8fafc',
    battery: '#0f172a',
    laser_source: '#1e293b',
    heating_plate: '#cbd5e1',
    weighing_balance: '#f1f5f9',
    logic_gate_board: '#0f766e',
    op_amp: '#1e293b',
    transistor: '#334155',
    optical_bench: '#cbd5e1',
    dynamics_track: '#cbd5e1',
  }
  return (
    <group>
      <mesh position={[0, 0.08, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.3, 0.14, 0.22]} />
        <meshStandardMaterial color={hi || palette[modelKey] || '#64748b'} metalness={0.3} roughness={0.45} />
      </mesh>
      <mesh position={[0, 0.16, 0]}>
        <boxGeometry args={[0.2, 0.025, 0.1]} />
        <meshStandardMaterial color="#0B63CE" emissive="#0B63CE" emissiveIntensity={0.2} />
      </mesh>
    </group>
  )
}
