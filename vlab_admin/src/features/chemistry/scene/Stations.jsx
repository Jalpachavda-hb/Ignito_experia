import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { contentsMass } from '@chemistry/engine/SimulationEngine.js'
import { STATION_AT, RACK, BENCH } from './layout'
import { casing, casingBlue, darkSteel, glassEdgeMaterial, glassMaterial, rubber, steel, vesselHeight } from './geometry'
import { Flame, HeatWaves } from './Particles'
import { Box, Display, HotSurface, Knob, Label, Lamp, Rod, hot, none } from './parts'

function Hotplate({ s }) {
  const heatRatio = Math.max(0, Math.min(1, (s.tempC - 55) / 260))
  return (
    <group>
      <Box size={[1.25, 0.46, 1.25]} at={[0, 0.25, 0]} mat={casing()} />
      <HotSurface tempC={s.tempC} at={[0, 0.53, 0]} geometry={<boxGeometry args={[1.16, 0.1, 1.16]} />} to={320} />
      {s.tempC > 60 && <HeatWaves position={[0, 0.62, 0]} intensity={heatRatio} radius={0.56} height={0.75} color='#ff9c70' />}
      <Display text={`${Math.round(s.tempC)} °C${s.rpm ? `\n${s.rpm} rpm` : ''}`} at={[-0.18, 0.27, 0.632]} size={[0.56, 0.32]} />
      <Knob at={[0.28, 0.25, 0.64]} turn={s.on ? (s.setC / 350) * 4.5 : 0} /><Knob at={[0.5, 0.25, 0.64]} turn={(s.rpm / 1200) * 4.5} />
      <Lamp on={s.on} at={[0.28, 0.42, 0.63]} />
    </group>
  )
}

function Mantle({ s }) {
  const bowl = useMemo(() => new THREE.LatheGeometry([[0, 0.3], [0.2, 0.33], [0.36, 0.5], [0.43, 0.72], [0.6, 0.76], [0.64, 0.66], [0.64, 0], [0, 0]].map(([x, y]) => new THREE.Vector2(x, y)), 32), [])
  const heatRatio = Math.max(0, Math.min(1, (s.tempC - 60) / 220))
  return (
    <group>
      <mesh geometry={bowl} castShadow><meshStandardMaterial color='#dfe5ea' emissive={hot} emissiveIntensity={Math.max(0, (s.tempC - 80) / 360)} roughness={0.8} side={THREE.DoubleSide} /></mesh>
      {s.tempC > 65 && <HeatWaves position={[0, 0.78, 0]} intensity={heatRatio} radius={0.45} height={0.7} color='#ffa477' />}
      <Box size={[0.8, 0.34, 0.2]} at={[0, 0.18, 0.64]} mat={casing()} />
      <Display text={`${Math.round(s.tempC)} °C`} at={[-0.12, 0.2, 0.745]} size={[0.44, 0.2]} /><Knob at={[0.27, 0.2, 0.75]} turn={s.on ? (s.setC / 250) * 4.5 : 0} />
    </group>
  )
}

function Bath({ s, ice }) {
  const cubes = useMemo(() => Array.from({ length: 16 }, (_, i) => { const a = i * 2.4, r = 0.47 + 0.06 * (i % 3); return [Math.cos(a) * r, 0.62 + 0.04 * (i % 3), Math.sin(a) * r, i] }), [])
  return (
    <group>
      {ice ? <mesh position-y={0.36}><cylinderGeometry args={[0.72, 0.62, 0.72, 36, 1, true]} /><meshStandardMaterial color='#e8f0f7' side={THREE.DoubleSide} roughness={0.5} /></mesh> : (
        <>
          {[0.72, -0.72].map((z) => <Box key={z} size={[1.5, 0.8, 0.05]} at={[0, 0.4, z]} mat={steel()} />)}
          {[0.72, -0.72].map((x) => <Box key={x} size={[0.05, 0.8, 1.44]} at={[x, 0.4, 0]} mat={steel()} />)}
          <Box size={[1.5, 0.3, 0.16]} at={[0, 0.17, 0.82]} mat={casing()} />
          <Display text={`${Math.round(s.tempC)} °C`} at={[-0.2, 0.18, 0.905]} size={[0.5, 0.2]} /><Knob at={[0.35, 0.18, 0.91]} turn={s.on ? (s.setC / 100) * 4.5 : 0} />
        </>
      )}
      <mesh position-y={0.09} material={darkSteel()} raycast={none}>{ice ? <cylinderGeometry args={[0.6, 0.6, 0.04, 32]} /> : <boxGeometry args={[1.42, 0.04, 1.42]} />}</mesh>
      <mesh position-y={0.36} raycast={none} renderOrder={1}>{ice ? <cylinderGeometry args={[0.7, 0.62, 0.54, 32]} /> : <boxGeometry args={[1.4, 0.52, 1.4]} />}<meshPhysicalMaterial color='#b9dcf2' transparent opacity={0.32} roughness={0.08} depthWrite={false} /></mesh>
      {ice && cubes.map(([x, y, z, i]) => <mesh key={i} position={[x, y, z]} rotation={[i, i * 0.7, 0]} raycast={none}><boxGeometry args={[0.15, 0.15, 0.15]} /><meshPhysicalMaterial color='#eef8ff' transparent opacity={0.72} roughness={0.15} /></mesh>)}
    </group>
  )
}

