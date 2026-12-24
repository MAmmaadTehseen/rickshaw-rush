import { type Box, type Vec, box, dist, inBox } from './math'
import { type LandmarkKind, PLACES, type Plan, type Shop, draft, has } from './plan'
import { Rng } from './rng'

export const ROAD_HALF = 7
export const LANE_HALF = 3
/** From the middle of a road to the fronts of its houses: half a road and a pavement. */
export const FRONT = 10
/** How far from the middle of a junction the stop lines are. */
export const JUNCTION = 8.5
/** Traffic keeps to the left. */
export const LANE_OFFSET = 3.5
export const TRACK = 'the old track'

export interface Node { id: number; x: number; z: number; edges: number[]; lights: boolean; /** 0 where only a narrow lane joins. */ r: number }
export interface Edge {
  id: number; a: number; b: number
  /** Runs along x ('h') or along z ('v'), always from the smaller to the larger number. */
  axis: 'h' | 'v'
  /** A lane is too narrow for anything but a rickshaw. */
  kind: 'road' | 'lane'
  half: number; length: number; name: string
  /** Crosses the railway. */
  crossing: boolean
  bridge: boolean
}
export interface Building { box: Box; height: number; tone: number; roof: number; sector: number; landmark?: LandmarkKind; /** The way a landmark faces. */ nx?: number; nz?: number }
export interface Tree { x: number; z: number; size: number }
export interface Place { id: number; name: string; x: number; z: number; /** Towards the houses. */ nx: number; nz: number; edge: number; s: number; sector: number; goods: string[]; station: boolean }

type EdgeKind = 'road' | 'lane' | null
/** The parts of the city with an electricity feeder of their own: three north of the canal and three south of it. */
const MIDDLE = 2, EAST = 4

/**
 * One quarter of Pahiyapur ("wheel town"), an invented city. The seed decides which quarter it is: its streets, bridges,
 * level crossings, open ground, shops, landmarks, colours and time of day. The same seed always gives the same quarter.
 */
export class City {
  readonly nodes: Node[] = []
  readonly edges: Edge[] = []
  readonly buildings: Building[] = []
  readonly trees: Tree[] = []
  readonly places: Place[] = []
  /** Everything a rickshaw cannot drive through. */
  readonly solids: Box[] = []
  /** Things on the open ground that can be driven into: the foot of the big wheel, tents, the pond. */
  readonly stands: { box: Box; kind: 'wheel' | 'tent' | 'pond' }[] = []
  readonly plan: Plan
  readonly bounds: Box
  private readonly byKey = new Map<string, number>()
  private readonly grid = new Map<number, Box[]>()
  private readonly treeGrid = new Map<number, Tree[]>()

  constructor(readonly seed = 'pahiyapur') {
    for (let n = 0; ; n++) {
      const rng = new Rng(`${seed} quarter ${n}`)
      this.plan = draft(rng); this.clear()
      const { xs, zs } = this.plan
      this.bounds = box(xs[0] - FRONT - 18, zs[0] - FRONT - 18, xs[6] + FRONT + 18, zs[5] + FRONT + 18)
      this.layStreets()
      if (!this.drivable()) continue
      this.build(rng.fork('houses')); this.furnish(rng.fork('ground')); this.plant(rng.fork('trees')); this.fence()
      for (const s of this.solids) this.eachCell(s, (k) => { (this.grid.get(k) ?? this.grid.set(k, []).get(k)!).push(s) })
      for (const t of this.trees) this.eachCell(box(t.x - 1, t.z - 1, t.x + 1, t.z + 1), (k) => { (this.treeGrid.get(k) ?? this.treeGrid.set(k, []).get(k)!).push(t) })
      if (this.open(rng.fork('shops'))) return
    }
  }

  private clear() {
    for (const l of [this.nodes, this.edges, this.buildings, this.trees, this.places, this.solids, this.stands]) l.length = 0
    this.byKey.clear(); this.grid.clear(); this.treeGrid.clear()
  }

