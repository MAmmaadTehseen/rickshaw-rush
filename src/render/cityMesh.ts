import * as THREE from 'three'
import { type Building, CANAL, City, FRONT, RAIL, ROAD_HALF, XS, ZS } from '../sim/city'
import { inBox } from '../sim/math'
import { Rng } from '../sim/rng'
import { paint } from './look'
import { Mesher } from './mesher'
import { Signs } from './signs'

const WALLS = ['#e8c07d', '#d98f6a', '#7fb8ad', '#f0dcb4', '#d9748a', '#8fa9cf', '#e6a04e', '#c9d3a1', '#c46a4c', '#efe6d2', '#9a83b8', '#5fa3a0']
const TRIM = ['#fff3d8', '#8c3b35', '#2f6f6b', '#f2b632', '#5a4a78']
const CLOTH = ['#e8455a', '#f2b632', '#2fa39a', '#f7f0e0', '#6b5bd0', '#f0803c', '#3f78c9']
const AWNING = ['#d8433f', '#1f8a80', '#f0a02f', '#6a4aa8', '#2f7fc0']
const LIT = ['#ffd98a', '#ffc46b', '#ffe9b8', '#a8e0ff']

/** Everything that stands still. The drawing follows the plan in sim/city.ts and adds nothing a rickshaw could hit. */
export function drawCity(city: City): { group: THREE.Group; poles: { x: number; z: number }[] } {
  const group = new THREE.Group(), rng = new Rng('drawn'), chunks = new Map<string, Mesher>()
  const at = (x: number, z: number) => { const k = `${Math.floor(x / 90)},${Math.floor(z / 90)}`; return chunks.get(k) ?? chunks.set(k, new Mesher()).get(k)! }
  const signs = new Signs([...city.places.map((p) => p.name)])

  const floor = new THREE.Mesh(drawGround(city), paint); floor.receiveShadow = true; group.add(floor)
  for (const b of city.buildings) drawHouse(at((b.box.x0 + b.box.x1) / 2, (b.box.z0 + b.box.z1) / 2), b, city, rng, signs)
  for (const t of city.trees) drawTree(at(t.x, t.z), t.x, t.z, t.size, rng)
  for (const p of city.places) drawShop(at(p.x, p.z), p, rng, signs)
  const poles = drawPoles(city, at, group)
  drawRailway(at)
  for (const m of chunks.values()) { const mesh = new THREE.Mesh(m.build(), paint); mesh.castShadow = mesh.receiveShadow = true; group.add(mesh) }
  group.add(signs.build())
  group.traverse((o) => { o.matrixAutoUpdate = false })
  return { group, poles }
}

const flat = (m: Mesher, x0: number, z0: number, x1: number, z1: number, y: number, color: string) => m.quad([[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]], color)

