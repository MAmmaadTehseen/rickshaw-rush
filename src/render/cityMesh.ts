import * as THREE from 'three'
import { type Building, type City, FRONT, ROAD_HALF, TRACK } from '../sim/city'
import { inBox } from '../sim/math'
import type { Paint } from '../sim/plan'
import { Rng } from '../sim/rng'
import { paint } from './look'
import { Mesher } from './mesher'
import { Signs } from './signs'

/** What a quarter is painted with. The trees match: neem, jacaranda, palms, flame trees. */
interface Palette { walls: string[]; trim: string[]; earth: string; far: string; pavement: string; road: string; garden: string; leaves: string[]; bloom: string; palms: number }
const PALETTES: Record<Paint, Palette> = {
  sunehri: { walls: ['#e8c07d', '#d98f6a', '#7fb8ad', '#f0dcb4', '#d9748a', '#8fa9cf', '#e6a04e', '#c9d3a1', '#c46a4c', '#efe6d2', '#9a83b8', '#5fa3a0'], trim: ['#fff3d8', '#8c3b35', '#2f6f6b', '#f2b632', '#5a4a78'], earth: '#b89a72', far: '#a98a63', pavement: '#c9ad88', road: '#5a5560', garden: '#7f9c4e', leaves: ['#4f8a3f', '#5f9a47', '#3f7a4a', '#6d9b3a'], bloom: '#79ad52', palms: 0.1 },
  neeli: { walls: ['#4f7fc4', '#74aadd', '#a9cfe6', '#e9efe9', '#3a66ab', '#86c2cf', '#f1e6cc', '#5f8fc0', '#4fa3a5', '#c7dbe4'], trim: ['#fff8e6', '#1f3f7a', '#e0a83a', '#2b6f8a', '#b7433f'], earth: '#a79f92', far: '#97907f', pavement: '#b9b9b6', road: '#4f5563', garden: '#6f9c5e', leaves: ['#7d63b8', '#8f6fc6', '#6d57a6', '#5f8a5a'], bloom: '#b49ae6', palms: 0 },
  gulabi: { walls: ['#e79a92', '#d9787e', '#f0b8a8', '#c9606a', '#f4d3c0', '#e08a6c', '#b9556b', '#f0c7b8', '#d68fa6', '#efe0cf'], trim: ['#fff1e0', '#8c2f45', '#f4c04a', '#3f7f7a', '#fff1e0'], earth: '#bd9078', far: '#ab8068', pavement: '#dcae9a', road: '#62525c', garden: '#86a05a', leaves: ['#e58fb0', '#d97aa0', '#6f9a55', '#eda6bf'], bloom: '#f7c3d6', palms: 0 },
  hari: { walls: ['#8db67a', '#5f9f7a', '#c9d99a', '#e9e2b8', '#4f8a6a', '#a9c46a', '#f0e9cf', '#74b09a', '#d9c77a', '#9fc8a8'], trim: ['#fff6dc', '#2f5f3f', '#d9743a', '#7a3f2f', '#e8b63a'], earth: '#969462', far: '#7f8850', pavement: '#b9b58c', road: '#53585a', garden: '#5f9a4a', leaves: ['#2f7a3f', '#3f8f47', '#4f9f3f', '#2f6a44'], bloom: '#6fc05a', palms: 0.55 },
  safed: { walls: ['#f3ece0', '#e9dfcf', '#f7f3ea', '#dfe4e2', '#f0e2c8', '#e6d5c2', '#f5efe2', '#d9d5cf'], trim: ['#2f7fb0', '#c9423f', '#1f8a80', '#e0a02f', '#6a4aa8'], earth: '#cbbb9b', far: '#bba987', pavement: '#dccfb6', road: '#66626a', garden: '#8aa35a', leaves: ['#5f8f4a', '#74a052', '#4f8048'], bloom: '#a3c06a', palms: 0.8 },
  lal: { walls: ['#b5523c', '#c96a48', '#a4432f', '#d98a5f', '#8f3f34', '#c47a54', '#e0b08a', '#b8604a', '#7f4a3a', '#d9a679'], trim: ['#f6e7c8', '#f0dcb4', '#2f5f5b', '#fff3d8', '#e0a02f'], earth: '#9f7050', far: '#8c6044', pavement: '#bd8a6a', road: '#524a50', garden: '#7d8f48', leaves: ['#e0582f', '#d9482f', '#5f8a3f', '#ee7a35'], bloom: '#ff9a3f', palms: 0 },
}
const CLOTH = ['#e8455a', '#f2b632', '#2fa39a', '#f7f0e0', '#6b5bd0', '#f0803c', '#3f78c9']
const AWNING = ['#d8433f', '#1f8a80', '#f0a02f', '#6a4aa8', '#2f7fc0']
const LIT = ['#ffd98a', '#ffc46b', '#ffe9b8', '#a8e0ff']