  sectorOf(x: number, z: number) { const p = this.plan; return (z < (p.canal.z0 + p.canal.z1) / 2 ? 0 : 3) + (x < p.xs[MIDDLE] ? 0 : x < p.xs[EAST] ? 1 : 2) }
  private isGround(c: number, r: number) { const g = this.plan.ground; return c === g.col && (r === g.row || r === g.row + 1) }
  private colKind(c: number, r: number): EdgeKind { return has(this.plan.goneCols, c, r) ? null : has(this.plan.laneCols, c, r) ? 'lane' : 'road' }
  private rowKind(r: number, c: number): EdgeKind { return has(this.plan.goneRows, r, c) ? null : 'road' }
  /** Bridges over the canal: where, and half how wide. */
  get bridges(): { x: number; half: number }[] { return this.plan.xs.flatMap((x, c) => { const k = this.colKind(c, this.plan.canal.row); return k ? [{ x, half: k === 'road' ? ROAD_HALF : LANE_HALF }] : [] }) }

  near(p: Vec): readonly Box[] { return this.grid.get(cellKey(p.x, p.z)) ?? [] }
  treesNear(p: Vec): readonly Tree[] { return this.treeGrid.get(cellKey(p.x, p.z)) ?? [] }

  /** The point `s` metres along an edge, `off` metres to the +z or +x side. */
  at(e: Edge, s: number, off = 0): Vec {
    const a = this.nodes[e.a]
    return e.axis === 'h' ? { x: a.x + s, z: a.z + off } : { x: a.x + off, z: a.z + s }
  }

  /** The nearest street to a point, and how far along it. */
  nearest(p: Vec): { edge: Edge; s: number; off: number } {
    let edge = this.edges[0], s = 0, least = Infinity
    for (const e of this.edges) {
      const a = this.nodes[e.a], h = e.axis === 'h', along = h ? p.x - a.x : p.z - a.z, across = h ? p.z - a.z : p.x - a.x
      const at = along < 0 ? 0 : along > e.length ? e.length : along, off = across * across + (along - at) * (along - at)
      if (off < least) { least = off; edge = e; s = at }
    }
    return { edge, s, off: Math.sqrt(least) }
  }

  private node(x: number, z: number) {
    const key = `${x},${z}`
    let id = this.byKey.get(key)
    if (id === undefined) { id = this.nodes.length; this.nodes.push({ id, x, z, edges: [], lights: false, r: 0 }); this.byKey.set(key, id) }
    return id
  }

  private street(axis: 'h' | 'v', line: number, from: number, to: number, cuts: number[], kind: 'road' | 'lane', name: string) {
    const stops = [from, ...cuts.filter((c) => c > from && c < to).sort((a, b) => a - b), to]
    for (let i = 0; i + 1 < stops.length; i++) {
      const a = axis === 'h' ? this.node(stops[i], line) : this.node(line, stops[i])
      const b = axis === 'h' ? this.node(stops[i + 1], line) : this.node(line, stops[i + 1])
      const e: Edge = {
        id: this.edges.length, a, b, axis, kind, name, half: kind === 'road' ? ROAD_HALF : LANE_HALF, length: stops[i + 1] - stops[i],
        crossing: axis === 'h' && stops[i] < this.plan.rail.x && stops[i + 1] > this.plan.rail.x, bridge: axis === 'v' && stops[i] < this.plan.canal.z0 && stops[i + 1] > this.plan.canal.z1,
      }
      this.edges.push(e); this.nodes[a].edges.push(e.id); this.nodes[b].edges.push(e.id)
    }
  }

