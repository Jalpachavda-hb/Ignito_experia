/** Geometry built from the engine's vessel profiles, so the drawn glass is the glass that is calculated. */
import * as THREE from 'three'
import { VESSELS, heightForVolume, radiusAtHeight } from '@chemistry/data/equipment.js'
import { columnProfile } from '@chemistry/engine/LiquidVisualizationEngine.js'

/** Profiles are in cm; the scene uses decimetres. */
export const CM = 0.1
const SEG = 40
const cache = new Map()
const once = (key, make) => { if (!cache.has(key)) cache.set(key, make()); return cache.get(key) }

export const vesselHeight = (type) => { const p = VESSELS[type].profile; return p[p.length - 1][0] * CM }
export const rimRadius = (type) => { const p = VESSELS[type].profile; return p[p.length - 1][1] * CM }
export const maxRadius = (type) => Math.max(...VESSELS[type].profile.map(([, r]) => r)) * CM

/** Glass wall with real thickness: up the inside, over the rim and down the outside. */
export const glassGeometry = (type) => once(`glass:${type}`, () => {
  const { profile, wall, rim } = VESSELS[type]
  const outer = profile.map(([h, r]) => [r + wall, h])
  const top = profile[profile.length - 1]
  const lip = rim ? [[top[1] + wall * 2.4, top[0] - wall], [top[1] + wall * 2.4, top[0] + wall * 0.6]] : [[top[1] + wall * 0.7, top[0] + wall * 0.6]]
  const pts = [[0, 0], ...profile.map(([h, r]) => [r, h]), ...lip.reverse(), ...outer.reverse(), [outer[outer.length - 1][0], -wall], [0, -wall]]
  const g = new THREE.LatheGeometry(pts.map(([r, h]) => new THREE.Vector2(r * CM, h * CM)), SEG)
  if (VESSELS[type].spout) {
    // A pouring lip: the rim is pulled outwards over a narrow sector.
    const p = g.attributes.position, H = top[0] * CM
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), r = Math.hypot(x, z)
      if (y < H * 0.9 || r < 0.01) continue
      const near = Math.max(0, 1 - Math.abs(Math.atan2(z, x)) / 0.35)
      const pull = 1 + 0.16 * near * near * ((y - H * 0.9) / (H * 0.1))
      p.setX(i, x * pull); p.setZ(i, z * pull)
    }
    g.computeVertexNormals()
  }
  return g
})

/** Graduation rings with the longer, labelled marks at their true calculated heights. */
export const graduationMarks = (type) => once(`marks:${type}`, () => {
  const v = VESSELS[type]
  const list = v.graduations || (v.mark ? [v.mark] : [])
  return list.map((ml) => { const h = heightForVolume(type, v.inverted ? v.capacityMl - ml : ml); return { ml, y: h * CM, r: (radiusAtHeight(type, h) + v.wall + 0.02) * CM } })
})

/**
 * Liquid between two heights: the wall follows the glass and the surface has a meniscus, a stirring
 * vortex and a tilt while the vessel moves. Every radius stays inside the inner glass wall.
 */