/** Everything that stands still. The drawing follows the plan in sim/city.ts and adds nothing a rickshaw could hit. */
export function drawCity(city: City): { group: THREE.Group; poles: { x: number; z: number }[]; wheel: THREE.Object3D | null } {
  const group = new THREE.Group(), rng = new Rng(`${city.seed} drawn`), look = PALETTES[city.plan.paint], chunks = new Map<string, Mesher>()
  const at = (x: number, z: number) => { const k = `${Math.floor(x / 90)},${Math.floor(z / 90)}`; return chunks.get(k) ?? chunks.set(k, new Mesher()).get(k)! }
  const signs = new Signs([...city.places.map((p) => p.name)])

  const floor = new THREE.Mesh(drawGround(city, look), paint); floor.receiveShadow = true; group.add(floor)
  for (const b of city.buildings) drawHouse(at((b.box.x0 + b.box.x1) / 2, (b.box.z0 + b.box.z1) / 2), b, city, rng, signs, look)
  for (const t of city.trees) drawTree(at(t.x, t.z), t.x, t.z, t.size, rng, look)
  for (const p of city.places) drawShop(at(p.x, p.z), p, rng, signs)
  const poles = drawPoles(city, at, group)
  drawRailway(city, at)
  const wheel = drawStands(city, at, rng)
  for (const m of chunks.values()) { const mesh = new THREE.Mesh(m.build(), paint); mesh.castShadow = mesh.receiveShadow = true; group.add(mesh) }
  group.add(signs.build())
  group.traverse((o) => { o.matrixAutoUpdate = false })
  return { group, poles, wheel }
}

const flat = (m: Mesher, x0: number, z0: number, x1: number, z1: number, y: number, color: string) => m.quad([[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]], color)