function Burner({ s, vessel }) {
  const mode = s.flameMode === 'luminous' ? 'luminous' : 'non-luminous'
  const power = Math.max(0.28, Math.min(1, s.setC / 950))
  return (
    <group>
      {[0, 1, 2].map((i) => { const a = i * 2.094 + 0.5; return <Rod key={i} r={0.025} h={1.42} at={[Math.cos(a) * 0.5, 0.7, Math.sin(a) * 0.5]} mat={darkSteel()} /> })}
      <mesh position-y={1.4} rotation-x={Math.PI / 2} material={darkSteel()} raycast={none}><torusGeometry args={[0.52, 0.03, 8, 36]} /></mesh>
      <mesh position-y={1.44} rotation-x={-Math.PI / 2} raycast={none}><planeGeometry args={[0.98, 0.98, 14, 14]} /><meshStandardMaterial color='#7b838b' wireframe /></mesh>
      <HotSurface tempC={s.tempC} at={[0, 1.445, 0]} geometry={<cylinderGeometry args={[0.3, 0.3, 0.018, 28]} />} base='#d9d5cc' from={140} to={950} />
      <Rod r={0.28} r2={0.22} h={0.08} at={[0, 0.04, 0]} mat={darkSteel()} />
      <mesh position-y={0.38} material={steel()}><cylinderGeometry args={[0.068, 0.068, 0.62, 20]} /></mesh>
      {/* Brass air-intake collar rotates visually between air-open (non-luminous) and air-closed (luminous) */}
      <group rotation-y={mode === 'luminous' ? Math.PI / 2 : 0}>
        <Rod r={0.095} h={0.14} at={[0, 0.2, 0]} mat={casingBlue()} />
        <mesh position={[0, 0.2, 0.095]} raycast={none}><boxGeometry args={[0.045, 0.065, 0.01]} /><meshStandardMaterial color={mode === 'luminous' ? '#92400e' : '#0f172a'} /></mesh>
      </group>
      <Rod r={0.03} h={0.62} at={[0.41, 0.09, 0]} rot={[0, 0, Math.PI / 2]} mat={rubber()} />
      {s.on && (
        <>
          <Flame position={[0, 0.68, 0]} height={0.34 + 0.68 * power} width={1.08} mode={mode} power={0.85 + 0.35 * power} />
          <HeatWaves position={[0, 1.05, 0]} intensity={power} radius={0.42} height={0.88} color={mode === 'luminous' ? '#fdba74' : '#93c5fd'} />
        </>
      )}
      {vessel?.type === 'testTube' && <Rod r={0.02} h={1} at={[0.58, 2.6, 0]} rot={[0, 0, Math.PI / 2]} />}
    </group>
  )
}

/** Burette stand with its clamps; the stirrer under the flask belongs to the titration position. */
function TitrationStand({ s }) {
  return (
    <group>
      <Box size={[1.2, 0.05, 1.3]} at={[0, 0.03, -0.1]} mat={darkSteel()} />
      <Rod r={0.035} h={8.6} at={[-0.5, 4.3, -0.55]} />
      {[3.4, 7.4].map((y) => (
        <group key={y}>
          <Rod r={0.025} h={0.68} at={[-0.27, y, -0.3]} rot={[Math.PI / 2, 0, -0.74]} />
          <mesh position={[0, y, 0]} rotation-x={Math.PI / 2} raycast={none}><torusGeometry args={[0.09, 0.022, 8, 22, 5]} /><meshStandardMaterial color='#1b5fbe' /></mesh>
        </group>
      ))}
      <Box size={[1.05, 0.24, 0.95]} at={[0, 0.17, 0.02]} mat={casing()} />
      <Display text={`${s.rpm} rpm`} at={[-0.15, 0.17, 0.502]} size={[0.46, 0.16]} /><Knob at={[0.3, 0.17, 0.51]} turn={(s.rpm / 1200) * 4.5} />
    </group>
  )
}

