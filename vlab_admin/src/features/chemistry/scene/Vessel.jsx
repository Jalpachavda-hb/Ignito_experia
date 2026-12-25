import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { VESSELS } from '@chemistry/data/equipment.js'
import { liquidView } from '@chemistry/engine/LiquidVisualizationEngine.js'
import { precipitateView } from '@chemistry/engine/PrecipitateVisualizationEngine.js'
import { gasView } from '@chemistry/engine/GasVisualizationEngine.js'
import { CM, glassEdgeMaterial, glassGeometry, glassMaterial, glassShineMaterial, graduationMarks, liquidGeometry, markTexture, maxRadius, porcelain, rimRadius, rubber, steel, vesselHeight } from './geometry'
import { ColumnParticles, Flame, HeatWaves, Vapour } from './Particles'
import { none } from './parts'
import { Tag } from './Tag'

const mix = (a, b, k) => `#${new THREE.Color(a).lerp(new THREE.Color(b), Math.max(0, Math.min(1, k))).getHexString()}`

/** One liquid layer. Its height moves smoothly to the calculated level; the geometry is rebuilt only when it changes. */
function Layer({ type, layer, view, stir, motion, turbidity, solidColor, top, tempC = 25, boiling = false }) {
  const mesh = useRef()
  const clock = useRef(0)
  const color = mix(layer.color, solidColor, turbidity * 0.85)
  const shown = useRef({ to: layer.from, from: layer.from, key: '' })
  useEffect(() => { const m = mesh.current; return () => m?.geometry.dispose() }, [])
  useFrame((_, dt) => {
    const s = shown.current, k = Math.min(1, dt * 5)
    s.to += (layer.to - s.to) * k; s.from += (layer.from - s.from) * k
    if (Math.abs(layer.to - s.to) < 0.004) s.to = layer.to
    if (Math.abs(layer.from - s.from) < 0.004) s.from = layer.from
    clock.current += Math.min(dt, 0.05)
    // Thermal surface agitation driven directly by temperature and boiling state
    const thermal = top && tempC > 55 ? Math.min(1, (tempC - 55) / 45) : 0
    const ripple = boiling ? 0.055 : thermal * 0.022
    const rx = ripple * Math.sin(clock.current * (boiling ? 16 : 8))
    const rz = ripple * Math.cos(clock.current * (boiling ? 13 : 6.5))
    const tx = motion.current.tx + rx, tz = motion.current.tz + rz
    const vortex = top ? stir * Math.min(1.4, view.radius * 0.5) : 0
    const key = [s.from.toFixed(3), s.to.toFixed(3), vortex.toFixed(2), tx.toFixed(3), tz.toFixed(3), type].join()
    if (key === s.key) return
    s.key = key
    const old = mesh.current.geometry
    mesh.current.geometry = liquidGeometry(type, s.from, s.to, { surface: top, meniscus: view.meniscus, vortex, tiltX: top ? tx : 0, tiltZ: top ? tz : 0 })
    old.dispose()
  })
  return (
    <mesh ref={mesh} raycast={none} renderOrder={2}>
      {/* Part of the colour is emissive: light passing through a liquid carries its colour, whatever the lamp angle. */}
      <meshPhysicalMaterial color={color} emissive={color} emissiveIntensity={0.45} transparent opacity={Math.min(0.97, Math.max(0.36, layer.opacity) + turbidity * (0.95 - layer.opacity))} roughness={0.08 + turbidity * 0.45} clearcoat={0.85} clearcoatRoughness={0.06} side={THREE.DoubleSide} depthWrite={false} envMapIntensity={0.9} />
    </mesh>
  )
}

function Solid({ type, from, to, item }) {
  const geometry = useMemo(() => liquidGeometry(type, from, Math.max(to, from + 0.03), { meniscus: 0 }), [type, from, to])
  useEffect(() => () => geometry.dispose(), [geometry])
  return <mesh geometry={geometry} raycast={none} renderOrder={1}><meshStandardMaterial color={item.color} roughness={item.texture === 'metal' ? 0.35 : 0.95} metalness={item.texture === 'metal' ? 0.7 : 0} side={THREE.DoubleSide} flatShading={item.texture !== 'gelatinous'} /></mesh>
}

function Marks({ type }) {
  return graduationMarks(type).map(({ ml, y, r }) => (
    <group key={ml} position-y={y}>
      <mesh rotation-x={Math.PI / 2} raycast={none} renderOrder={5}><torusGeometry args={[r, 0.0055, 6, 36, VESSELS[type].mark ? Math.PI * 2 : 1.35]} /><meshBasicMaterial color='#1e3a5f' /></mesh>
      {!VESSELS[type].mark && <mesh position={[r * 0.8 + 0.008, 0.038, r * 0.6 + 0.015]} rotation-y={0.9} raycast={none} renderOrder={5}><planeGeometry args={[0.17, 0.085]} /><meshBasicMaterial map={markTexture(String(ml))} transparent color='#0f172a' depthWrite={false} /></mesh>}
    </group>
  ))
}