function drawGround(city: City, look: Palette) {
  const m = new Mesher(), b = city.bounds, far = 420, { xs, zs, canal, rail, ground } = city.plan
  flat(m, b.x0 - far, b.z0 - far, b.x1 + far, b.z1 + far, -0.06, look.far)
  flat(m, b.x0, b.z0, b.x1, b.z1, -0.03, look.earth)
  // Garden, open ground, canal.
  const [g0, g1] = canal.garden > 0 ? [canal.z1 + 0.6, zs[canal.row + 1] - FRONT] : [zs[canal.row] + FRONT, canal.z0 - 0.6]
  flat(m, xs[0] - FRONT, g0, rail.x0, g1, 0, look.garden); flat(m, rail.x1, g0, xs[6] + FRONT, g1, 0, look.garden)
  const o = { x0: xs[ground.col] + ROAD_HALF, x1: xs[ground.col + 1] - ROAD_HALF, z0: zs[ground.row] + ROAD_HALF, z1: zs[ground.row + 2] - ROAD_HALF }
  flat(m, o.x0, o.z0, o.x1, o.z1, 0, ground.kind === 'talaab' ? look.garden : ground.kind === 'mela' ? '#c2a070' : '#a99a55'); if (ground.kind === 'maidan') { flat(m, o.x0 + 13, o.z0 + 17, o.x1 - 13, o.z1 - 17, 0.01, '#b5a25f'); const x = o.x0 + 15, z = (o.z0 + o.z1) / 2; flat(m, x - 1.5, z - 10, x + 1.5, z + 10, 0.014, '#d0b487') }
  flat(m, b.x0 - far, canal.z0 + 0.5, b.x1 + far, canal.z1 - 0.5, 0, '#2f7f86')
  for (let i = 0; i < 90; i++) { const x = b.x0 + ((i * 47.3) % (b.x1 - b.x0)), z = canal.z0 + 2 + ((i * 7.7) % 10); flat(m, x, z, x + 3 + (i % 4), z + 0.16, 0.02, '#69b3b0') }

  for (const e of city.edges) {
    const a = city.nodes[e.a], q = city.nodes[e.b], h = e.half, side = (y: number, from: number, to: number, lo: number, hi: number, color: string) => (e.axis === 'h' ? flat(m, a.x + from, a.z + lo, a.x + to, a.z + hi, y, color) : flat(m, a.x + lo, a.z + from, a.x + hi, a.z + to, y, color))
    if (e.kind === 'lane') { side(0.02, 0, e.length, -h - 0.6, h + 0.6, e.bridge ? '#8a6242' : e.name === TRACK ? '#c2a878' : '#a8705a'); if (!e.bridge) for (let s = 1.5; s < e.length; s += 3) side(0.025, s, s + 0.14, -h, h, '#8f5c4a'); else for (let s = 0; s < e.length; s += 0.9) side(0.03, s, s + 0.1, -h, h, '#6d4a30'); continue }
    // Pavement, road, kerb, middle line.
    if (!e.bridge) side(0.015, 0, e.length, -FRONT, FRONT, look.pavement)
    side(0.03, -h, e.length + h, -h, h, look.road)
    for (const s of [-1, 1]) for (let k = a.r; k < e.length - q.r; k += 2.4) side(0.045, k, Math.min(k + 1.2, e.length - q.r), s * h - 0.16, s * h + 0.16, k % 4.8 < 2.4 ? '#efe3c8' : '#d9a036')
    for (let k = a.r + 4; k < e.length - q.r - 4; k += 6) side(0.045, k, k + 2.6, -0.09, 0.09, '#d8ccb4')
    for (const [n, from] of [[a, a.r - 1.8], [q, e.length - q.r + 0.1]] as const) if (n.lights) for (let k = -h + 0.9; k < h - 0.5; k += 1.5) side(0.05, from - 1.2, from + 1.4, k, k + 0.75, '#e9dcc0')
  }
  for (const n of city.nodes) if (n.r) flat(m, n.x - ROAD_HALF, n.z - ROAD_HALF, n.x + ROAD_HALF, n.z + ROAD_HALF, 0.04, look.road)
  return m.build()
}

/** Is there room in front of this side of a house, or does another one stand against it? */
function open(city: City, x: number, z: number) { return !city.near({ x, z }).some((s) => inBox(s, { x, z })) }

