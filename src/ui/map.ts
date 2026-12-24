import type { City } from '../sim/city'
import type { Pose, Vec } from '../sim/math'
import { type Trouble, baraatAt, trainBox } from '../sim/troubles'
import type { World } from '../sim/world'

const SCALE = 2
export const TROUBLE_COLOUR: Record<Trouble['kind'], string> = { powercut: '#7b6bff', baraat: '#ff5d8f', cricket: '#c8f13a', train: '#ff5a3c', rain: '#58b8ff' }

/** The street plan, drawn once and shown in two sizes: round the rickshaw, and whole on the title page. */
export class CityMap {
  private readonly plan = document.createElement('canvas')

  constructor(private city: City) { this.draw(city) }

  /** Another city. */
  draw(city: City) {
    this.city = city
    const { xs, zs, canal, rail, ground } = city.plan, b = city.bounds, c = this.plan; c.width = (b.x1 - b.x0) * SCALE; c.height = (b.z1 - b.z0) * SCALE
    const g = c.getContext('2d')!; g.scale(SCALE, SCALE); g.translate(-b.x0, -b.z0)
    g.fillStyle = '#3a2c49'; g.fillRect(b.x0, b.z0, b.x1 - b.x0, b.z1 - b.z0)
    g.fillStyle = '#4c5a44'; g.fillRect(xs[0], canal.garden > 0 ? canal.z1 : zs[canal.row], xs[6] - xs[0], 28); g.fillRect(xs[ground.col], zs[ground.row], xs[ground.col + 1] - xs[ground.col], zs[ground.row + 2] - zs[ground.row])
    for (const s of city.stands) { g.fillStyle = s.kind === 'pond' ? '#2f7f8f' : '#d98f6a'; g.fillRect(s.box.x0, s.box.z0, s.box.x1 - s.box.x0, s.box.z1 - s.box.z0) }
    g.fillStyle = '#2f7f8f'; g.fillRect(b.x0, canal.z0, b.x1 - b.x0, canal.z1 - canal.z0)
    g.strokeStyle = '#8f7fa3'; g.lineWidth = 2; g.setLineDash([4, 3]); g.beginPath(); g.moveTo(rail.x, b.z0); g.lineTo(rail.x, b.z1); g.stroke(); g.setLineDash([])
    g.lineCap = 'round'
    for (const kind of ['lane', 'road'] as const) for (const e of city.edges) if (e.kind === kind) { const [p, q] = [city.nodes[e.a], city.nodes[e.b]]; g.strokeStyle = kind === 'road' ? '#f3e3c4' : '#b59a86'; g.lineWidth = kind === 'road' ? 9 : 4; g.beginPath(); g.moveTo(p.x, p.z); g.lineTo(q.x, q.z); g.stroke() }
  }

  private troubles(g: CanvasRenderingContext2D, list: Trouble[], time: number) {
    const { xs, canal } = this.city.plan, all = this.city.bounds, bank = (canal.z0 + canal.z1) / 2
    for (const t of list) {
      g.fillStyle = g.strokeStyle = TROUBLE_COLOUR[t.kind]
      if (t.kind === 'powercut') { g.globalAlpha = 0.5; const x = [all.x0, xs[2], xs[4], all.x1], i = t.sector % 3, south = t.sector > 2; g.fillStyle = '#1a1238'; g.fillRect(x[i], south ? bank : all.z0, x[i + 1] - x[i], south ? all.z1 - bank : bank - all.z0); g.globalAlpha = 1 }
      if (t.kind === 'baraat') { const c = baraatAt(t, time); g.lineWidth = 11; g.globalAlpha = 0.45; g.beginPath(); if (t.axis === 'h') { g.moveTo(c.x, t.line); g.lineTo(t.to, t.line) } else { g.moveTo(t.line, c.z); g.lineTo(t.line, t.to) } g.stroke(); g.globalAlpha = 1; g.beginPath(); g.arc(c.x, c.z, 9, 0, 7); g.fill() }
      if (t.kind === 'cricket') { const e = this.city.edges[t.edge], p = this.city.at(e, 12), q = this.city.at(e, e.length - 12); g.lineWidth = 9; g.beginPath(); g.moveTo(p.x, p.z); g.lineTo(q.x, q.z); g.stroke() }
      if (t.kind === 'train') { const b = trainBox(this.city, t, time); g.fillRect(this.city.plan.rail.x - 4, b.z0, 8, b.z1 - b.z0) }
    }
  }