function drawGround(city: City) {
  const m = new Mesher(), b = city.bounds, far = 420
  flat(m, b.x0 - far, b.z0 - far, b.x1 + far, b.z1 + far, -0.06, '#a98a63')
  flat(m, b.x0, b.z0, b.x1, b.z1, -0.03, '#b89a72')
  // Garden, open ground, canal.
  flat(m, XS[0] - FRONT, CANAL.z1 + 0.6, RAIL.x0, ZS[3] - FRONT, 0, '#7f9c4e'); flat(m, RAIL.x1, CANAL.z1 + 0.6, XS[6] + FRONT, ZS[3] - FRONT, 0, '#7f9c4e')
  flat(m, XS[2] + ROAD_HALF, ZS[3] + ROAD_HALF, XS[3] - ROAD_HALF, ZS[5] - ROAD_HALF, 0, '#a99a55'); flat(m, XS[2] + 20, ZS[3] + 24, XS[3] - 20, ZS[5] - 24, 0.01, '#b5a25f')
  flat(m, b.x0 - far, CANAL.z0 + 0.5, b.x1 + far, CANAL.z1 - 0.5, 0, '#2f7f86')
  for (let i = 0; i < 90; i++) { const x = b.x0 + ((i * 47.3) % (b.x1 - b.x0)), z = CANAL.z0 + 2 + ((i * 7.7) % 10); flat(m, x, z, x + 3 + (i % 4), z + 0.16, 0.02, '#69b3b0') }

  for (const e of city.edges) {
    const a = city.nodes[e.a], q = city.nodes[e.b], h = e.half, side = (y: number, from: number, to: number, lo: number, hi: number, color: string) => (e.axis === 'h' ? flat(m, a.x + from, a.z + lo, a.x + to, a.z + hi, y, color) : flat(m, a.x + lo, a.z + from, a.x + hi, a.z + to, y, color))
    if (e.kind === 'lane') { side(0.02, 0, e.length, -h - 0.6, h + 0.6, e.bridge ? '#8a6242' : e.name === 'the maidan track' ? '#c2a878' : '#a8705a'); if (!e.bridge) for (let s = 1.5; s < e.length; s += 3) side(0.025, s, s + 0.14, -h, h, '#8f5c4a'); else for (let s = 0; s < e.length; s += 0.9) side(0.03, s, s + 0.1, -h, h, '#6d4a30'); continue }
    // Pavement, road, kerb, middle line.
    if (!e.bridge) side(0.015, 0, e.length, -FRONT, FRONT, '#c9ad88')
    side(0.03, -h, e.length + h, -h, h, '#5a5560')
    for (const s of [-1, 1]) for (let k = a.r; k < e.length - q.r; k += 2.4) side(0.045, k, Math.min(k + 1.2, e.length - q.r), s * h - 0.16, s * h + 0.16, k % 4.8 < 2.4 ? '#efe3c8' : '#d9a036')
    for (let k = a.r + 4; k < e.length - q.r - 4; k += 6) side(0.045, k, k + 2.6, -0.09, 0.09, '#d8ccb4')
    for (const [n, from] of [[a, a.r - 1.8], [q, e.length - q.r + 0.1]] as const) if (n.lights) for (let k = -h + 0.9; k < h - 0.5; k += 1.5) side(0.05, from - 1.2, from + 1.4, k, k + 0.75, '#e9dcc0')
  }
  for (const n of city.nodes) if (n.r) flat(m, n.x - ROAD_HALF, n.z - ROAD_HALF, n.x + ROAD_HALF, n.z + ROAD_HALF, 0.04, '#5a5560')
  return m.build()
}

/** Is there room in front of this side of a house, or does another one stand against it? */
function open(city: City, x: number, z: number) { return !city.near({ x, z }).some((s) => inBox(s, { x, z })) }