function drawHouse(m: Mesher, b: Building, city: City, rng: Rng, signs: Signs, look: Palette) {
  const { x0, z0, x1, z1 } = b.box, w = x1 - x0, d = z1 - z0, h = b.height, wall = look.walls[Math.floor(b.tone * look.walls.length)], trim = look.trim[Math.floor(b.roof * look.trim.length)]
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
  const h = b.height, nx = b.nx ?? 0, nz = b.nz ?? 1, yaw = Math.atan2(nx, nz), w = b.box.x1 - b.box.x0, d = b.box.z1 - b.box.z0, side = Math.min(w, d) / 2
  if (b.landmark === 'clock') {
    m.box(x - 2.2, h, z - 2.2, x + 2.2, h + 11, z + 2.2, '#c2554a', { top: '#f6e7c8' })
    for (const y of [h + 0.2, h + 7.2, h + 10.8]) m.block(x, y, z, 4.9, 0.4, 4.9, '#f6e7c8')
    for (const [ax, az] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) { m.moveTo(x + ax * 2.24, h + 9, z + az * 2.24, Math.atan2(ax, az)); m.block(0, 0, 0.03, 2.8, 2.8, 0.06, '#f6e7c8'); m.block(0, 0, 0.07, 2.3, 2.3, 0.05, '#fff3c4', 1); m.block(0.25, 0.3, 0.12, 0.14, 1, 0.04, '#222'); m.block(-0.3, 0.05, 0.12, 0.8, 0.14, 0.04, '#222') }
    m.moveTo(); m.tube(x, h + 11, z, 2.2, 0, 3.4, 8, '#1f8a80'); m.tube(x, h + 14, z, 0.08, 0.02, 1.6, 4, '#f2b632')
  } else if (b.landmark === 'tank') {
    for (const [dx, dz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) m.block(x + dx, h + 4, z + dz, 0.4, 8, 0.4, '#9aa0a6')
    m.tube(x, h + 8, z, 3.4, 3.8, 3.4, 12, '#e9ddc2'); m.tube(x, h + 9.2, z, 3.75, 3.85, 0.7, 12, '#d8433f'); m.tube(x, h + 11.4, z, 3.8, 0, 1.4, 12, '#2f6f6b')
  } else if (b.landmark === 'station') {
    m.moveTo(x, h, z, yaw); m.tube(-3, 0, 0, 1.6, 0, 3, 8, '#8c3b35'); m.tube(3, 0, 0, 1.6, 0, 3, 8, '#8c3b35'); m.block(0, 1, 0, 5, 2, 3, '#e8c07d'); m.block(0, 1.2, 1.55, 1.4, 1.4, 0.1, '#fff3c4', 1)
  } else if (b.landmark === 'library') {
    // A white dome on a drum, with a small tower at each corner.
    m.tube(x, h, z, 3.4, 3.4, 1.8, 14, '#f3ead6'); for (let i = 0; i < 5; i++) { const r = [3.5, 3.4, 2.8, 1.8, 0.7]; m.tube(x, h + 1.8 + i * 1.05, z, r[i], r[i + 1] ?? 0, 1.05, 14, i % 2 ? '#fff8ea' : '#e9f1ee') }
    m.tube(x, h + 7, z, 0.1, 0.02, 1.8, 4, '#f2b632'); for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const px = x + dx * (side - 0.9), pz = z + dz * (side - 0.9); m.tube(px, h, pz, 0.6, 0.55, 3, 8, '#f3ead6'); m.tube(px, h + 3, pz, 0.8, 0, 1.4, 8, '#2f8fa0') }
  } else if (b.landmark === 'kiln') {
    for (let i = 0; i < 6; i++) m.tube(x, h + i * 2.6, z, 1.9 - i * 0.17, 1.73 - i * 0.17, 2.6, 10, i % 2 ? '#f0dcb4' : '#b5472f')
    m.tube(x, h + 15.4, z, 1.15, 1.15, 0.6, 10, '#5a2a24'); for (let i = 0; i < 4; i++) m.ball(x + i * 1.3, h + 17.5 + i * 1.7, z - i * 0.5, 1 + i * 0.45, '#cbbfb8', 0.8)
  } else if (b.landmark === 'kite') {
    // The kite makers' sign: a kite of three metres on a mast.
    m.tube(x, h, z, 0.16, 0.12, 6, 6, '#6b4e3a'); m.moveTo(x, h + 7.6, z, yaw)
    for (const s of [-1, 1]) { m.quad([[0, -3, 0.1], [2.7, 0, 0.1], [0, 3, 0.1], [-2.7, 0, 0.1]].map(([a, c, d]) => [a * s, c, d * s]), s > 0 ? '#e23a5f' : '#1f8a80', 0.7); m.quad([[0, -1.2, 0.14], [1.1, 0, 0.14], [0, 1.2, 0.14], [-1.1, 0, 0.14]].map(([a, c, d]) => [a * s, c, d * s]), '#ffd257', 0.8) }
    for (let i = 0; i < 5; i++) m.block(0.35 * Math.sin(i * 1.7), -3.4 - i * 0.5, 0, 0.7, 0.2, 0.1, i % 2 ? '#ffd257' : '#e23a5f')
  } else if (b.landmark === 'cinema') {
    const f = nx ? w / 2 : d / 2, long = nx ? d : w
    m.moveTo(x + nx * f, h, z + nz * f, yaw); m.block(0, 1.6, 0.2, long, 4.4, 0.5, '#5a1f5e'); for (let i = 0; i < 9; i++) m.block(-long / 2 + 0.7 + (i * (long - 1.4)) / 8, 3.9, 0.5, 0.35, 0.35, 0.2, '#ffd257', 1)
    signs.hang('Chaandni Cinema', x + nx * (f + 0.52), h + 1.8, z + nz * (f + 0.52), nx, nz, long * 0.9)
  }
  m.moveTo()
}