  /** The map round the rickshaw, turned so that up is ahead. */
  small(g: CanvasRenderingContext2D, w: World, yaw: number, dots: { at: Vec; colour: string; big: boolean }[], route: Vec[], colour: string, ghost: Pose | null) {
    const size = g.canvas.width, r = size / 2, k = size / 190, p = w.player, b = this.city.bounds
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, size, size); g.save()
    g.beginPath(); g.arc(r, r, r - 2, 0, 7); g.clip(); g.fillStyle = '#2b2038'; g.fillRect(0, 0, size, size)
    // Yaw 0 looks along +z, which is down in the picture.
    g.translate(r, r * 1.25); g.rotate(yaw - Math.PI); g.scale(k, k); g.translate(-p.x, -p.z)
    g.drawImage(this.plan, b.x0, b.z0, b.x1 - b.x0, b.z1 - b.z0)
    this.troubles(g, w.active, w.time)
    if (route.length > 1) { g.strokeStyle = colour; g.lineWidth = 4; g.lineJoin = g.lineCap = 'round'; g.beginPath(); g.moveTo(p.x, p.z); for (const q of route.slice(1)) g.lineTo(q.x, q.z); g.stroke() }
    if (ghost) { g.fillStyle = '#8fe8ff'; g.beginPath(); g.arc(ghost.x, ghost.z, 4, 0, 7); g.fill() }
    for (const d of dots) {
      // Things beyond the rim are shown on it.
      const dx = d.at.x - p.x, dz = d.at.z - p.z, far = Math.hypot(dx, dz), lim = 74, s = far > lim ? lim / far : 1
      g.fillStyle = d.colour; g.strokeStyle = '#241a30'; g.lineWidth = 2; g.beginPath(); g.arc(p.x + dx * s, p.z + dz * s, d.big ? 8 : 5.5, 0, 7); g.fill(); g.stroke()
    }
    g.restore(); g.save(); g.translate(r, r * 1.25); g.scale(k, k); g.fillStyle = '#fff'; g.strokeStyle = '#241a30'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(0, -10); g.lineTo(7, 8); g.lineTo(0, 4); g.lineTo(-7, 8); g.closePath(); g.stroke(); g.fill(); g.restore()
  }

  /** The whole city, north on top, with today's troubles numbered. */
  whole(g: CanvasRenderingContext2D, list: Trouble[]) {
    const b = this.city.bounds, k = g.canvas.width / (b.x1 - b.x0)
    g.setTransform(k, 0, 0, k, -b.x0 * k, -b.z0 * k); g.drawImage(this.plan, b.x0, b.z0, b.x1 - b.x0, b.z1 - b.z0)
    list.forEach((t, i) => {
      this.troubles(g, t.kind === 'train' ? [] : [t], t.at)
      const p = troubleSpot(this.city, t, i); g.fillStyle = TROUBLE_COLOUR[t.kind]; g.strokeStyle = '#241a30'; g.lineWidth = 3; g.beginPath(); g.arc(p.x, p.z, 15, 0, 7); g.fill(); g.stroke()
      g.fillStyle = '#241a30'; g.font = '800 22px "Baloo Bhaijaan 2", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(i + 1), p.x, p.z + 2)
    })
  }
}

function troubleSpot(city: City, t: Trouble, i: number): Vec {
  if (t.kind === 'powercut') { const all = city.places.filter((p) => p.sector === t.sector); return { x: all.reduce((a, p) => a + p.x, 0) / all.length, z: all.reduce((a, p) => a + p.z, 0) / all.length } }
  if (t.kind === 'baraat') return baraatAt(t, t.at)
  if (t.kind === 'cricket') { const e = city.edges[t.edge]; return city.at(e, e.length / 2) }
  if (t.kind === 'train') return { x: city.plan.rail.x, z: city.bounds.z0 + 46 + i * 30 }
  return { x: city.bounds.x0 + 18, z: city.bounds.z1 - 18 }
}