function drawHouse(m: Mesher, b: Building, city: City, rng: Rng, signs: Signs) {
  const { x0, z0, x1, z1 } = b.box, w = x1 - x0, d = z1 - z0, h = b.height, wall = WALLS[Math.floor(b.tone * WALLS.length)], trim = TRIM[Math.floor(b.roof * TRIM.length)]
  const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2
  m.moveTo()
  const top = new THREE.Color(wall).lerp(new THREE.Color('#b9a58c'), 0.55)
  m.box(x0, 0, z0, x1, h, z1, wall, { top })
  // A low wall round the roof.
  for (const [a, c, e, f] of [[x0, z0, x1, z0 + 0.25], [x0, z1 - 0.25, x1, z1], [x0, z0, x0 + 0.25, z1], [x1 - 0.25, z0, x1, z1]]) m.box(a, h, c, e, h + 0.55, f, trim, { top: wall })

  const sides: { nx: number; nz: number; x: number; z: number; long: number }[] = [
    { nx: 0, nz: 1, x: mx, z: z1, long: w }, { nx: 0, nz: -1, x: mx, z: z0, long: w }, { nx: 1, nz: 0, x: x1, z: mz, long: d }, { nx: -1, nz: 0, x: x0, z: mz, long: d },
  ]
  const floors = Math.max(1, Math.round((h - 0.8) / 3.1))
  for (const s of sides) {
    if (!open(city, s.x + s.nx * 1.2, s.z + s.nz * 1.2)) continue
    const yaw = Math.atan2(s.nx, s.nz), gap = 2.6, count = Math.max(1, Math.floor((s.long - 1.2) / gap))
    m.moveTo(s.x, 0, s.z, yaw)
    for (let f = 1; f < floors; f++) {
      m.block(0, f * 3.1 + 0.15, 0.08, s.long, 0.18, 0.16, trim)
      for (let i = 0; i < count; i++) {
        const x = (i - (count - 1) / 2) * gap, y = f * 3.1 + 1.65, on = rng.chance(0.62)
        m.block(x, y, 0.03, 1.15, 1.45, 0.06, trim)
        m.quad([[x - 0.45, y - 0.6, 0.075], [x + 0.45, y - 0.6, 0.075], [x + 0.45, y + 0.6, 0.075], [x - 0.45, y + 0.6, 0.075]], on ? rng.pick(LIT) : '#3b4658', on ? 0.85 : 0)
        if (rng.chance(0.12)) { m.block(x, y - 0.95, 0.5, 1.7, 0.12, 0.9, trim); m.block(x, y - 0.5, 0.92, 1.7, 0.8, 0.06, wall) }
        else if (rng.chance(0.1)) m.block(x + 0.1, y - 1, 0.35, 0.9, 0.6, 0.6, '#cfd2cf')
      }
    }
    // The ground floor: shutters, doors and awnings.
    for (let i = 0; i < Math.max(1, Math.floor(s.long / 4.2)); i++) {
      const n = Math.max(1, Math.floor(s.long / 4.2)), x = (i - (n - 1) / 2) * 4.2, shop = rng.chance(0.55)
      if (shop) {
        const glow = rng.chance(0.75), colour = rng.pick(AWNING)
        m.block(x, 1.2, 0.04, 3.2, 2.4, 0.08, '#5b4034')
        m.quad([[x - 1.45, 0.15, 0.09], [x + 1.45, 0.15, 0.09], [x + 1.45, 2.25, 0.09], [x - 1.45, 2.25, 0.09]], glow ? '#ffcf87' : '#8f959c', glow ? 0.8 : 0)
        for (let k = 0; k < 4; k++) m.quad([[x - 1.7 + k * 0.85, 2.2, 1.35], [x - 0.85 + k * 0.85, 2.2, 1.35], [x - 0.85 + k * 0.85, 2.75, 0.05], [x - 1.7 + k * 0.85, 2.75, 0.05]], k % 2 ? '#f6ecd6' : colour)
        if (rng.chance(0.42)) { const p = new THREE.Vector3(x, 3.1, 0.22).applyMatrix4(m.at); signs.hang(rng.pick(signs.extra), p.x, p.y, p.z, s.nx, s.nz, 3.4) }
      } else { m.block(x, 1.1, 0.04, 1.2, 2.2, 0.08, rng.pick(['#3f7d73', '#7d4a3a', '#446a9c', '#9c3b46'])); m.quad([[x + 1.1, 1.2, 0.05], [x + 1.9, 1.2, 0.05], [x + 1.9, 2.1, 0.05], [x + 1.1, 2.1, 0.05]], '#ffd890', rng.chance(0.6) ? 0.8 : 0) }
    }
  }
  m.moveTo()
  if (b.landmark) return drawLandmark(m, b, mx, mz, signs)
  // Life on the roof.
  if (rng.chance(0.55)) { const x = x0 + rng.range(1.4, Math.max(1.5, w - 1.4)), z = z0 + rng.range(1.4, Math.max(1.5, d - 1.4)); m.tube(x, h + 0.3, z, 0.65, 0.65, 1.1, 8, rng.pick(['#2f6fb0', '#20262e', '#cfd5d8'])); m.block(x, h + 0.15, z, 1, 0.3, 1, '#8d7a66') }
  if (w > 6 && d > 6 && rng.chance(0.5)) m.box(x0 + 0.6, h, z0 + 0.6, x0 + 3, h + 2.1, z0 + 3.2, trim, { top })
  if (w > 7 && rng.chance(0.4)) {
    const z = mz + rng.range(-1, 1), a = mx - 2.6
    m.block(a, h + 0.8, z, 0.08, 1.6, 0.08, '#6b4e3a'); m.block(a + 5.2, h + 0.8, z, 0.08, 1.6, 0.08, '#6b4e3a')
    for (let i = 0; i < 5; i++) m.block(a + 0.6 + i, h + 1.05, z, 0.8, 0.9, 0.04, rng.pick(CLOTH))
  }
  if (rng.chance(0.3)) m.block(mx + rng.range(-1, 1), h + 0.35, mz + rng.range(-2, 2), 1.9, 0.16, 1, '#c08a4c')
  if (rng.chance(0.25)) { m.tube(x1 - 1, h, z1 - 1, 0.05, 0.05, 1.2, 4, '#777'); m.tube(x1 - 1, h + 1.1, z1 - 1, 0.1, 0.55, 0.25, 8, '#d9d9d2') }
}