export function liquidGeometry(type, from, to, { surface = true, meniscus = 0.06, vortex = 0, tiltX = 0, tiltZ = 0 } = {}) {
  const wall = columnProfile(type, from, Math.max(to, from + 0.01))
  const R = wall[wall.length - 1][0]
  const max = VESSELS[type].profile[VESSELS[type].profile.length - 1][0]
  const depth = to - from
  const dip = Math.min(vortex, depth * 0.55)
  const lift = Math.min(meniscus, depth * 0.4, max - to)
  const rings = [[0, from], ...wall.slice(0, -1), [R, to + lift]]
  const top = surface ? [0.94, 0.8, 0.6, 0.35, 0].map((k) => [R * k, to + lift * k ** 10 - dip * (1 - k * k)]) : [[0, to]]
  const bottomCount = rings.length
  const all = [...rings, ...top]
  const pos = [], index = []
  all.forEach(([r, h], ring) => {
    const tilted = ring >= bottomCount - 1
    for (let s = 0; s <= SEG; s++) {
      const a = (s / SEG) * Math.PI * 2, x = r * Math.cos(a), z = r * Math.sin(a)
      const y = tilted ? Math.max(from + 0.005, Math.min(max, h + x * tiltX + z * tiltZ)) : h
      pos.push(x * CM, y * CM, z * CM)
    }
  })
  const row = SEG + 1
  for (let ring = 0; ring < all.length - 1; ring++) for (let s = 0; s < SEG; s++) {
    const a = ring * row + s, b = a + row
    index.push(a, b, a + 1, b, b + 1, a + 1)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(index)
  g.computeVertexNormals()
  return g
}

const canvasTexture = (w, h, draw) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h
  draw(c.getContext('2d'), w, h)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4
  return t
}
/** Small printed or lit text on equipment, drawn locally so no font is downloaded. */
export const textTexture = (text, { w = 256, h = 96, color = '#14202e', background = null, size = 56, align = 'center', mono = false } = {}) =>
  canvasTexture(w, h, (c) => {
    if (background) { c.fillStyle = background; c.fillRect(0, 0, w, h) }
    c.fillStyle = color; c.textAlign = align; c.textBaseline = 'middle'
    const lines = String(text).split('\n')
    let px = size
    const font = () => { c.font = `600 ${px}px ${mono ? 'Consolas, Menlo, monospace' : 'system-ui, sans-serif'}` }
    font()
    while (px > 12 && lines.some((l) => c.measureText(l).width > w - 16)) { px -= 2; font() }
    lines.forEach((l, i) => c.fillText(l, align === 'center' ? w / 2 : 8, (h * (i + 0.5)) / lines.length))
  })
export const markTexture = (text) => once(`mark:${text}`, () => textTexture(text, { w: 96, h: 48, size: 34, color: '#ffffff' }))
export const puffTexture = () => once('puff', () => canvasTexture(64, 64, (c) => {
  const g = c.createRadialGradient(32, 32, 0, 32, 32, 32)
  g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(1, 'rgba(255,255,255,0)')
  c.fillStyle = g; c.fillRect(0, 0, 64, 64)
}))

const material = (key, make) => once(`mat:${key}`, make)
export const glassMaterial = () => material('glass', () => new THREE.MeshPhysicalMaterial({
  color: '#8abce0',
  emissive: '#dbeafe',
  emissiveIntensity: 0.08,
  transparent: true,
  opacity: 0.28,
  roughness: 0.03,
  metalness: 0.08,
  ior: 1.52,
  reflectivity: 1.0,
  clearcoat: 1.0,
  clearcoatRoughness: 0.02,
  envMapIntensity: 2.3,
  side: THREE.DoubleSide,
  depthWrite: false,
}))
export const glassEdgeMaterial = () => material('glassEdge', () => new THREE.MeshPhysicalMaterial({
  color: '#3f769f',
  emissive: '#6aa3cc',
  emissiveIntensity: 0.14,
  transparent: true,
  opacity: 0.62,
  roughness: 0.04,
  metalness: 0.18,
  clearcoat: 1.0,
  clearcoatRoughness: 0.02,
  envMapIntensity: 2.4,
  depthWrite: false,
}))
export const glassShineMaterial = () => material('glassShine', () => new THREE.MeshBasicMaterial({
  color: '#ffffff',
  transparent: true,
  opacity: 0.42,
  depthWrite: false,
  side: THREE.DoubleSide,
}))
export const porcelain = () => material('porcelain', () => new THREE.MeshPhysicalMaterial({ color: '#f7f5ef', roughness: 0.35, clearcoat: 0.6, side: THREE.DoubleSide }))
export const steel = () => material('steel', () => new THREE.MeshStandardMaterial({ color: '#aab4be', roughness: 0.28, metalness: 0.9 }))
export const darkSteel = () => material('dark', () => new THREE.MeshStandardMaterial({ color: '#4b5663', roughness: 0.45, metalness: 0.6 }))
export const casing = () => material('casing', () => new THREE.MeshStandardMaterial({ color: '#e6ebf0', roughness: 0.5, metalness: 0.05 }))
export const casingBlue = () => material('blue', () => new THREE.MeshStandardMaterial({ color: '#1b5fbe', roughness: 0.45, metalness: 0.1 }))
export const rubber = () => material('rubber', () => new THREE.MeshStandardMaterial({ color: '#2b323b', roughness: 0.85 }))