  private layStreets() {
    const { xs, zs, lanes, ground, rowNames, colNames } = this.plan
    // Where lanes meet the streets they start from.
    const cutsOnRow = (r: number, c: number) => lanes.filter((l) => l.axis === 'v' && l.cells.some(([lc, lr]) => lc === c && (lr === r || lr === r - 1))).map((l) => l.at)
    const cutsOnCol = (c: number, r: number) => lanes.filter((l) => l.axis === 'h' && l.cells.some(([lc, lr]) => lr === r && (lc === c || lc === c - 1))).map((l) => l.at)
    zs.forEach((z, r) => { for (let c = 0; c < xs.length - 1; c++) { const k = this.rowKind(r, c); if (k) this.street('h', z, xs[c], xs[c + 1], cutsOnRow(r, c), k, rowNames[r]) } })
    xs.forEach((x, c) => { for (let r = 0; r < zs.length - 1; r++) { const k = this.colKind(c, r); if (k) this.street('v', x, zs[r], zs[r + 1], cutsOnCol(c, r), k, colNames[c]) } })
    for (const l of lanes) for (const [c, r] of l.cells) {
      if (l.axis === 'h') this.street('h', l.at, xs[c], xs[c + 1], [], 'lane', 'the lane')
      // The track over the open ground has no street in its middle.
      else if (this.isGround(c, r)) { if (r === ground.row) this.street('v', l.at, zs[r], zs[r + 2], [], 'lane', TRACK) }
      else this.street('v', l.at, zs[r], zs[r + 1], [], 'lane', 'the lane')
    }
    for (const n of this.nodes) {
      const roads = n.edges.map((id) => this.edges[id]).filter((e) => e.kind === 'road')
      n.lights = roads.length >= 3
      n.r = n.lights || new Set(roads.map((e) => e.axis)).size === 2 ? JUNCTION : 0
    }
  }

  /** Is this a plan that cars never get stuck in, with room for everything that has to happen? */
  private drivable() {
    const roads = (n: Node) => n.edges.filter((id) => this.edges[id].kind === 'road')
    if (this.edges.some((e) => e.length < 15)) return false
    // No dead ends: every place that a car can reach has a second way out.
    if (this.nodes.some((n) => (roads(n).length === 1) || n.edges.length < 2)) return false
    // Every street can be reached from every other, by car as well.
    for (const byCar of [true, false]) {
      const mine = (id: number) => !byCar || this.edges[id].kind === 'road', all = this.nodes.filter((n) => n.edges.some(mine)), seen = new Set([all[0].id]), todo = [all[0]]
      for (let n = todo.pop(); n; n = todo.pop()) for (const id of n.edges) if (mine(id)) { const e = this.edges[id], o = e.a === n.id ? e.b : e.a; if (!seen.has(o)) { seen.add(o); todo.push(this.nodes[o]) } }
      if (seen.size < all.length) return false
    }
    // Two bridges next to each other would leave one side of the city without any.
    const b = this.bridges.filter((o) => o.half === ROAD_HALF), { xs, zs } = this.plan
    if (b[b.length - 1].x - b[0].x < 180) return false
    const long = this.edges.filter((e) => { const a = this.nodes[e.a]; return e.kind === 'road' && e.length > 48 && !e.crossing && !e.bridge && (e.axis === 'h' ? a.z !== zs[0] && a.z !== zs[5] : a.x !== xs[0] && a.x !== xs[6]) })
    return long.length >= 7 && this.avenues().length >= 3
  }

  /** Straight pieces of road without a level crossing, not on the edge of the map, long enough to walk a wedding along. */
  avenues(): { axis: 'h' | 'v'; line: number; from: number; to: number }[] {
    const out: { axis: 'h' | 'v'; line: number; from: number; to: number }[] = [], { xs, zs } = this.plan
    for (const axis of ['h', 'v'] as const) for (const line of (axis === 'h' ? zs : xs).slice(1, -1)) {
      const parts = this.edges.filter((e) => { const a = this.nodes[e.a]; return e.axis === axis && e.kind === 'road' && !e.crossing && (axis === 'h' ? a.z : a.x) === line }).map((e) => { const a = this.nodes[e.a], s = axis === 'h' ? a.x : a.z; return { from: s, to: s + e.length } }).sort((a, b) => a.from - b.from)
      const runs: { from: number; to: number }[] = []
      for (const p of parts) { const l = runs[runs.length - 1]; if (l && l.to === p.from) l.to = p.to; else runs.push({ ...p }) }
      for (const r of runs) if (r.to - r.from > 106) out.push({ axis, line, ...r })
    }
    return out
  }

