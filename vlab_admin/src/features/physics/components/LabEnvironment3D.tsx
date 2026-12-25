/** Bright university-level 3D Physics Laboratory Room + Interactive 8-Branch Workstation Hall. */
import React, { useState } from 'react'
import { Canvas } from '@react-three/fiber'
import { ContactShadows, Grid, Html, OrbitControls } from '@react-three/drei'
import type { PhysicsCategory } from '../types'

export function LabRoomShell({ benchWidth = 10, benchDepth = 4.4 }: { benchWidth?: number; benchDepth?: number }) {
  return (
    <group>
      {/* Tiled scientific laboratory floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -1.25, 0]} receiveShadow>
        <planeGeometry args={[28, 22]} />
        <meshStandardMaterial color="#e8edf3" roughness={0.85} metalness={0.05} />
      </mesh>
      <Grid position={[0, -1.24, 0]} args={[28, 22]} cellSize={1} cellThickness={0.5} cellColor="#cbd5e1" sectionSize={4} sectionThickness={1} sectionColor="#94a3b8" fadeDistance={22} />

      {/* Back laboratory wall */}
      <mesh position={[0, 3.2, -6.5]} receiveShadow>
        <boxGeometry args={[28, 9, 0.25]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.9} />
      </mesh>
      {/* Blue scientific accent stripe */}
      <mesh position={[0, 0.85, -6.36]}>
        <boxGeometry args={[28, 0.14, 0.04]} />
        <meshStandardMaterial color="#0B63CE" roughness={0.4} />
      </mesh>
      {/* Side walls */}
      <mesh position={[-13.8, 3.2, 0]} rotation={[0, Math.PI / 2, 0]} receiveShadow>
        <planeGeometry args={[22, 9]} />
        <meshStandardMaterial color="#f1f5f9" roughness={0.92} />
      </mesh>
      <mesh position={[13.8, 3.2, 0]} rotation={[0, -Math.PI / 2, 0]} receiveShadow>
        <planeGeometry args={[22, 9]} />
        <meshStandardMaterial color="#f1f5f9" roughness={0.92} />
      </mesh>

      {/* Wall equipment shelves */}
      {[-4.2, 0, 4.2].map((sx, i) => (
        <group key={i} position={[sx, 2.35, -6.0]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[3.1, 0.09, 0.55]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.25} roughness={0.5} />
          </mesh>
          <mesh position={[-0.9, 0.22, 0]} castShadow>
            <cylinderGeometry args={[0.11, 0.11, 0.35, 16]} />
            <meshStandardMaterial color="#94a3b8" metalness={0.7} roughness={0.25} />
          </mesh>
          <mesh position={[0, 0.2, 0]} castShadow>
            <boxGeometry args={[0.42, 0.3, 0.28]} />
            <meshStandardMaterial color={i === 1 ? '#0B63CE' : '#475569'} roughness={0.4} />
          </mesh>
          <mesh position={[0.9, 0.2, 0]} castShadow>
            <cylinderGeometry args={[0.13, 0.13, 0.3, 3]} />
            <meshPhysicalMaterial color="#bae6fd" transparent opacity={0.65} roughness={0.05} />
          </mesh>
        </group>
      ))}

      {/* Main phenolic scientific workbench */}
      <mesh position={[0, -0.06, 0]} castShadow receiveShadow>
        <boxGeometry args={[benchWidth, 0.12, benchDepth]} />
        <meshStandardMaterial color="#e2e8f0" roughness={0.48} metalness={0.1} />
      </mesh>
      <mesh position={[0, -0.14, 0]}>
        <boxGeometry args={[benchWidth - 0.1, 0.06, benchDepth - 0.1]} />
        <meshStandardMaterial color="#0B63CE" roughness={0.45} metalness={0.2} />
      </mesh>
      {/* Steel bench legs */}
      {[[-benchWidth / 2 + 0.45, -benchDepth / 2 + 0.4], [benchWidth / 2 - 0.45, -benchDepth / 2 + 0.4], [-benchWidth / 2 + 0.45, benchDepth / 2 - 0.4], [benchWidth / 2 - 0.45, benchDepth / 2 - 0.4]].map(([lx, lz], i) => (
        <mesh key={i} position={[lx, -0.7, lz]} castShadow>
          <boxGeometry args={[0.14, 1.15, 0.14]} />
          <meshStandardMaterial color="#475569" metalness={0.65} roughness={0.35} />
        </mesh>
      ))}
    </group>
  )
}

