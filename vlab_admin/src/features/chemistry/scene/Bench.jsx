import { useCallback, useEffect, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { Flame as FlameIcon, Snowflake } from 'lucide-react'
import { STATIONS } from '@chemistry/data/equipment.js'
import { canDrop } from '@chemistry/engine/EquipmentInteractionEngine.js'
import { liquidView } from '@chemistry/engine/LiquidVisualizationEngine.js'
import { useLab } from '../store'
import { Stage } from './Stage'
import { Vessel } from './Vessel'
import { ReagentShelf, Stations } from './Stations'
import { STATION_AT, USABLE_STATIONS, clampToBench, placeVessels, tubesInRack } from './layout'
import { CM, glassMaterial, rimRadius, steel, vesselHeight } from './geometry'
import { CHEMICAL_MIME } from '../ui'
import { none } from './parts'

const v3 = new THREE.Vector3()
/** Converts between the pointer and the bench, for both kinds of dragging. */
function Pointer({ api }) {
  const camera = useThree((s) => s.camera), gl = useThree((s) => s.gl)
  useEffect(() => {
    const ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), back = new THREE.Plane(new THREE.Vector3(0, 0, 1), -STATION_AT.hotplate.z)
    const toScreen = (x, y, z) => { v3.set(x, y, z).project(camera); const r = gl.domElement.getBoundingClientRect(); return [r.left + ((v3.x + 1) / 2) * r.width, r.top + ((1 - v3.y) / 2) * r.height] }
    api.current = {
      toScreen,
      onBench(cx, cy) {
        const r = gl.domElement.getBoundingClientRect()
        ray.setFromCamera(new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1), camera)
        const at = ray.ray.intersectPlane(plane, new THREE.Vector3())
        // Above the back row the hand moves up instead of further away.
        return at && at.z > STATION_AT.hotplate.z ? at : ray.ray.intersectPlane(back, new THREE.Vector3())
      },
      /** Distance in pixels from the pointer to a vertical segment. */
      distance(cx, cy, [x, y, z], h) {
        const [ax, ay] = toScreen(x, y, z), [bx, by] = toScreen(x, y + h, z)
        const L = (bx - ax) ** 2 + (by - ay) ** 2 || 1
        const k = Math.max(0, Math.min(1, ((cx - ax) * (bx - ax) + (cy - ay) * (by - ay)) / L))
        return Math.hypot(cx - ax - k * (bx - ax), cy - ay - k * (by - ay))
      },
    }
    return () => { api.current = null }
  }, [api, camera, gl])
  return null
}

const TILT = 1.2
const FX_MS = 1500
const drop = new THREE.SphereGeometry(0.03, 8, 6)

/** The stream, drops or grains of the last operation, falling to the calculated liquid surface. */
function Falling({ fx, from, floorY, grains = false, drops = false }) {
  const group = useRef()
  useFrame(() => {
    const t = (performance.now() - fx.at) / FX_MS
    group.current.children.forEach((m, i) => {
      const k = (t * 3.2 + i / 14) % 1
      m.visible = t > 0.28 && t < 0.92
      m.position.set(from[0] + (grains ? Math.sin(i * 12.9) * 0.05 : 0), from[1] - (from[1] - floorY) * k * k, from[2] + (grains ? Math.cos(i * 7.3) * 0.05 : 0))
    })
  })
  return <group ref={group}>{Array.from({ length: drops ? 3 : 14 }, (_, i) => <mesh key={i} visible={false} geometry={drop} scale={grains ? 0.6 : [1, 2.2, 1]} raycast={none}><meshPhysicalMaterial color={fx.color} roughness={grains ? 0.9 : 0.05} transparent opacity={0.92} /></mesh>)}</group>
}
/** Spatula, pipette or dropper held over the container that receives the chemical. */
function Tool({ form, at }) {
  if (form === 'solid') return <mesh position={[at[0] - 0.4, at[1] + 0.05, at[2]]} rotation-z={-0.35} material={steel()} raycast={none}><boxGeometry args={[0.9, 0.02, 0.1]} /></mesh>
  const dropper = form === 'drops', h = dropper ? 0.6 : 1.5
  return (
    <group position={[at[0], at[1] + h / 2 + 0.04, at[2]]}>
      <mesh material={glassMaterial()} raycast={none}><cylinderGeometry args={[0.04, 0.015, h, 14]} /></mesh>
      <mesh position-y={h / 2 + 0.1} raycast={none}><capsuleGeometry args={[0.07, 0.14, 4, 12]} /><meshStandardMaterial color={dropper ? '#2b323b' : '#1b5fbe'} roughness={0.7} /></mesh>
    </group>
  )
}
const Funnel = ({ at }) => (
  <group position={at}>
    <mesh rotation-x={Math.PI} material={glassMaterial()} raycast={none}><coneGeometry args={[0.36, 0.42, 28, 1, true]} /></mesh>
    <mesh position-y={0.03} rotation-x={Math.PI} raycast={none}><coneGeometry args={[0.31, 0.36, 28, 1, true]} /><meshStandardMaterial color='#ffffff' side={THREE.DoubleSide} roughness={1} /></mesh>
  </group>
)