/** Crisp glass lip rim, thick base ring, and glossy vertical specular highlight strips for clear visibility. */
function GlassAccents({ type, height }) {
  const topR = rimRadius(type)
  const baseR = maxRadius(type)
  const spec = VESSELS[type]
  if (spec.opaque) return null
  const isNarrow = topR < baseR * 0.65
  const hShine = height * (isNarrow ? 0.42 : 0.72)
  const yShine = height * (isNarrow ? 0.28 : 0.48)
  const rShine = Math.max(0.05, (isNarrow ? baseR * 0.82 : topR) + 0.004)
  return (
    <group raycast={none} renderOrder={5}>
      {/* Top borosilicate rim lip */}
      <mesh position-y={height} rotation-x={Math.PI / 2} material={glassEdgeMaterial()}>
        <torusGeometry args={[topR + (spec.wall || 0.1) * CM, 0.012, 10, 40]} />
      </mesh>
      {/* Thick refractive base ring */}
      {!['burette', 'sepFunnel'].includes(type) && (
        <mesh position-y={0.012} rotation-x={Math.PI / 2} material={glassEdgeMaterial()}>
          <torusGeometry args={[Math.min(baseR, topR * 1.45), 0.014, 10, 40]} />
        </mesh>
      )}
      {/* Primary glossy left highlight streak */}
      <mesh position={[-rShine * 0.62, yShine, rShine * 0.72]} rotation-y={-0.65} material={glassShineMaterial()}>
        <planeGeometry args={[Math.max(0.025, baseR * 0.11), hShine]} />
      </mesh>
      {/* Secondary subtle right rim gleam */}
      <mesh position={[rShine * 0.72, yShine * 1.05, rShine * 0.52]} rotation-y={0.85} material={glassShineMaterial()}>
        <planeGeometry args={[Math.max(0.014, baseR * 0.05), hShine * 0.85]} />
      </mesh>
    </group>
  )
}

function StirBar({ y, stir }) {
  const ref = useRef()
  useFrame((_, dt) => { if (ref.current) ref.current.rotation.y += dt * stir * 22 })
  return <mesh ref={ref} position-y={y} raycast={none}><capsuleGeometry args={[0.035, 0.2, 4, 10]} /><meshStandardMaterial color='#ffffff' roughness={0.35} /></mesh>
}

/** Fittings that belong to the glassware itself: burette tap, separating-funnel tap, cork ring, foot. */
function Fittings({ type, onBench, open }) {
  if (type === 'burette' || type === 'sepFunnel') return (
    <group raycast={none}>
      <mesh position-y={-0.16} material={glassMaterial()} raycast={none}><cylinderGeometry args={[0.03, 0.03, 0.3, 12]} /></mesh>
      <mesh position-y={-0.1} rotation={[0, 0, open ? 0 : Math.PI / 2]} raycast={none}><cylinderGeometry args={[0.028, 0.028, 0.24, 10]} /><meshStandardMaterial color='#1b5fbe' roughness={0.4} /></mesh>
      <mesh position-y={-0.36} material={glassMaterial()} raycast={none}><cylinderGeometry args={[0.028, 0.012, 0.14, 12]} /></mesh>
    </group>
  )
  if (type === 'roundFlask' && onBench) return <mesh position-y={-0.02} rotation-x={Math.PI / 2} raycast={none}><torusGeometry args={[0.21, 0.07, 10, 28]} /><meshStandardMaterial color='#b98a57' roughness={0.95} /></mesh>
  if (type === 'cylinder') return <mesh position-y={-0.035} material={glassMaterial()} raycast={none}><cylinderGeometry args={[0.26, 0.28, 0.05, 6]} /></mesh>
  return null
}

function Condenser({ y }) {
  return (
    <group position-y={y}>
      <mesh position-y={0.85} material={glassMaterial()} raycast={none}><cylinderGeometry args={[0.16, 0.16, 1.4, 24, 1, true]} /></mesh>
      <mesh position-y={0.85} raycast={none}><cylinderGeometry args={[0.13, 0.13, 1.34, 20]} /><meshPhysicalMaterial color='#cfe5f6' transparent opacity={0.25} depthWrite={false} /></mesh>
      <mesh position-y={0.8} material={glassMaterial()} raycast={none}><cylinderGeometry args={[0.06, 0.06, 1.9, 16, 1, true]} /></mesh>
      {[0.3, 1.4].map((k) => <mesh key={k} position={[0.24, k, 0]} rotation-z={Math.PI / 2} material={rubber()} raycast={none}><cylinderGeometry args={[0.035, 0.035, 0.18, 10]} /></mesh>)}
    </group>
  )
}

