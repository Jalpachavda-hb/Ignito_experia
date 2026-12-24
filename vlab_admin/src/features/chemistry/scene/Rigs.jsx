/** Dedicated set-ups: electrochemical cell, flame test and melting-point apparatus. */
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { cellVoltage } from '@chemistry/engine/ElectrochemistryEngine.js'
import { ELECTRODES } from '@chemistry/data/species.js'
import { casing, casingBlue, darkSteel, glassGeometry, glassMaterial, steel } from './geometry'
import { Flame } from './Particles'
import { Box, Display, Knob, Label, Rod, none } from './parts'

const Table = () => <Box size={[6.4, 0.12, 3.4]} at={[0, -0.07, 0]}><meshStandardMaterial color='#eef2f6' /></Box>
const curve = (points) => new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0.2)
const WIRE = curve([[-1.4, 1.75, 0], [-1.4, 2.7, 0], [-0.45, 3.05, 0], [0.45, 3.05, 0], [1.4, 2.7, 0], [1.4, 1.75, 0]])
const BRIDGE = curve([[-0.95, 0.35, 0.05], [-0.92, 1.35, 0.05], [-0.5, 1.62, 0.05], [0.5, 1.62, 0.05], [0.92, 1.35, 0.05], [0.95, 0.35, 0.05]])
/** Colours of the aqua ions; all other electrode solutions are colourless. */
const ION_TINT = { Cu: '#4f9fe0', Ni: '#6fc08a', Fe: '#cfe3c0' }

/** Two half-cells with a voltmeter reading the calculated potential. Electrons move only while current flows. */
export function CellRig({ cell, result }) {
  const electrons = useRef()
  const flowing = Boolean(result && cell.wired && cell.saltBridge && cell.loadOhm)
  useFrame(({ clock }) => electrons.current?.children.forEach((m, i) => {
    const k = (i / 10 + clock.elapsedTime * 0.12) % 1
    WIRE.getPoint(result.anodeSide === 'left' ? k : 1 - k, m.position)
  }))
  return (
    <group>
      <Table />
      {['left', 'right'].map((side) => {
        const h = cell[side], e = ELECTRODES[h.electrode], tint = ION_TINT[h.electrode]
        const anode = result?.anodeSide === side
        return (
          <group key={side} position-x={side === 'left' ? -1.4 : 1.4}>
            <mesh geometry={glassGeometry('beaker250')} material={glassMaterial()} scale={[1.9, 1.35, 1.9]} raycast={none} renderOrder={4} />
            <mesh position-y={0.48} raycast={none} renderOrder={2}><cylinderGeometry args={[0.6, 0.6, 0.92, 40]} /><meshPhysicalMaterial color={tint || '#dcecf7'} transparent opacity={tint ? Math.min(0.75, 0.12 + 0.6 * Math.sqrt(h.conc / 2)) : 0.25} depthWrite={false} /></mesh>
            {h.inserted && <Box size={[0.42, 1.55, 0.03 + 0.04 * (h.massG / 20)]} at={[0, 1, 0]}><meshStandardMaterial color={e.color} metalness={0.75} roughness={0.35} /></Box>}
            <Label text={`${e.metal} | ${e.ion}\n${h.conc.toPrecision(3)} M`} at={[0, 0.05, 1.35]} rot={[-0.9, 0, 0]} size={[1.3, 0.42]} px={48} />
            {result && <Label text={anode ? 'ANODE (−) oxidation' : 'CATHODE (+) reduction'} at={[side === 'left' ? -0.55 : 0.55, 2.55, 0.3]} size={[1.3, 0.21]} px={30} color={anode ? '#0b4fa8' : '#a83228'} />}
          </group>
        )
      })}
      {cell.saltBridge && <mesh raycast={none}><tubeGeometry args={[BRIDGE, 40, 0.09, 12]} /><meshPhysicalMaterial color='#f4e9c9' transparent opacity={0.8} roughness={0.3} /></mesh>}
      {cell.wired && (
        <>
          <mesh raycast={none}><tubeGeometry args={[WIRE, 60, 0.025, 8]} /><meshStandardMaterial color='#2b323b' /></mesh>
          <group position={[0, 3.05, 0]}><Rod r={0.46} h={0.2} rot={[Math.PI / 2, 0, 0]} mat={casing()} seg={40} /><Display text={`${cellVoltage(cell).toFixed(3)} V`} at={[0, 0.02, 0.105]} size={[0.68, 0.26]} /></group>
        </>
      )}
      {flowing && <group ref={electrons}>{Array.from({ length: 10 }, (_, i) => <mesh key={i} raycast={none}><sphereGeometry args={[0.045, 10, 8]} /><meshStandardMaterial color='#1b5fbe' emissive='#1b5fbe' emissiveIntensity={0.8} /></mesh>)}</group>}
    </group>
  )
}