  private build(rng: Rng) {
    const { xs, zs, canal, rail, lanes } = this.plan
    const inset = (k: EdgeKind) => (k === 'road' ? FRONT : k === 'lane' ? LANE_HALF + 0.6 : 0)
    for (let c = 0; c < xs.length - 1; c++) for (let r = 0; r < zs.length - 1; r++) {
      if (this.isGround(c, r)) continue
      const whole = box(xs[c] + inset(this.colKind(c, r)), zs[r] + inset(this.rowKind(r, c)), xs[c + 1] - inset(this.colKind(c + 1, r)), zs[r + 1] - inset(this.rowKind(r + 1, c)))
      let parts = [whole]
      // One bank of the canal is a garden.
      if (r === canal.row) parts = [canal.garden > 0 ? box(whole.x0, whole.z0, whole.x1, canal.z0 - 2) : box(whole.x0, canal.z1 + 2, whole.x1, whole.z1)]
      if (c === rail.col) parts = parts.flatMap((p) => [box(p.x0, p.z0, rail.x0 - 1, p.z1), box(rail.x1 + 1, p.z0, p.x1, p.z1)])
      for (const l of lanes) if (l.cells.some(([lc, lr]) => lc === c && lr === r)) {
        const g = LANE_HALF + 0.6
        parts = parts.flatMap((p) => (l.axis === 'v' ? [box(p.x0, p.z0, l.at - g, p.z1), box(l.at + g, p.z0, p.x1, p.z1)] : [box(p.x0, p.z0, p.x1, l.at - g), box(p.x0, l.at + g, p.x1, p.z1)]))
      }
      // Where a street turns because the next section is missing, the corner stays free.
      for (const n of this.nodes) {
        const g = n.edges.some((id) => this.edges[id].kind === 'road') ? FRONT : LANE_HALF + 0.6, q = box(n.x - g, n.z - g, n.x + g, n.z + g)
        parts = parts.flatMap((p) => (q.x1 <= p.x0 || q.x0 >= p.x1 || q.z1 <= p.z0 || q.z0 >= p.z1 ? [p] : [box(p.x0, p.z0, q.x0, p.z1), box(q.x1, p.z0, p.x1, p.z1), box(Math.max(p.x0, q.x0), p.z0, Math.min(p.x1, q.x1), q.z0), box(Math.max(p.x0, q.x0), q.z1, Math.min(p.x1, q.x1), p.z1)].filter((o) => o.x1 > o.x0 && o.z1 > o.z0)))
      }
      for (const p of parts) this.lots(p, rng)
    }
    // Houses all round the edge close the city off.
    const b = this.bounds, [w, e] = [xs[0] - FRONT, xs[6] + FRONT], [n, s] = [zs[0] - FRONT, zs[5] + FRONT]
    for (const p of [box(b.x0, n, w, s), box(e, n, b.x1, s)]) this.lots(p, rng)
    for (const [z0, z1] of [[b.z0, n], [s, b.z1]]) { this.lots(box(b.x0, z0, rail.x0 - 1, z1), rng); this.lots(box(rail.x1 + 1, z0, b.x1, z1), rng) }
  }