/** Live floating vertical thermometer + compact Bunsen/Hot Plate quick controls (matching reference lab UX). */
function BenchThermalHUD({ world, selected }) {
  const dispatch = useLab((s) => s.dispatch)
  const [heaterId, setHeaterId] = useState('burner')
  const st = world.stations[heaterId]
  const spec = STATIONS[heaterId]
  const activeVessel =
    (selected?.kind === 'vessel' && world.vessels[selected.id]) ||
    world.vessels[st?.vesselId] ||
    world.vessels[world.stations.hotplate?.vesselId] ||
    world.vessels[world.order[0]]
  const liveTempC = activeVessel ? activeVessel.tempC : st?.tempC ?? 25
  const pct = Math.max(4, Math.min(100, (liveTempC / 120) * 100))
  const isHot = liveTempC >= 55
  const isBoil = activeVessel?.boiling || liveTempC >= 99.5

  const setStation = (vals) => dispatch({ type: 'setStation', station: heaterId, ...vals })

  return (
    <>
      {/* Left floating animated thermometer column */}
      <div
        className='pointer-events-none absolute top-1/2 left-3 z-10 flex -translate-y-1/2 flex-col items-center gap-1.5 rounded-2xl border bg-white/95 px-2.5 py-3 shadow-md backdrop-blur-sm'
        aria-label={`Live temperature ${liveTempC.toFixed(1)} degrees Celsius`}
      >
        <div className='relative h-36 w-3 overflow-hidden rounded-full bg-slate-200'>
          <div
            className='absolute inset-x-0 bottom-0 rounded-full transition-all duration-300'
            style={{
              height: `${pct}%`,
              background: isBoil
                ? 'linear-gradient(to top, #dc2626, #f97316)'
                : isHot
                  ? 'linear-gradient(to top, #ea580c, #facc15)'
                  : 'linear-gradient(to top, #1d4ed8, #38bdf8)',
            }}
          />
        </div>
        <span className={`font-mono text-xs font-bold tabular-nums ${isHot ? 'text-red-700' : 'text-slate-800'}`}>
          {liveTempC.toFixed(0)}°
        </span>
        <span className='text-[9px] font-semibold tracking-wider text-muted-foreground uppercase'>
          {isBoil ? 'Boil' : 'Temp'}
        </span>
      </div>

      {/* Bottom-left quick heater & Bunsen burner control bar */}
      <div className='absolute bottom-2 left-3 z-10 flex flex-col gap-1.5 rounded-xl border bg-white/95 p-2.5 shadow-md backdrop-blur-sm'>
        <div className='flex items-center justify-between gap-2'>
          <span className='text-[10px] font-bold tracking-wider text-muted-foreground uppercase'>Heater</span>
          <div className='flex rounded-md border bg-muted p-0.5 text-[10px] font-semibold'>
            {[['burner', 'Bunsen'], ['hotplate', 'Hot plate']].map(([id, label]) => (
              <button
                key={id}
                type='button'
                onClick={() => setHeaterId(id)}
                className={`rounded px-1.5 py-0.5 ${heaterId === id ? 'bg-white text-foreground shadow-2xs' : 'text-muted-foreground'}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className='flex items-center gap-2'>
          <button
            type='button'
            aria-pressed={st.on}
            onClick={() => setStation({ on: !st.on })}
            className={`flex h-7 items-center gap-1 rounded-md px-2.5 text-xs font-bold transition-colors ${
              st.on ? 'bg-red-600 text-white hover:bg-red-700' : 'border bg-white text-slate-700 hover:bg-accent'
            }`}
          >
            <FlameIcon className='h-3.5 w-3.5' />
            {st.on ? 'ON' : 'OFF'}
          </button>
          <input
            type='range'
            aria-label='Target heater temperature'
            className='h-1.5 w-24 cursor-pointer accent-[#be2126]'
            min={spec.min}
            max={spec.max}
            step={10}
            value={st.setC}
            onChange={(e) => setStation({ setC: Number(e.target.value) })}
          />
          <button
            type='button'
            title='Switch off heater and cool naturally'
            onClick={() => setStation({ on: false })}
            className='flex h-7 w-7 items-center justify-center rounded-md border bg-white text-sky-700 hover:bg-sky-50'
          >
            <Snowflake className='h-3.5 w-3.5' />
          </button>
        </div>
        {heaterId === 'burner' && (
          <div className='flex items-center gap-1 text-[10px] font-semibold'>
            <button
              type='button'
              onClick={() => setStation({ flameMode: 'non-luminous' })}
              className={`flex-1 rounded border px-1.5 py-0.5 ${(st.flameMode || 'non-luminous') === 'non-luminous' ? 'border-blue-600 bg-blue-50 text-blue-800' : 'bg-white text-muted-foreground'}`}
            >
              Blue Flame
            </button>
            <button
              type='button'
              onClick={() => setStation({ flameMode: 'luminous' })}
              className={`flex-1 rounded border px-1.5 py-0.5 ${st.flameMode === 'luminous' ? 'border-amber-500 bg-amber-50 text-amber-900' : 'bg-white text-muted-foreground'}`}
            >
              Yellow Flame
            </button>
          </div>
        )}
      </div>
    </>
  )
}

const DRAG_PX = 6

/**
 * The interactive bench. onDropVessel(vesselId, target) and onDropChemical(chemicalId, vesselId) are
 * called for permitted drops only; every operation is also available from the panels.
 */
export default function Bench({ run, selected, fx, bottles, dragChemical, onSelect, onDropVessel, onDropChemical, onPickChemical, onWear, onRefuse }) {
  const { world, ds } = run
  const api = useRef(null), controls = useRef(null)
  const [drag, setDrag] = useState(null) // { item, x, y, z, target, html }
  const [finished, setFinished] = useState(0)
  const dragRef = useRef(null)
  const places = placeVessels(world)
  const latest = useRef(null)
  latest.current = { world, ds, places, onSelect, onDropVessel, onDropChemical, onRefuse }

  useEffect(() => { if (!fx) return undefined; const t = setTimeout(() => setFinished(fx.id), FX_MS); return () => clearTimeout(t) }, [fx])
  const live = fx && fx.id !== finished && performance.now() - fx.at < FX_MS ? fx : null

  /** What is under the pointer: a container first, then a station, then the bench. */
  const targetAt = useCallback((cx, cy, item) => {
    const { world: w, ds: d, places: p } = latest.current
    if (!api.current) return null
    let best = null
    const near = (found, dist, reach) => { if (dist < reach && (!best || dist < best.dist)) best = { ...found, dist } }
    for (const id of w.order) if (id !== item.vesselId) near({ vesselId: id }, api.current.distance(cx, cy, p[id], vesselHeight(w.vessels[id].type)), 40)
    if (!best && item.kind === 'vessel') {
      const burette = w.vessels[item.vesselId].type === 'burette'
      for (const id of USABLE_STATIONS) {
        if ((id === 'burette') !== burette && ['burette', 'titration'].includes(id)) continue
        const s = STATION_AT[id]
        near({ station: id }, api.current.distance(cx, cy, [s.x, 0, s.z], id === 'burette' ? 7 : s.y + 0.5), 55)
      }
    }
    if (!best && item.kind === 'vessel') { const at = api.current.onBench(cx, cy); if (at) best = { bench: true, ...clampToBench(at) } }
    return best && { ...best, ...canDrop(w, item, best, d) }
  }, [])

  const finish = useCallback((item, target) => {
    const c = latest.current
    if (!target) { if (item.kind === 'chemical') c.onRefuse('Drop chemicals into a container.'); return }
    if (!target.ok) { if (target.reason) c.onRefuse(target.reason); return }
    if (item.kind === 'chemical') c.onDropChemical(item.chemicalId, target.vesselId)
    else c.onDropVessel(item.vesselId, target)
  }, [])

  const begin = useCallback((e, item, onClick) => {
    if (e.button > 0) return
    e.stopPropagation()
    const x0 = e.clientX, y0 = e.clientY
    if (controls.current) controls.current.enabled = false
    const move = (ev) => {
      if (!dragRef.current && Math.hypot(ev.clientX - x0, ev.clientY - y0) < DRAG_PX) return
      const at = api.current?.onBench(ev.clientX, ev.clientY)
      dragRef.current = { item, x: at?.x ?? 0, y: Math.max(0, at?.y ?? 0), z: at?.z ?? 0, target: targetAt(ev.clientX, ev.clientY, item) }
      setDrag(dragRef.current)
    }
    const end = (ev) => {
      for (const [k, f] of [['pointermove', move], ['pointerup', end], ['pointercancel', end]]) window.removeEventListener(k, f)
      if (controls.current) controls.current.enabled = true
      const d = dragRef.current
      dragRef.current = null; setDrag(null)
      if (ev.type === 'pointercancel') return
      if (d) finish(d.item, d.target); else onClick()
    }
    for (const [k, f] of [['pointermove', move], ['pointerup', end], ['pointercancel', end]]) window.addEventListener(k, f)
  }, [targetAt, finish])

  const htmlDrag = {
    onDragOver: (e) => {
      if (!dragChemical) return
      e.preventDefault(); e.dataTransfer.dropEffect = 'copy'
      const target = targetAt(e.clientX, e.clientY, { kind: 'chemical', chemicalId: dragChemical })
      setDrag((d) => (d?.html && d.target?.vesselId === target?.vesselId ? d : { html: true, item: { kind: 'chemical' }, target }))
    },
    onDragLeave: () => setDrag(null),
    onDrop: (e) => {
      const chemicalId = e.dataTransfer.getData(CHEMICAL_MIME)
      setDrag(null)
      if (!chemicalId) return
      e.preventDefault()
      const item = { kind: 'chemical', chemicalId }
      finish(item, targetAt(e.clientX, e.clientY, item))
    },
  }

  // A probe stays in the container for two minutes of laboratory time after a reading.
  const probes = {}
  for (const instrument of ['ph', 'thermometer']) {
    const r = world.readings.findLast((x) => x.instrument === instrument)
    if (r && world.time - r.t < 120) (probes[r.vesselId] ||= []).push(instrument)
  }

  const to = live && world.vessels[live.toId] ? live.toId : null
  const mouth = to && [places[to][0], places[to][1] + vesselHeight(world.vessels[to].type) + (live.filtered ? 0.6 : 0.22), places[to][2]]
  const surface = to && places[to][1] + Math.max(0.05, liquidView(world.vessels[to], ds).height * CM)
  const source = live?.kind === 'pour' && to ? world.vessels[live.fromId] : null
  const tap = source && ['burette', 'sepFunnel'].includes(source.type)
  const pouring = source && !tap ? { x: mouth[0] - 0.02, y: mouth[1] + 0.08 - Math.cos(TILT) * vesselHeight(source.type), z: mouth[2], reach: Math.sin(TILT) * vesselHeight(source.type) + Math.cos(TILT) * rimRadius(source.type), angle: TILT } : null

  const zoom = (k) => { const c = controls.current; if (!c) return; const d = c.object.position.clone().sub(c.target); d.setLength(Math.max(c.minDistance, Math.min(c.maxDistance, d.length() * k))); c.object.position.copy(c.target).add(d); c.update() }
  const focus = () => {
    const c = controls.current
    if (!c) return
    const v = selected?.kind === 'vessel' ? world.vessels[selected.id] : null
    const s = selected?.kind === 'station' ? STATION_AT[selected.id] : null
    if (!v && !s) { c.reset(); return }
    const [x, y, z] = v ? places[v.id] : [s.x, s.y, s.z], h = v ? vesselHeight(v.type) : 1
    c.target.set(x, y + h / 2, z); c.object.position.set(x + 0.3, y + h / 2 + 0.9 + h * 0.2, z + 2 + h * 1.5); c.update()
  }
  const place = (t) => (t.vesselId ? world.vessels[t.vesselId]?.label : t.station ? 'this station' : 'the bench')

  return (
    <div className='relative h-full w-full' {...htmlDrag}>
      <Stage controls={controls} half={6.2} label='Laboratory bench in 3D. All operations are also available in the side panels.' onPointerMissed={() => onSelect(null)}>
        <Pointer api={api} />
        <Stations world={world} ds={ds} rows={Math.ceil(tubesInRack(world) / 7)} target={drag?.target} selected={selected} onSelect={onSelect} onWear={onWear} />
        <ReagentShelf bottles={bottles} onBottleDown={(e, b) => begin(e, { kind: 'chemical', chemicalId: b.id }, () => onPickChemical(b.id))} />
        {world.order.map((id) => {
          const dragging = drag?.item.vesselId === id
          return (
            <Vessel key={id} vessel={world.vessels[id]} ds={ds} position={dragging ? [drag.x, drag.y, drag.z] : places[id]} dragging={dragging} probes={probes[id]} selected={selected?.kind === 'vessel' && selected.id === id}
              highlight={drag?.target?.vesselId === id ? (drag.target.ok ? 'ok' : 'no') : null} pouring={source?.id === id ? pouring : null} open={source?.id === id}
              handlers={{ onPointerDown: (e) => begin(e, { kind: 'vessel', vesselId: id }, () => onSelect({ kind: 'vessel', id })), onClick: (e) => e.stopPropagation(), onPointerOver: (e) => { e.stopPropagation(); document.body.style.cursor = 'grab' }, onPointerOut: () => { document.body.style.cursor = '' } }} />
          )
        })}
        {drag?.item.kind === 'chemical' && !drag.html && <mesh position={[drag.x, drag.y + 0.4, drag.z]} raycast={none}><cylinderGeometry args={[0.2, 0.2, 0.6, 20]} /><meshStandardMaterial color='#9cc3f2' transparent opacity={0.8} /></mesh>}
        {live?.kind === 'add' && to && <Tool form={live.form} at={mouth} />}
        {live?.kind === 'add' && to && live.form !== 'gas' && <Falling fx={live} from={mouth} floorY={surface} grains={live.form === 'solid'} drops={live.form === 'drops'} />}
        {source && <Falling fx={live} from={tap ? [places[source.id][0], places[source.id][1] - 0.42, places[source.id][2]] : mouth} floorY={surface} />}
        {live?.filtered && to && <Funnel at={[mouth[0], mouth[1] - 0.38, mouth[2]]} />}
      </Stage>
      <BenchThermalHUD world={world} selected={selected} />
      <div className='absolute right-2 bottom-2 flex gap-1 rounded-md border bg-white/90 p-1 text-sm shadow-sm'>
        <button type='button' className='h-8 w-8 rounded hover:bg-accent' aria-label='Zoom in' onClick={() => zoom(0.8)}>+</button>
        <button type='button' className='h-8 w-8 rounded hover:bg-accent' aria-label='Zoom out' onClick={() => zoom(1.25)}>−</button>
        <button type='button' className='h-8 rounded px-2 hover:bg-accent' onClick={focus}>{selected ? 'Focus' : 'Reset view'}</button>
      </div>
      {drag?.target && <p className={`pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 rounded-md px-3 py-1.5 text-sm font-medium text-white shadow ${drag.target.ok ? 'bg-emerald-700' : 'bg-red-700'}`}>{drag.target.ok ? `Release over ${place(drag.target)}` : drag.target.reason || 'Not possible here'}</p>}
    </div>
  )
}