/** What stands on the open ground. Returns the big wheel, which turns. */
function drawStands(city: City, at: (x: number, z: number) => Mesher, rng: Rng): THREE.Object3D | null {
  let wheel: THREE.Object3D | null = null
  for (const { box: b, kind } of city.stands) {
    const x = (b.x0 + b.x1) / 2, z = (b.z0 + b.z1) / 2, m = at(x, z).moveTo()
    if (kind === 'pond') {
      flat(m, b.x0 + 0.5, b.z0 + 0.5, b.x1 - 0.5, b.z1 - 0.5, 0.16, '#3a93a0')
      for (const [x0, z0, x1, z1] of [[b.x0, b.z0, b.x1, b.z0 + 0.7], [b.x0, b.z1 - 0.7, b.x1, b.z1], [b.x0, b.z0, b.x0 + 0.7, b.z1], [b.x1 - 0.7, b.z0, b.x1, b.z1]]) m.box(x0, 0, z0, x1, 0.7, z1, '#d9c7a4', { top: '#f6e7c8' })
      for (let i = 0; i < 16; i++) { const px = rng.range(b.x0 + 2, b.x1 - 2), pz = rng.range(b.z0 + 2, b.z1 - 2); m.tube(px, 0.17, pz, rng.range(0.5, 1), 0.7, 0.05, 8, '#4f9a55'); if (i % 2) m.ball(px, 0.42, pz, 0.32, i % 4 === 1 ? '#f58fb4' : '#fff0f4', 0.8) }
      for (const k of [0.3, 0.7]) { m.moveTo(x + (k - 0.5) * 3, 0.2, b.z0 + (b.z1 - b.z0) * k, k * 5); m.block(0, 0.25, 0, 1.2, 0.5, 3.4, k < 0.5 ? '#e23a5f' : '#f2b632'); m.block(0, 0.5, 0, 0.8, 0.1, 2.6, '#7d5a3e'); m.moveTo() }
    } else if (kind === 'tent') {
      const c = rng.pick(AWNING); m.box(b.x0, 0, b.z0, b.x1, 2.2, b.z1, c); for (let i = 0; i < 3; i++) for (const s of [b.x0 - 0.03, b.x1 + 0.03]) m.block(s, 1.1, b.z0 + 0.6 + i * 1.2, 0.06, 2.2, 0.55, '#fff3d8', 0.3)
      m.tube(x, 2.2, z, 2.9, 0, 1.9, 4, '#fff3d8', { glow: 0.2 }); m.tube(x, 4, z, 0.05, 0.05, 1, 4, '#6b4e3a'); m.block(x + 0.4, 4.8, z, 0.8, 0.4, 0.05, c); for (let i = 0; i < 5; i++) m.ball(b.x1 + 0.15, 2.3, b.z0 + 0.2 + i * 0.8, 0.12, '#ffd98a', 1, 1)
    } else {
      m.box(b.x0, 0, b.z0, b.x1, 0.8, b.z1, '#8c3b35', { top: '#f2b632' }); for (const sx of [-1.7, 1.7]) for (const s of [-1, 1]) for (let i = 0; i < 8; i++) m.block(x + sx, 0.8 + i * 1.3 + 0.65, z + s * (3.4 - i * 0.42), 0.3, 1.4, 0.5, '#f0e6d0')
      const w = new Mesher(), R = 8, n = 12
      w.block(0, 0, 0, 3.6, 0.5, 0.5, '#8c3b35')
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2, c = (i + 0.5) / n * Math.PI * 2, long = 2 * R * Math.sin(Math.PI / n)
        for (const sx of [-1.1, 1.1]) { w.at.makeRotationX(a).setPosition(sx, 0, 0); w.block(0, R / 2, 0, 0.14, R, 0.14, '#fff3d8', 0.5); w.at.makeRotationX(c); w.at.setPosition(sx, Math.cos(c) * R * 0.97, Math.sin(c) * R * 0.97); w.block(0, 0, 0, 0.18, 0.18, long, i % 2 ? '#ffd257' : '#ff7a9a', 1) }
        w.moveTo(0, Math.cos(a) * R, Math.sin(a) * R); w.ball(0, 0, 0, 0.95, AWNING[i % AWNING.length], 0.9, 0.35)
      }
      wheel = new THREE.Mesh(w.build(), paint); wheel.position.set(x, 10.4, z); wheel.castShadow = true
    }
  }
  return wheel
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