function Balance({ grams }) {
  return (
    <group>
      <Box size={[1.25, 0.3, 1.15]} at={[0, 0.15, 0]} mat={casing()} />
      <Rod r={0.44} h={0.03} at={[0, 0.39, -0.02]} seg={40} /><Rod r={0.07} h={0.1} at={[0, 0.33, -0.02]} />
      <Display text={`${grams.toFixed(3)} g`} at={[0, 0.16, 0.58]} size={[0.85, 0.2]} />
    </group>
  )
}

function Spectrophotometer({ reading }) {
  const text = !reading ? 'READY' : reading.instrument === 'scan' ? `max ${reading.value} nm\nA ${reading.meta.absorbance.toFixed(3)}` : `${reading.meta.wavelength} nm\nA ${reading.value.toFixed(3)}`
  return (
    <group>
      <Box size={[1.6, 0.5, 1.1]} at={[0, 0.25, -0.05]} mat={casing()} /><Box size={[0.8, 0.05, 0.9]} at={[0.15, 0.52, -0.05]} mat={darkSteel()} />
      <Box size={[0.36, 0.3, 0.9]} at={[-0.6, 0.62, -0.1]} mat={casingBlue()} />
      <Display text={text} at={[0, 0.27, 0.505]} size={[0.8, 0.34]} />
    </group>
  )
}

/** Bench meter: shows the last value of its instrument. */
function Meter({ at, name, text }) {
  return (
    <group position={at} rotation-y={0.35}>
      <group position-y={0.3} rotation-x={-0.35}>
        <Box size={[0.72, 0.6, 0.18]} mat={casing()} />
        <Display text={text} at={[0, 0.1, 0.095]} size={[0.58, 0.24]} /><Label text={name} at={[0, -0.13, 0.095]} size={[0.6, 0.14]} px={44} />
      </group>
    </group>
  )
}

/** Gas syringe: the plunger position is the measured gas volume (100 mL full scale). */
function GasSyringe({ ml }) {
  const plunger = useRef()
  const x = Math.min(1, ml / 100) * 1.1
  useFrame((_, dt) => { plunger.current.position.x += (x - plunger.current.position.x) * Math.min(1, dt * 3) })
  return (
    <group position={[-5.9, 0.55, 2.5]}>
      <Rod r={0.03} h={1} at={[0.2, -0.05, -0.2]} /><Box size={[0.7, 0.05, 0.6]} at={[0.2, -0.52, -0.1]} mat={darkSteel()} />
      <Rod r={0.16} h={1.3} at={[0.2, 0, 0]} rot={[0, 0, Math.PI / 2]} mat={glassMaterial()} open />
      <group ref={plunger}>
        <Rod r={0.145} h={0.08} at={[-0.4, 0, 0]} rot={[0, 0, Math.PI / 2]} mat={rubber()} /><Rod r={0.05} h={1.3} at={[0.28, 0, 0]} rot={[0, 0, Math.PI / 2]} mat={casing()} /><Rod r={0.16} h={0.04} at={[0.94, 0, 0]} rot={[0, 0, Math.PI / 2]} mat={casing()} />
      </group>
      <Label text={`Gas ${ml.toFixed(1)} mL`} at={[0.2, -0.28, 0.2]} size={[0.8, 0.18]} px={40} />
    </group>
  )
}

const wood = '#c9a06c'
const Rack = ({ rows }) => Array.from({ length: rows }, (_, i) => {
  const W = RACK.slots * RACK.gap
  return (
    <group key={i} position={[RACK.x, 0, RACK.z + i * RACK.row]}>
      <Box size={[W + 0.2, 0.07, 0.42]} at={[0, 0.08, 0]}><meshStandardMaterial color={wood} roughness={0.8} /></Box>
      {[-1, 1].map((k) => <Box key={k} size={[0.07, 1.02, 0.42]} at={[k * (W / 2 + 0.07), 0.54, 0]}><meshStandardMaterial color='#b98a57' roughness={0.8} /></Box>)}
      {[-0.17, 0.17].map((z) => <Box key={z} size={[W + 0.1, 0.07, 0.06]} at={[0, 0.98, z]}><meshStandardMaterial color={wood} roughness={0.8} /></Box>)}
      {Array.from({ length: RACK.slots + 1 }, (_, k) => <Box key={k} size={[0.05, 0.07, 0.3]} at={[(k - RACK.slots / 2) * RACK.gap, 0.98, 0]}><meshStandardMaterial color={wood} roughness={0.8} /></Box>)}
    </group>
  )
})