/** Nichrome loop in a burner flame; the colour is the emission colour of the calculated ion. */
export function FlameRig({ flame, burning }) {
  const loop = useRef()
  const lit = burning && flame?.color
  useFrame((_, dt) => { loop.current.position.x += ((burning ? 0 : 1.1) - loop.current.position.x) * Math.min(1, dt * 5) })
  return (
    <group>
      <Table />
      <Rod r={0.42} r2={0.34} h={0.12} at={[0, 0.06, 0]} mat={darkSteel()} /><Rod r={0.1} h={1} at={[0, 0.6, 0]} mat={steel()} /><Rod r={0.16} h={0.18} at={[0, 0.3, 0]} mat={casingBlue()} />
      <Flame position={[0, 1.08, 0]} height={1.7} width={1.9} color={lit ? flame.color : '#3f8cff'} inner={lit ? flame.color : '#cfe6ff'} power={lit ? 1.3 : 1} />
      <group ref={loop} position={[1.1, 1.75, 0]}>
        <mesh rotation-y={0.4} raycast={none}><torusGeometry args={[0.07, 0.012, 8, 24]} /><meshStandardMaterial color='#c9ced3' metalness={0.9} roughness={0.2} /></mesh>
        <Rod r={0.012} h={0.8} at={[0.47, 0, 0]} rot={[0, 0, Math.PI / 2]} /><Rod r={0.05} h={0.9} at={[1.3, 0, 0]} rot={[0, 0, Math.PI / 2]} mat={glassMaterial()} />
      </group>
    </group>
  )
}

/** Melting-point block: the sample melts between the calculated onset and clear point. melted 0..1 */
export function MeltingRig({ tempC, melted }) {
  return (
    <group>
      <Table />
      <Box size={[2.6, 1.3, 1.4]} at={[0, 0.65, 0]} mat={casing()} /><Box size={[1.1, 0.5, 0.9]} at={[0, 1.55, 0]} mat={darkSteel()} />
      <Display text={`${tempC.toFixed(1)} °C`} at={[-0.45, 0.8, 0.705]} size={[1.2, 0.42]} /><Knob at={[0.75, 0.8, 0.72]} turn={tempC / 80} />
      <group position={[0, 2.5, 0.2]}>
        <Rod r={0.16} h={1.3} mat={glassMaterial()} open />
        <mesh position-y={-0.32 - 0.13 * melted} scale={[1, 1 - 0.5 * melted, 1]} raycast={none}><cylinderGeometry args={[0.13, 0.13, 0.55, 20]} /><meshPhysicalMaterial color={melted > 0.95 ? '#dcebf5' : '#ffffff'} transparent opacity={1 - 0.65 * melted} roughness={0.9 - 0.85 * melted} /></mesh>
        <Label text='sample tube (enlarged)' at={[1.05, 0, 0]} size={[1.5, 0.24]} px={24} />
      </group>
    </group>
  )
}