function drawLandmark(m: Mesher, b: Building, x: number, z: number, signs: Signs) {
  const h = b.height
  if (b.landmark === 'clock') {
    m.box(x - 2.2, h, z - 2.2, x + 2.2, h + 11, z + 2.2, '#c2554a', { top: '#f6e7c8' })
    for (const y of [h + 0.2, h + 7.2, h + 10.8]) m.block(x, y, z, 4.9, 0.4, 4.9, '#f6e7c8')
    for (const [nx, nz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) { m.moveTo(x + nx * 2.24, h + 9, z + nz * 2.24, Math.atan2(nx, nz)); m.block(0, 0, 0.03, 2.8, 2.8, 0.06, '#f6e7c8'); m.block(0, 0, 0.07, 2.3, 2.3, 0.05, '#fff3c4', 1); m.block(0.25, 0.3, 0.12, 0.14, 1, 0.04, '#222'); m.block(-0.3, 0.05, 0.12, 0.8, 0.14, 0.04, '#222') }
    m.moveTo(); m.tube(x, h + 11, z, 2.2, 0, 3.4, 8, '#1f8a80'); m.tube(x, h + 14, z, 0.08, 0.02, 1.6, 4, '#f2b632')
  } else if (b.landmark === 'tank') {
    for (const [dx, dz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) m.block(x + dx, h + 4, z + dz, 0.4, 8, 0.4, '#9aa0a6')
    m.tube(x, h + 8, z, 3.4, 3.8, 3.4, 12, '#e9ddc2'); m.tube(x, h + 9.2, z, 3.75, 3.85, 0.7, 12, '#d8433f'); m.tube(x, h + 11.4, z, 3.8, 0, 1.4, 12, '#2f6f6b')
  } else if (b.landmark === 'station') {
    m.tube(x - 3, h, z, 1.6, 0, 3, 8, '#8c3b35'); m.tube(x + 3, h, z, 1.6, 0, 3, 8, '#8c3b35'); m.block(x, h + 1, z, 5, 2, 3, '#e8c07d'); m.block(x, h + 1.2, z + 1.55, 1.4, 1.4, 0.1, '#fff3c4', 1)
  } else {
    m.block(x, h + 1.6, b.box.z1 + 0.2, b.box.x1 - b.box.x0, 4.4, 0.5, '#5a1f5e'); for (let i = 0; i < 9; i++) m.block(b.box.x0 + 0.7 + (i * (b.box.x1 - b.box.x0 - 1.4)) / 8, h + 3.9, b.box.z1 + 0.5, 0.35, 0.35, 0.2, '#ffd257', 1)
    signs.hang('Chaandni Cinema', x, h + 1.8, b.box.z1 + 0.52, 0, 1, (b.box.x1 - b.box.x0) * 0.9)
  }
  m.moveTo()
}

/** A place that has work to give: a stall with a sign and its goods outside. */
function drawShop(m: Mesher, p: City['places'][number], rng: Rng, signs: Signs) {
  const x = p.x + p.nx * 2.25, z = p.z + p.nz * 2.25, yaw = Math.atan2(-p.nx, -p.nz), colour = AWNING[p.id % AWNING.length]
  m.moveTo(x, 0, z, yaw)
  for (const s of [-1, 1]) m.block(s * 2.6, 1.7, 0.75, 0.1, 3.4, 0.1, '#6b4e3a')
  for (let k = 0; k < 8; k++) m.quad([[-2.8 + k * 0.7, 3.2, 1.1], [-2.1 + k * 0.7, 3.2, 1.1], [-2.1 + k * 0.7, 3.9, -0.2], [-2.8 + k * 0.7, 3.9, -0.2]], k % 2 ? '#fff3d8' : colour, 0.25)
  m.block(0, 0.5, 0.2, 4.6, 1, 0.6, '#7d5a3e')
  for (let i = 0; i < 6; i++) m.block(-1.9 + i * 0.76, 1.15, 0.2, 0.55, 0.35, 0.45, rng.pick(CLOTH))
  for (let i = 0; i < 7; i++) m.ball(-2.7 + i * 0.9, 3.05, 1.15, 0.1, '#ffd98a', 1, 1)
  signs.hang(p.name, x - p.nx * 0.6, 4.6, z - p.nz * 0.6, -p.nx, -p.nz, 7.2, 0.5)
  m.moveTo()
}

function drawTree(m: Mesher, x: number, z: number, size: number, rng: Rng) {
  const h = 2.4 * size, green = rng.pick(['#4f8a3f', '#5f9a47', '#3f7a4a', '#6d9b3a'])
  m.moveTo(); m.tube(x, 0, z, 0.28, 0.18, h, 5, '#6e4a33')
  m.ball(x, h + 1, z, 1.9 * size, green, 0.75); m.ball(x + 0.9 * size, h + 0.5, z + 0.5, 1.2 * size, green, 0.8); m.ball(x - 0.7 * size, h + 1.8, z - 0.4, 1.1 * size, '#79ad52', 0.8)
}

/** Lamp posts against the houses, with the wires that belong between them. */
function drawPoles(city: City, at: (x: number, z: number) => Mesher, group: THREE.Group) {
  const poles: { x: number; z: number }[] = [], wires: number[] = []
  for (const e of city.edges) {
    if (e.kind !== 'road' || e.bridge) continue
    let last: THREE.Vector3 | null = null
    for (let s = 14, i = 0; s < e.length - 10; s += 21, i++) {
      const p = city.at(e, s, 9.5)
      if (Math.abs(p.x - RAIL.x) < 7 || city.places.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 4.5) || !open(city, p.x, p.z)) { last = null; continue }
      const m = at(p.x, p.z), [dx, dz] = e.axis === 'h' ? [0, -1] : [-1, 0]
      m.moveTo(); m.tube(p.x, 0, p.z, 0.11, 0.08, 6.4, 5, '#5c5a5f'); m.block(p.x + dx * 0.8, 6.3, p.z + dz * 0.8, 0.1 + Math.abs(dx) * 1.6, 0.1, 0.1 + Math.abs(dz) * 1.6, '#5c5a5f'); m.block(p.x + dx * 1.6, 6.15, p.z + dz * 1.6, 0.5, 0.22, 0.5, '#ffdf9e', 1)
      poles.push({ x: p.x + dx * 1.6, z: p.z + dz * 1.6 })
      const top = new THREE.Vector3(p.x, 6.2, p.z)
      if (last) for (const k of [0, 0.25, 0.6]) for (let j = 0; j < 6; j++) for (const t of [j / 6, (j + 1) / 6]) wires.push(last.x + (top.x - last.x) * t + dz * k, 6.2 - k - Math.sin(t * Math.PI) * (0.5 + k), last.z + (top.z - last.z) * t + dx * k)
      last = top
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(wires, 3))
  group.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#2a2630' })))
  return poles
}

function drawRailway(at: (x: number, z: number) => Mesher) {
  const z0 = ZS[0] - 60, z1 = ZS[5] + 60, solid = (z: number) => !RAIL.rows.some((r) => Math.abs(z - ZS[r]) < ROAD_HALF + 0.6)
  for (let z = z0; z < z1; z += 1.5) {
    const m = at(RAIL.x, z).moveTo()
    if (z > CANAL.z0 - 1 && z < CANAL.z1 + 1) m.block(RAIL.x, 0.03, z + 0.75, 6, 0.3, 1.5, '#7d3b32')
    else if (solid(z + 0.75)) m.block(RAIL.x, 0.02, z + 0.75, 5, 0.2, 1.5, '#8d8076')
    m.block(RAIL.x, 0.1, z + 0.4, 2.6, 0.12, 0.4, '#5c4436')
    for (const s of [-1, 1]) {
      m.block(RAIL.x + s * 0.8, 0.17, z + 0.75, 0.1, 0.12, 1.5, '#c8c4c0')
      if (solid(z + 0.75)) { m.block(RAIL.x + s * 5, 0.55, z + 0.1, 0.14, 1.1, 0.14, '#efe3c8'); m.block(RAIL.x + s * 5, 0.8, z + 0.75, 0.06, 0.1, 1.5, '#d8433f') }
    }
  }
  // Railings along the canal.
  const gaps = [...[1, 3, 5].map((c) => [XS[c], ROAD_HALF]), [XS[6], 3]]
  for (let x = XS[0] - 26; x < XS[6] + 26; x += 2) {
    if (gaps.some(([g, h]) => Math.abs(x + 1 - g) < h + 0.4) || Math.abs(x + 1 - RAIL.x) < 5) continue
    for (const z of [CANAL.z0, CANAL.z1]) { const m = at(x, z).moveTo(); m.block(x + 1, 0.2, z, 2, 0.4, 0.7, '#d9c7a4'); m.block(x + 0.2, 0.75, z, 0.16, 0.8, 0.16, '#1f8a80'); m.block(x + 1, 1.1, z, 2, 0.1, 0.1, '#1f8a80') }
  }
  for (const [g, h] of gaps) for (const s of [-1, 1]) at(g, CANAL.z0).moveTo().box(g + s * h - 0.2, 0, CANAL.z0, g + s * h + 0.2, 0.9, CANAL.z1, h > 4 ? '#e8c07d' : '#8a6242', { top: '#f6e7c8' })
}