/** Electrode or temperature probe standing in the liquid after a measurement. */
function Probe({ kind, top, x }) {
  return (
    <group position={[x, top * 0.5 + 0.12, 0]} rotation-z={-x * 0.5}>
      <mesh position-y={top * 0.4} material={kind === 'ph' ? glassMaterial() : steel()} raycast={none}><cylinderGeometry args={[kind === 'ph' ? 0.04 : 0.018, kind === 'ph' ? 0.04 : 0.018, top + 0.5, 14]} /></mesh>
      <mesh position-y={top * 0.9 + 0.2} raycast={none}><cylinderGeometry args={[0.05, 0.05, 0.28, 14]} /><meshStandardMaterial color={kind === 'ph' ? '#1b5fbe' : '#2b323b'} roughness={0.5} /></mesh>
    </group>
  )
}

/** A container with its contents exactly as calculated: level, colour, layers, solids, gas and vapour. */
export function Vessel({ vessel: v, ds, position, highlight, selected, dragging, probes = [], label = true, handlers, pouring, open }) {
  const group = useRef()
  const motion = useRef({ tx: 0, tz: 0, vx: 0, vz: 0 })
  const target = useRef(new THREE.Vector3())
  const tilt = useRef(0)
  const first = useRef(true)
  const spec = VESSELS[v.type]
  const liquid = liquidView(v, ds), solid = precipitateView(v, ds), gas = gasView(v)
  const height = vesselHeight(v.type), radius = maxRadius(v.type)
  const settled = solid.list.filter((s) => !s.mirror && s.settledMl > 1e-4)
  const cloudy = solid.list.filter((s) => s.turbidity > 0.01).sort((a, b) => b.turbidity - a.turbidity)

  useFrame((_, dt) => {
    const g = group.current
    const step = Math.min(dt, 0.05)
    target.current.set(...(pouring ? [pouring.x - pouring.reach, pouring.y, pouring.z] : [position[0], position[1] + (dragging ? 0.35 : 0), position[2]]))
    if (first.current) { g.position.copy(target.current); first.current = false }
    const px = g.position.x, pz = g.position.z
    g.position.lerp(target.current, Math.min(1, step * (dragging ? 18 : 7)))
    const angle = pouring && Math.hypot(g.position.x - target.current.x, g.position.y - target.current.y) < 0.3 ? -pouring.angle : 0
    tilt.current += (angle - tilt.current) * Math.min(1, step * 6)
    g.rotation.z = tilt.current
    // Damped slosh driven by the acceleration of the vessel; the surface stays level while it tips.
    const m = motion.current
    const ax = (g.position.x - px) / Math.max(step, 0.008), az = (g.position.z - pz) / Math.max(step, 0.008)
    m.vx += (-ax * 0.9 - m.tx * 60 - m.vx * 5) * step; m.vz += (-az * 0.9 - m.tz * 60 - m.vz * 5) * step
    m.tx = Math.max(-0.35, Math.min(0.35, m.tx + m.vx * step)); m.tz = Math.max(-0.35, Math.min(0.35, m.tz + m.vz * step))
    if (Math.abs(m.tx) + Math.abs(m.tz) + Math.abs(m.vx) + Math.abs(m.vz) < 0.004) { m.tx = m.tz = m.vx = m.vz = 0 }
    if (Math.abs(tilt.current) > 0.02) m.tx = -Math.tan(Math.max(-0.9, Math.min(0.9, tilt.current)))
  })

  let floor = 0
  const total = settled.reduce((s, x) => s + x.settledMl, 0) || 1
  return (
    <group ref={group}>
      {/* A simple solid is used for picking, so clicks never fall through thin glass. */}
      <mesh position-y={height / 2} {...handlers}><cylinderGeometry args={[Math.max(0.14, radius + 0.04), Math.max(0.14, radius + 0.04), height + 0.1, 12]} /><meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} /></mesh>
      <mesh geometry={glassGeometry(v.type)} material={spec.opaque ? porcelain() : glassMaterial()} raycast={none} renderOrder={4} castShadow={Boolean(spec.opaque)} />
      <GlassAccents type={v.type} height={height} />
      {!spec.opaque && <Marks type={v.type} />}
      <Fittings type={v.type} onBench={v.station === 'bench'} open={open} />

      {settled.map((s) => {
        const from = floor
        floor += (solid.sedimentHeight * s.settledMl) / total
        return <Solid key={s.id} type={v.type} from={Number(from.toFixed(2))} to={Number(floor.toFixed(2))} item={s} />
      })}
      {liquid.layers.map((l, i) => (
        <Layer key={l.kind} type={v.type} layer={l} view={liquid} stir={v.stir} motion={motion} top={i === liquid.layers.length - 1} turbidity={l.kind === 'aqueous' ? solid.turbidity : 0} solidColor={cloudy[0]?.color || l.color} tempC={v.tempC} boiling={gas.boiling} />
      ))}
      {cloudy.map((s) => <ColumnParticles key={s.id} type={v.type} count={s.particles} from={0.1} to={liquid.height} color={s.color} texture={s.texture} stir={v.stir} size={s.texture === 'crystalline' ? 0.02 : 0.013} />)}
      {!liquid.empty && v.tempC > 48 && <ColumnParticles type={v.type} mode='convect' count={Math.min(44, Math.round((v.tempC - 48) * 0.9))} from={0.08} to={liquid.height} size={0.016} stir={v.stir} speedScale={0.8 + (v.tempC - 48) / 50} />}
      {(gas.bubbles > 0 || gas.boiling || v.tempC > 62) && !liquid.empty && (
        <ColumnParticles
          type={v.type}
          mode='rise'
          count={Math.max(gas.bubbles, gas.boiling ? 95 : v.tempC > 62 ? Math.round(((v.tempC - 62) / 38) * 42) : 0)}
          from={0.08}
          to={liquid.height}
          size={gas.boiling ? 0.032 : v.tempC > 80 ? 0.022 : 0.016}
          stir={v.stir * 0.35}
          speedScale={gas.boiling ? 1.8 : 0.8 + Math.max(0, v.tempC - 60) / 50}
        />
      )}
      {solid.mirror && <mesh geometry={glassGeometry(v.type)} scale={[0.985, Math.max(0.1, liquid.height / (height / CM)), 0.985]} raycast={none}><meshStandardMaterial color='#d9dde2' metalness={1} roughness={0.08} side={THREE.DoubleSide} transparent opacity={0.85} /></mesh>}
      {!liquid.empty && <Vapour y={height} amount={Math.max(gas.steam, v.tempC > 52 ? Math.min(1, (v.tempC - 52) / 48) : 0)} radius={rimRadius(v.type)} />}
      {!liquid.empty && v.tempC > 65 && <HeatWaves position={[0, height * 0.92, 0]} intensity={Math.min(1, (v.tempC - 65) / 35)} radius={rimRadius(v.type) * 1.15} height={0.55} color='#e2e8f0' />}
      {gas.burning && <Flame position={[0, Math.max(0.08, liquid.height * CM), 0]} height={0.7} color={v.rs.Mg > 0 ? '#ffffff' : '#5c8dff'} inner={v.rs.Mg > 0 ? '#ffffff' : '#ffd27a'} width={1.5} />}
      {v.stirBar && <StirBar y={0.05} stir={v.stir} />}
      {v.handStir > 0 && <GlassRod top={height} radius={radius} />}
      {v.reflux && <Condenser y={height - 0.1} />}
      {probes.map((p, i) => <Probe key={p} kind={p} top={height} x={(i - (probes.length - 1) / 2) * Math.min(0.24, rimRadius(v.type))} />)}
      {(highlight || selected) && <mesh rotation-x={-Math.PI / 2} position-y={-0.01} raycast={none}><ringGeometry args={[radius + 0.06, radius + 0.12, 40]} /><meshBasicMaterial color={highlight === 'ok' ? '#0b8f5a' : highlight === 'no' ? '#c03232' : '#1b5fbe'} transparent opacity={0.9} /></mesh>}
      {label && (
        <Tag position={[0, height + (v.reflux ? 1.75 : 0.16), 0]} on={Boolean(selected)} lines={[v.label, !liquid.empty && `${liquid.volumeMl.toFixed(liquid.volumeMl < 10 ? 1 : 0)} mL${Math.abs(v.tempC - 25) > 1 ? ` · ${v.tempC.toFixed(0)} °C` : ''}`]} />
      )}
    </group>
  )
}

function GlassRod({ top, radius }) {
  const ref = useRef()
  useFrame(({ clock }) => { const a = clock.elapsedTime * 7; ref.current.position.set(Math.cos(a) * radius * 0.4, top * 0.75, Math.sin(a) * radius * 0.4); ref.current.rotation.set(Math.sin(a) * 0.12, 0, -Math.cos(a) * 0.12) })
  return <mesh ref={ref} material={glassMaterial()} raycast={none}><cylinderGeometry args={[0.03, 0.03, top * 1.5, 12]} /></mesh>
}
