/** Where everything stands. Scene unit = 10 cm; the bench top is y = 0. */
import { STATIONS } from '@chemistry/data/equipment.js'

export const BENCH = { width: 13.8, depth: 6.4 }
/** Position of each station and the height at which a container stands on it. */
export const STATION_AT = {
  mantle: { x: -5.7, z: -1.7, y: 0.4 },
  receiver: { x: -3.8, z: -1.7, y: 0.04 },
  burette: { x: -2.1, z: -1.7, y: 2.3 },
  titration: { x: -2.1, z: -1.7, y: 0.32 },
  burner: { x: -0.25, z: -1.7, y: 1.5 },
  hotplate: { x: 1.6, z: -1.7, y: 0.62 },
  waterbath: { x: 3.55, z: -1.7, y: 0.13 },
  icebath: { x: 5.65, z: -1.7, y: 0.13 },
  balance: { x: 5.7, z: 0.5, y: 0.42 },
  spectro: { x: 5.65, z: 2.2, y: 0.56 },
}
/** The unheated head is shown as part of the mantle set-up, where distillation is actually calculated. */
export const USABLE_STATIONS = Object.keys(STATIONS).filter((id) => STATION_AT[id])

export const RACK = { x: -2.7, z: 0.5, slots: 7, gap: 0.44, row: 0.7 }
const FREE_SLOTS = [0.35, 1.5, 2.55].flatMap((z) => [0, 1, 2, 3, 4].map((i) => ({ x: -0.4 + i * 1.12, z })))
const limit = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
export const clampToBench = ({ x, z }) => ({ x: Number(limit(x, 0.6 - BENCH.width / 2, BENCH.width / 2 - 0.6).toFixed(2)), z: Number(limit(z, -0.4, BENCH.depth / 2 - 0.5).toFixed(2)) })
const standHeight = (type) => ({ burette: 0.5, sepFunnel: 0.5, roundFlask: 0.09 })[type] ?? 0.03

/** Position of every container: its station, where the student put it, or the next free place. */
export function placeVessels(world) {
  const out = {}
  const all = world.order.map((id) => world.vessels[id])
  const moved = all.filter((v) => v.station === 'bench' && (v.x || v.z))
  for (const v of moved) out[v.id] = [v.x, standHeight(v.type), v.z]
  const free = FREE_SLOTS.filter((s) => moved.every((v) => Math.hypot(v.x - s.x, v.z - s.z) > 0.85))
  let tube = 0, slot = 0
  for (const v of all) {
    const at = STATION_AT[v.station]
    if (at) out[v.id] = [at.x, at.y, at.z]
    else if (!out[v.id] && v.type === 'testTube') { const i = tube++; out[v.id] = [RACK.x + ((i % RACK.slots) - 3) * RACK.gap, 0.16, RACK.z + Math.floor(i / RACK.slots) * RACK.row] }
    else if (!out[v.id]) { const s = free[slot] || { x: slot * 0.4 - 6, z: 2.6 }; slot++; out[v.id] = [s.x, standHeight(v.type), s.z] }
  }
  return out
}
export const tubesInRack = (world) => world.order.filter((id) => { const v = world.vessels[id]; return v.type === 'testTube' && v.station === 'bench' && !v.x && !v.z }).length