function drawTree(m: Mesher, x: number, z: number, size: number, rng: Rng, look: Palette) {
  m.moveTo()
  if (rng.chance(look.palms)) {
    const h = 5.6 * size, turn = rng.range(0, 1)
    m.tube(x, 0, z, 0.24, 0.16, h, 5, '#8a6a48')
    for (let i = 0; i < 7; i++) { m.moveTo(x, h, z, turn + (i / 7) * Math.PI * 2); const c = i % 2 ? '#4f9a47' : '#3f8a45'; m.quad([[-0.35, 0.1, 0], [0.35, 0.1, 0], [0.42, 0.5, 1.5], [-0.42, 0.5, 1.5]], c); m.quad([[-0.42, 0.5, 1.5], [0.42, 0.5, 1.5], [0.08, -0.5, 3], [-0.08, -0.5, 3]], c) }
    m.moveTo(); m.ball(x, h, z, 0.4, '#8a5a34'); return
  }
  const h = 2.4 * size, leaf = rng.pick(look.leaves)
  m.tube(x, 0, z, 0.28, 0.18, h, 5, '#6e4a33')
  m.ball(x, h + 1, z, 1.9 * size, leaf, 0.75); m.ball(x + 0.9 * size, h + 0.5, z + 0.5, 1.2 * size, leaf, 0.8); m.ball(x - 0.7 * size, h + 1.8, z - 0.4, 1.1 * size, look.bloom, 0.8)
}

/** Lamp posts against the houses, with the wires that belong between them. */
function drawPoles(city: City, at: (x: number, z: number) => Mesher, group: THREE.Group) {
  const poles: { x: number; z: number }[] = [], wires: number[] = []
  for (const e of city.edges) {
    if (e.kind !== 'road' || e.bridge) continue
    let last: THREE.Vector3 | null = null
    for (let s = 14, i = 0; s < e.length - 10; s += 21, i++) {
      const p = city.at(e, s, 9.5)
      if (Math.abs(p.x - city.plan.rail.x) < 7 || city.places.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 4.5) || !open(city, p.x, p.z)) { last = null; continue }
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

function drawRailway(city: City, at: (x: number, z: number) => Mesher) {
  const { xs, zs, rail, canal } = city.plan
  const z0 = zs[0] - 60, z1 = zs[5] + 60, solid = (z: number) => !rail.rows.some((r) => Math.abs(z - zs[r]) < ROAD_HALF + 0.6)
  for (let z = z0; z < z1; z += 1.5) {
    const m = at(rail.x, z).moveTo()
    if (z > canal.z0 - 1 && z < canal.z1 + 1) m.block(rail.x, 0.03, z + 0.75, 6, 0.3, 1.5, '#7d3b32')
    else if (solid(z + 0.75)) m.block(rail.x, 0.02, z + 0.75, 5, 0.2, 1.5, '#8d8076')
    m.block(rail.x, 0.1, z + 0.4, 2.6, 0.12, 0.4, '#5c4436')
    for (const s of [-1, 1]) {
      m.block(rail.x + s * 0.8, 0.17, z + 0.75, 0.1, 0.12, 1.5, '#c8c4c0')
      if (solid(z + 0.75)) { m.block(rail.x + s * 5, 0.55, z + 0.1, 0.14, 1.1, 0.14, '#efe3c8'); m.block(rail.x + s * 5, 0.8, z + 0.75, 0.06, 0.1, 1.5, '#d8433f') }
    }
  }
  // Railings along the canal.
  const gaps = city.bridges.map((b) => [b.x, b.half])
  for (let x = xs[0] - 26; x < xs[6] + 26; x += 2) {
    if (gaps.some(([g, h]) => Math.abs(x + 1 - g) < h + 0.4) || Math.abs(x + 1 - rail.x) < 5) continue
    for (const z of [canal.z0, canal.z1]) { const m = at(x, z).moveTo(); m.block(x + 1, 0.2, z, 2, 0.4, 0.7, '#d9c7a4'); m.block(x + 0.2, 0.75, z, 0.16, 0.8, 0.16, '#1f8a80'); m.block(x + 1, 1.1, z, 2, 0.1, 0.1, '#1f8a80') }
  }
  for (const [g, h] of gaps) for (const s of [-1, 1]) at(g, canal.z0).moveTo().box(g + s * h - 0.2, 0, canal.z0, g + s * h + 0.2, 0.9, canal.z1, h > 4 ? '#e8c07d' : '#8a6242', { top: '#f6e7c8' })
}