/** Head, thermometer and sloping condenser between the heated flask and its receiver. */
function DistillationHead({ mantle, receiver, running }) {
  const top = STATION_AT.mantle.y + vesselHeight(mantle.type), end = STATION_AT.receiver.y + vesselHeight(receiver.type) + 0.12
  const x0 = STATION_AT.mantle.x, x1 = STATION_AT.receiver.x, y0 = Math.max(top + 0.42, end + 0.3)
  const length = Math.hypot(x1 - x0, y0 - end), angle = Math.atan2(end - y0, x1 - x0)
  const drop = useRef()
  useFrame(({ clock }) => { drop.current.visible = running; drop.current.position.y = end - 0.05 - ((clock.elapsedTime * 1.4) % 1) * 0.6 })
  return (
    <group position-z={STATION_AT.mantle.z}>
      <Rod r={0.1} h={y0 - top + 0.3} at={[x0, (y0 + top) / 2 + 0.05, 0]} mat={glassMaterial()} open /><Rod r={0.018} h={0.9} at={[x0, y0 + 0.2, 0]} />
      <group position={[(x0 + x1) / 2, (y0 + end) / 2, 0]} rotation-z={angle}>
        <Rod r={0.055} h={length} rot={[0, 0, Math.PI / 2]} mat={glassMaterial()} open /><Rod r={0.15} h={length * 0.66} rot={[0, 0, Math.PI / 2]} mat={glassMaterial()} open />
        {[-0.28, 0.28].map((k) => <Rod key={k} r={0.03} h={0.24} at={[length * k, k > 0 ? -0.22 : 0.22, 0]} mat={rubber()} />)}
      </group>
      <mesh ref={drop} position={[x1, end, 0]} raycast={none}><sphereGeometry args={[0.028, 8, 8]} /><meshPhysicalMaterial color='#cfe6f7' roughness={0.05} /></mesh>
    </group>
  )
}

/** Goggles on their stand. Clicking them puts the protective equipment on. */
function SafetyKit({ worn, onWear }) {
  return (
    <group position={[-5.7, 0.02, 0.4]} onClick={(e) => { e.stopPropagation(); if (!worn) onWear() }}>
      <Box size={[1, 0.05, 0.6]} at={[0, 0.03, 0]}><meshStandardMaterial color='#dfe9f5' /></Box>
      {!worn && [-0.2, 0.2].map((x) => (
        <group key={x} position={[x, 0.26, -0.05]}>
          <mesh><torusGeometry args={[0.16, 0.035, 10, 28]} /><meshStandardMaterial color='#1b5fbe' /></mesh>
          <mesh><circleGeometry args={[0.16, 28]} /><meshPhysicalMaterial color='#cfe6fa' transparent opacity={0.4} roughness={0.05} side={THREE.DoubleSide} /></mesh>
        </group>
      ))}
      <Label text={worn ? 'PROTECTION ON' : 'PUT ON'} at={[0, 0.062, 0.18]} rot={[-Math.PI / 2, 0, 0]} size={[0.9, 0.18]} px={34} />
    </group>
  )
}