export function LabLighting() {
  return (
    <>
      <color attach="background" args={['#f1f5f9']} />
      <fog attach="fog" args={['#f1f5f9', 16, 36]} />
      <hemisphereLight args={['#ffffff', '#cbd5e1', 0.95]} />
      <directionalLight
        position={[6, 10, 7]}
        intensity={1.35}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-10}
        shadow-camera-right={10}
        shadow-camera-top={8}
        shadow-camera-bottom={-6}
      />
      <directionalLight position={[-6, 6, -4]} intensity={0.45} color="#dbeafe" />
      <ContactShadows position={[0, -0.001, 0]} opacity={0.28} scale={14} blur={2} far={4} />
    </>
  )
}

/** Interactive 3D Physics Hall showing every branch workstation on the Home screen. */
export function MainPhysicsHall3D({ categories, onSelectBranch }: { categories: PhysicsCategory[]; onSelectBranch: (id: string) => void }) {
  const [hovered, setHovered] = useState<string | null>(null)
  const positions: [number, number, number][] = [
    [-4.8, 0, -1.7], [-1.6, 0, -1.7], [1.6, 0, -1.7], [4.8, 0, -1.7],
    [-4.8, 0, 1.9], [-1.6, 0, 1.9], [1.6, 0, 1.9], [4.8, 0, 1.9],
    [-1.6, 0, 5.5], [1.6, 0, 5.5],
  ]

  return (
    <div className="relative h-[460px] w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 shadow-sm">
      <Canvas shadows camera={{ position: [0, 5.2, 9.8], fov: 44 }}>
        <LabLighting />
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} receiveShadow>
          <planeGeometry args={[28, 22]} />
          <meshStandardMaterial color="#e8edf3" roughness={0.85} />
        </mesh>
        <Grid position={[0, -0.01, 0]} args={[28, 22]} cellSize={1} cellColor="#cbd5e1" sectionSize={4} sectionColor="#94a3b8" fadeDistance={22} />
        <mesh position={[0, 3.2, -5.8]} receiveShadow>
          <boxGeometry args={[28, 7, 0.25]} />
          <meshStandardMaterial color="#ffffff" roughness={0.92} />
        </mesh>
        <mesh position={[0, 1.1, -5.66]}>
          <boxGeometry args={[28, 0.14, 0.05]} />
          <meshStandardMaterial color="#0B63CE" />
        </mesh>

        {categories.slice(0, 10).map((cat, idx) => {
          const pos = positions[idx] || [0, 0, 0]
          const isHov = hovered === cat.id
          return (
            <group
              key={cat.id}
              position={pos}
              onClick={() => onSelectBranch(cat.id)}
              onPointerOver={() => { setHovered(cat.id); document.body.style.cursor = 'pointer' }}
              onPointerOut={() => { setHovered(null); document.body.style.cursor = 'auto' }}
            >
              {/* Bench table */}
              <mesh position={[0, 0.72, 0]} castShadow receiveShadow>
                <boxGeometry args={[2.5, 0.1, 1.4]} />
                <meshStandardMaterial color={isHov ? '#dbeafe' : '#f8fafc'} roughness={0.45} />
              </mesh>
              <mesh position={[0, 0.65, 0]}>
                <boxGeometry args={[2.46, 0.06, 1.36]} />
                <meshStandardMaterial color={cat.accentColor || '#0B63CE'} />
              </mesh>
              {[[-1.1, -0.55], [1.1, -0.55], [-1.1, 0.55], [1.1, 0.55]].map(([lx, lz], i) => (
                <mesh key={i} position={[lx, 0.34, lz]} castShadow>
                  <boxGeometry args={[0.09, 0.68, 0.09]} />
                  <meshStandardMaterial color="#475569" metalness={0.6} roughness={0.35} />
                </mesh>
              ))}

              {/* Signature branch 3D apparatus */}
              <group position={[0, 0.82, 0]}>
                {cat.id === 'mechanics' && (
                  <group>
                    <mesh position={[0, 0.68, 0]}><boxGeometry args={[0.7, 0.05, 0.1]} /><meshStandardMaterial color="#334155" /></mesh>
                    <mesh position={[-0.32, 0.34, 0]}><cylinderGeometry args={[0.02, 0.02, 0.7, 12]} /><meshStandardMaterial color="#94a3b8" metalness={0.8} /></mesh>
                    <mesh position={[0.1, 0.16, 0]} castShadow><sphereGeometry args={[0.11, 20, 20]} /><meshStandardMaterial color="#d97706" metalness={0.85} roughness={0.2} /></mesh>
                    <mesh position={[0.1, 0.42, 0]}><cylinderGeometry args={[0.008, 0.008, 0.52, 8]} /><meshStandardMaterial color="#475569" /></mesh>
                  </group>
                )}
                {cat.id === 'electricity' && (
                  <group>
                    <mesh position={[-0.5, 0.18, 0]} castShadow><boxGeometry args={[0.45, 0.32, 0.3]} /><meshStandardMaterial color="#f59e0b" roughness={0.4} /></mesh>
                    <mesh position={[0.35, 0.15, 0]} castShadow><boxGeometry args={[0.5, 0.25, 0.35]} /><meshStandardMaterial color="#1e293b" /></mesh>
                  </group>
                )}
                {cat.id === 'magnetism' && (
                  <group>
                    <mesh position={[-0.25, 0.12, 0]} castShadow><boxGeometry args={[0.5, 0.18, 0.2]} /><meshStandardMaterial color="#dc2626" /></mesh>
                    <mesh position={[0.25, 0.12, 0]} castShadow><boxGeometry args={[0.5, 0.18, 0.2]} /><meshStandardMaterial color="#2563eb" /></mesh>
                  </group>
                )}
                {cat.id === 'optics' && (
                  <group>
                    <mesh position={[0, 0.06, 0]}><boxGeometry args={[1.6, 0.08, 0.18]} /><meshStandardMaterial color="#64748b" metalness={0.7} /></mesh>
                    <mesh position={[0, 0.32, 0]} castShadow><cylinderGeometry args={[0.2, 0.2, 0.36, 3]} /><meshPhysicalMaterial color="#7dd3fc" transparent opacity={0.7} roughness={0.05} /></mesh>
                  </group>
                )}
                {cat.id === 'waves' && (
                  <group>
                    <mesh position={[0, 0.22, 0]} castShadow><boxGeometry args={[1.3, 0.14, 0.7]} /><meshPhysicalMaterial color="#34d399" transparent opacity={0.55} roughness={0.1} /></mesh>
                  </group>
                )}
                {cat.id === 'thermodynamics' && (
                  <group>
                    <mesh position={[0, 0.3, 0]} castShadow><cylinderGeometry args={[0.26, 0.26, 0.56, 24]} /><meshPhysicalMaterial color="#fca5a5" transparent opacity={0.55} /></mesh>
                    <mesh position={[0, 0.45, 0]}><cylinderGeometry args={[0.24, 0.24, 0.08, 24]} /><meshStandardMaterial color="#334155" metalness={0.7} /></mesh>
                  </group>
                )}
                {cat.id === 'modern' && (
                  <group position={[0, 0.35, 0]}>
                    <mesh castShadow><sphereGeometry args={[0.1, 20, 20]} /><meshStandardMaterial color="#4f46e5" emissive="#4f46e5" emissiveIntensity={0.4} /></mesh>
                    <mesh rotation={[Math.PI / 3, 0, 0]}><torusGeometry args={[0.32, 0.015, 10, 40]} /><meshStandardMaterial color="#818cf8" /></mesh>
                    <mesh rotation={[-Math.PI / 3, 0, Math.PI / 4]}><torusGeometry args={[0.32, 0.015, 10, 40]} /><meshStandardMaterial color="#06b6d4" /></mesh>
                  </group>
                )}
                {cat.id === 'electronics' && (
                  <group>
                    <mesh position={[0, 0.08, 0]} castShadow><boxGeometry args={[1.2, 0.1, 0.7]} /><meshStandardMaterial color="#0f766e" roughness={0.4} /></mesh>
                    <mesh position={[0, 0.18, 0]} castShadow><boxGeometry args={[0.38, 0.1, 0.22]} /><meshStandardMaterial color="#0f172a" /></mesh>
                  </group>
                )}
              </group>

              <Html position={[0, 1.85, 0]} center distanceFactor={11} zIndexRange={[10, 0]}>
                <button
                  type="button"
                  onClick={() => onSelectBranch(cat.id)}
                  className={`whitespace-nowrap rounded-lg border px-2.5 py-1 text-[11px] font-semibold shadow-sm transition ${
                    isHov ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card/95 text-foreground hover:border-primary/50'
                  }`}
                >
                  {cat.name} · {cat.experimentCount}
                </button>
              </Html>
            </group>
          )
        })}
        <OrbitControls makeDefault enableDamping dampingFactor={0.08} minDistance={4} maxDistance={16} maxPolarAngle={Math.PI / 2.08} target={[0, 0.9, 0]} />
      </Canvas>
      <div className="pointer-events-none absolute bottom-3 left-3 rounded-lg bg-white/90 px-3 py-1.5 text-[11px] font-medium text-slate-600 shadow-sm">
        Drag to orbit · Scroll to zoom · Click any 3D workstation to enter
      </div>
    </div>
  )
}