  private lots(b: Box, rng: Rng) {
    const w = b.x1 - b.x0, d = b.z1 - b.z0
    if (w < 3 || d < 3) return
    if (w > 21 || (w > 15 && w >= d && rng.chance(0.6))) { const x = b.x0 + w * rng.range(0.38, 0.62); this.lots({ ...b, x1: x }, rng); this.lots({ ...b, x0: x }, rng); return }
    if (d > 21 || (d > 15 && rng.chance(0.6))) { const z = b.z0 + d * rng.range(0.38, 0.62); this.lots({ ...b, z1: z }, rng); this.lots({ ...b, z0: z }, rng); return }
    const floors = rng.pick([1, 2, 2, 2, 3])
    this.buildings.push({ box: b, height: floors * 3.1 + rng.range(0.4, 1.2), tone: rng.next(), roof: rng.next(), sector: this.sectorOf((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2) })
  }

  /** What stands on the open ground, to the west of its track. */
  private furnish(rng: Rng) {
    const { xs, zs, ground: g } = this.plan, x0 = xs[g.col] + 15, x1 = g.track - 6, z0 = zs[g.row] + 23, z1 = zs[g.row + 2] - 23, mid = (z0 + z1) / 2
    if (g.kind === 'talaab') this.stands.push({ kind: 'pond', box: box(x0, z0 + 4, x1, z1 - 4) })
    if (g.kind === 'mela') {
      this.stands.push({ kind: 'wheel', box: box((x0 + x1) / 2 - 3, mid - 2, (x0 + x1) / 2 + 3, mid + 2) })
      for (let z = z0; z < z1 - 3; z += rng.range(7.5, 9.5)) if (Math.abs(z + 1.8 - mid) > 9) this.stands.push({ kind: 'tent', box: box(x0, z, x0 + 3.6, z + 3.6) })
    }
  }

  private plant(rng: Rng) {
    const { xs, zs, ground: g, canal, rail } = this.plan, add = (x: number, z: number) => this.trees.push({ x, z, size: rng.range(0.8, 1.25) })
    // Round the open ground, with room to drive between them.
    for (let z = zs[g.row] + 16; z < zs[g.row + 2] - 12; z += 13) { add(xs[g.col] + 10.5, z + rng.range(-2, 2)); add(xs[g.col + 1] - 10.5, z + rng.range(-2, 2)) }
    for (let x = xs[g.col] + 22; x < xs[g.col + 1] - 14; x += 12) if (Math.abs(x - g.track) > 6) { add(x, zs[g.row] + 11 + rng.range(0, 2)); add(x, zs[g.row + 2] - 11 - rng.range(0, 2)) }
    // The canal garden.
    const near = canal.garden > 0 ? canal.z1 : canal.z0
    for (let x = xs[0] + 14; x < xs[6] - 10; x += rng.range(11, 19)) if (this.bridges.every((b) => Math.abs(x - b.x) > 9) && Math.abs(x - rail.x) > 8) add(x, near + canal.garden * rng.range(3.5, 15))
  }

  private fence() {
    const { xs, zs, canal, rail } = this.plan, b = this.bounds
    for (const h of this.buildings) this.solids.push(h.box)
    for (const s of this.stands) this.solids.push(s.box)
    // The ledge between a house and the canal is just wide enough to get wedged in.
    for (const { box: h } of this.buildings) {
      if (Math.abs(h.z1 - canal.z0 + 2) < 0.1) this.solids.push(box(h.x0, h.z1, h.x1, canal.z0))
      if (Math.abs(h.z0 - canal.z1 - 2) < 0.1) this.solids.push(box(h.x0, canal.z1, h.x1, h.z0))
    }
    let x = b.x0
    for (const { x: at, half } of this.bridges) { this.solids.push(box(x, canal.z0, at - half, canal.z1)); x = at + half }
    this.solids.push(box(x, canal.z0, b.x1, canal.z1))
    // The outer ends of the garden.
    const [g0, g1] = canal.garden > 0 ? [canal.z1, zs[canal.row + 1]] : [zs[canal.row], canal.z0]
    this.solids.push(box(b.x0, g0, xs[0] - FRONT, g1), box(xs[6] + FRONT, g0, b.x1, g1))
    let z = b.z0
    for (const r of rail.rows) { this.solids.push(box(rail.x0 - 0.3, z, rail.x1 + 0.3, zs[r] - ROAD_HALF)); z = zs[r] + ROAD_HALF }
    this.solids.push(box(rail.x0 - 0.3, z, rail.x1 + 0.3, b.z1))
  }

  /** Finds a front for every shop: on a road, against a house, spread over all parts of the city. False if there is no room. */
  private open(rng: Rng): boolean {
    type Front = Omit<Place, 'id' | 'name' | 'goods' | 'station'>
    const { rail, shops } = this.plan, fronts: Front[] = []
    for (const e of this.edges) if (e.kind === 'road' && !e.bridge) for (let s = 14; s <= e.length - 14; s += 4) for (const side of [1, -1] as const) {
      const p = this.at(e, s, side * 7.4), wall = (along: number) => { const q = this.at(e, s + along, side * (FRONT + 0.8)); return this.buildings.some((b) => inBox(b.box, q)) }
      if (Math.abs(p.x - rail.x) < 13 || this.near(p).some((b) => inBox(b, p, 0.8)) || this.treesNear(p).some((t) => dist(t, p) < 4) || ![-2.6, 0, 2.6].every(wall)) continue
      fronts.push({ ...p, nx: e.axis === 'h' ? 0 : side, nz: e.axis === 'h' ? side : 0, edge: e.id, s, sector: this.sectorOf(p.x, p.z) })
    }
    const taken: Front[] = [], use = (f: Front, shop: Shop) => { taken.push(f); this.places.push({ ...f, id: this.places.length, name: shop.name, goods: shop.goods, station: shop.mark === 'station' }); if (shop.mark) this.landmark(shop.mark, f) }
    // The station first: by a level crossing, as close to the rails as it can be.
    const byRail = fronts.filter((f) => this.edges[f.edge].crossing).sort((a, b) => Math.abs(a.x - rail.x) - Math.abs(b.x - rail.x))
    if (!byRail.length) return false
    use(rng.pick(byRail.slice(0, 6)), shops[0])
    const rest = rng.shuffle(shops.slice(1, 4)).concat(shops.slice(4)), each = PLACES / 6
    // The landmarks go round the sectors before the ordinary shops do.
    for (let i = 0, from = rng.int(0, 5); i < rest.length; i++) {
      const count = (s: number) => taken.filter((t) => t.sector === s).length, sector = [0, 1, 2, 3, 4, 5].map((k) => (k + from + i) % 6).filter((s) => count(s) < each).sort((a, b) => count(a) - count(b))[0]
      const here = fronts.filter((f) => f.sector === sector)
      let f: Front | undefined
      for (let apart = 40; apart >= 17 && !f; apart -= 4) { const fits = here.filter((h) => taken.every((t) => dist(t, h) > apart)); if (fits.length) f = rng.pick(fits) }
      if (!f) return false
      use(f, rest[i])
    }
    // Runs start a little before a shop.
    return this.places.filter((p) => !p.station && (p.s > 46 || this.edges[p.edge].length - p.s > 46)).length >= 3
  }

  /** The house behind a shop becomes a landmark. */
  private landmark(kind: LandmarkKind, f: { x: number; z: number; nx: number; nz: number }) {
    const q = { x: f.x + f.nx * 3.6, z: f.z + f.nz * 3.6 }, house = this.buildings.find((b) => inBox(b.box, q))!
    house.landmark = kind; house.height = { clock: 5, tank: 3.5, station: 6, cinema: 9, library: 6, kiln: 3.5, kite: 6.5 }[kind]; house.nx = -f.nx; house.nz = -f.nz
  }

  private eachCell(b: Box, use: (key: number) => void) {
    // Grown by a rickshaw's size, so one lookup at a point is enough.
    for (let x = Math.floor((b.x0 - 2.5) / CELL); x <= Math.floor((b.x1 + 2.5) / CELL); x++) for (let z = Math.floor((b.z0 - 2.5) / CELL); z <= Math.floor((b.z1 + 2.5) / CELL); z++) use(x * 4096 + z)
  }
}

const CELL = 12
const cellKey = (x: number, z: number) => Math.floor(x / CELL) * 4096 + Math.floor(z / CELL)