/** Labelled stock bottles. The colour of the contents comes from the inventory record. */
export function ReagentShelf({ bottles, onBottleDown }) {
  const gap = Math.min(1.05, 12 / Math.max(bottles.length, 1))
  return (
    <group position={[0, 0, -3.35]}>
      <Box size={[13, 0.08, 0.8]} at={[0, 1.9, 0]}><meshStandardMaterial color='#dfe6ee' roughness={0.6} /></Box>
      {[-6.4, 0, 6.4].map((x) => <Box key={x} size={[0.08, 1.9, 0.7]} at={[x, 0.95, 0]} mat={casing()} />)}
      {bottles.map((b, i) => (
        <group key={b.id} position={[(i - (bottles.length - 1) / 2) * gap, 1.94, 0]} onPointerDown={(e) => onBottleDown(e, b)} onPointerOver={() => { document.body.style.cursor = 'grab' }} onPointerOut={() => { document.body.style.cursor = '' }}>
          <mesh position-y={0.36}><cylinderGeometry args={[0.24, 0.24, 0.72, 24]} /><meshPhysicalMaterial color={b.color} transparent opacity={b.solid ? 0.95 : 0.5} roughness={b.solid ? 0.8 : 0.1} /></mesh>
          <mesh position-y={0.42} material={glassMaterial()} raycast={none}><cylinderGeometry args={[0.27, 0.27, 0.86, 24, 1, true]} /></mesh>
          <mesh position-y={0.85} rotation-x={Math.PI / 2} material={glassEdgeMaterial()} raycast={none}><torusGeometry args={[0.27, 0.012, 8, 28]} /></mesh>
          <mesh position-y={0.02} rotation-x={Math.PI / 2} material={glassEdgeMaterial()} raycast={none}><torusGeometry args={[0.27, 0.012, 8, 28]} /></mesh>
          <Rod r={0.13} h={0.2} at={[0, 0.94, 0]} mat={rubber()} />
          <Label text={`${b.label}${b.detail ? `\n${b.detail}` : ''}`} at={[0, 0.4, 0.276]} size={[0.46, 0.36]} background='#ffffff' px={78} />
        </group>
      ))}
    </group>
  )
}

/** All fixed equipment. Every display shows a value from the simulation. */
export function Stations({ world, ds, rows, target, selected, onSelect, onWear }) {
  const st = world.stations
  const last = (names) => world.readings.findLast((r) => names.includes(r.instrument))
  const vesselAt = (id) => world.vessels[st[id].vesselId]
  const show = (r, digits) => (r ? r.value.toFixed(digits) : '– –')
  const mantle = vesselAt('mantle'), receiver = vesselAt('receiver'), onBalance = vesselAt('balance'), cond = last(['conductivity'])
  const parts = {
    hotplate: <Hotplate s={st.hotplate} />, mantle: <Mantle s={st.mantle} />, burner: <Burner s={st.burner} vessel={vesselAt('burner')} />, waterbath: <Bath s={st.waterbath} />, icebath: <Bath s={st.icebath} ice />,
    titration: <TitrationStand s={st.titration} />, balance: <Balance grams={onBalance ? contentsMass(onBalance, ds) : 0} />, spectro: <Spectrophotometer reading={last(['spectro', 'scan'])} />,
    receiver: <Box size={[0.9, 0.03, 0.9]} at={[0, 0.01, 0]} mat={darkSteel()} />,
  }
  return (
    <group>
      <Box size={[BENCH.width, 0.16, BENCH.depth + 1.4]} at={[0, -0.09, -0.5]}><meshStandardMaterial color='#c3ccd6' roughness={0.45} /></Box>
      <Box size={[BENCH.width - 0.4, 1.5, BENCH.depth + 0.8]} at={[0, -0.92, -0.5]}><meshStandardMaterial color='#8fa1b5' roughness={0.8} /></Box>
      {Object.entries(parts).map(([id, part]) => (
        <group key={id} position={[STATION_AT[id].x, 0, STATION_AT[id].z]} onClick={(e) => { if (e.delta > 5) return; e.stopPropagation(); onSelect({ kind: 'station', id }) }}>{part}</group>
      ))}
      {mantle && receiver && <DistillationHead mantle={mantle} receiver={receiver} running={mantle.boiling} />}
      <Meter at={[-6.1, 0, 1.35]} name='pH' text={show(last(['ph']), 2)} />
      <Meter at={[-5.25, 0, 1.45]} name='°C' text={show(last(['thermometer']), 1)} />
      <Meter at={[-4.4, 0, 1.55]} name='mS/cm' text={cond ? String(cond.value) : '– –'} />
      <GasSyringe ml={last(['gas'])?.value || 0} />
      <Rack rows={rows} />
      <SafetyKit worn={world.safety} onWear={onWear} />
      {Object.entries(STATION_AT).map(([id, at]) => (target?.station === id || (selected?.kind === 'station' && selected.id === id)) && (
        <mesh key={id} position={[at.x, 0.02, at.z]} rotation-x={-Math.PI / 2} raycast={none}><ringGeometry args={[0.98, 1.06, 48]} /><meshBasicMaterial color={target?.station === id ? (target.ok ? '#0b8f5a' : '#c03232') : '#1b5fbe'} /></mesh>
      ))}
    </group>
  )
}
