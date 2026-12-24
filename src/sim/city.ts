import { type Box, type Vec, box } from './math'
import { Rng } from './rng'

/**
 * Pahiyapur ("wheel town"), an invented city. The street plan never changes, so it can be learnt;
 * what happens in it changes with every seed.
 *
 * Streets run along two sets of lines. A canal crosses the city from west to east and a railway from north to south.
 */
export const XS = [-186, -122, -60, 0, 64, 132, 194]
export const ZS = [-158, -102, -48, 22, 78, 136]
export const CANAL = { z0: -20, z1: -6, row: 2 }
export const RAIL = { x: 98, x0: 93, x1: 103, col: 4, rows: [0, 2, 3, 5] }

export const ROAD_HALF = 7
export const LANE_HALF = 3
/** From the middle of a road to the fronts of its houses: half a road and a pavement. */
export const FRONT = 10
/** How far from the middle of a junction the stop lines are. */
export const JUNCTION = 8.5
/** Traffic keeps to the left. */
export const LANE_OFFSET = 3.5

export const ROW_NAMES = ['Qila Road', 'Motia Road', 'North Nehar Road', 'South Nehar Road', 'Maidan Road', 'Bhatta Road']
export const COL_NAMES = ['Purani Road', 'Patang Street', 'Ghanta Ghar Street', 'Halwa Street', 'Station Road', 'Workshop Road', 'Sunrise Road']
export const SECTORS = ['Purani Basti', 'Motia Bazaar', 'Station Mohalla', 'Nehar Colony', 'Maidan', 'Workshop Side']

/** Each part of the city has its own electricity feeder. */
export const sectorOf = (x: number, z: number) => (z < (CANAL.z0 + CANAL.z1) / 2 ? 0 : 3) + (x < XS[2] ? 0 : x < XS[4] ? 1 : 2)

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
export interface Building { box: Box; height: number; tone: number; roof: number; sector: number; landmark?: 'clock' | 'tank' | 'station' | 'cinema' }
export interface Tree { x: number; z: number; size: number }
export interface Place { id: number; name: string; x: number; z: number; /** Towards the houses. */ nx: number; nz: number; edge: number; s: number; sector: number; goods: string[]; station: boolean }

type PlaceSpec = [name: string, axis: 'h' | 'v', line: number, cell: number, t: number, side: 1 | -1, goods: string[]]
/** side: 1 towards +z or +x. */
const PLACES: PlaceSpec[] = [
  ['Teen Cup Chai', 'h', 3, 1, 0.6, 1, ['flask of chai', 'tray of samosas']],
  ['Patang Corner', 'v', 1, 1, 0.3, 1, ['box of kites', 'reel of string']],
  ['Bulbul Tailors', 'h', 1, 0, 0.3, -1, ['school uniforms', 'wedding waistcoat']],
  ['Purani Book Stall', 'h', 0, 1, 0.5, 1, ['old novels', 'exam papers']],
  ['Dadi Ka Achaar', 'v', 0, 1, 0.75, 1, ['jar of pickle', 'lemon chutney']],
  ['Motia Flowers', 'h', 1, 2, 0.75, 1, ['jasmine garlands', 'rose petals']],
  ['Halwa House', 'v', 3, 0, 0.5, -1, ['pan of halwa', 'box of sweets']],
  ['Ghanta Ghar Clocks', 'h', 2, 2, 0.3, -1, ['mended clock', 'wall clock']],
  ['Chaandni Cinema', 'h', 1, 3, 0.4, -1, ['film posters', 'reel of film']],
  ['Baraf Khana', 'v', 4, 0, 0.6, -1, ['block of ice', 'kulfi']],
  ['Pahiyapur Station', 'h', 2, 4, 0.12, -1, ['express parcel', 'railway post']],
  ['Coolie Canteen', 'v', 5, 1, 0.4, 1, ['tiffin boxes', 'hot parathas']],
  ['Sunrise School', 'v', 6, 0, 0.5, -1, ['chalk and slates', 'science models']],
  ['Radio Repair', 'h', 0, 5, 0.6, 1, ['mended radio', 'box of valves']],
  ['Canal View Flats', 'h', 3, 0, 0.35, 1, ['clean laundry', 'house keys']],
  ['Dr Raat Rani Clinic', 'v', 1, 4, 0.5, -1, ['cough syrup', 'new spectacles']],
  ['Nehar Nursery', 'v', 0, 4, 0.5, 1, ['mango sapling', 'pots of basil']],
  ['Maidan Sports', 'v', 2, 4, 0.3, -1, ['cricket bats', 'tape balls']],
  ['Gol Gappa Point', 'h', 5, 2, 0.3, -1, ['gol gappay', 'tamarind water']],
  ['Aam Mandi', 'h', 4, 3, 0.6, 1, ['crate of mangoes', 'melons']],
  ['Pehli Gear Workshop', 'v', 5, 4, 0.3, -1, ['gearbox', 'spare tyre']],
  ['Bhatta Potters', 'h', 5, 4, 0.12, -1, ['clay pots', 'garden tiles']],
  ['Steel Bartan', 'h', 4, 5, 0.25, -1, ['steel plates', 'pressure cooker']],
  ['Dhobi Ghat', 'h', 3, 5, 0.55, -1, ['pressed shirts', 'bed sheets']],
]

/** Narrow lanes through the blocks. axis 'v' runs along z at `at`; cells are [col, row]. */
const LANES: { axis: 'h' | 'v'; at: number; cells: [number, number][] }[] = [
  { axis: 'v', at: -28, cells: [[2, 0]] },
  { axis: 'v', at: 32, cells: [[3, 1]] },
  { axis: 'h', at: -76, cells: [[0, 1], [1, 1]] },
  { axis: 'v', at: -154, cells: [[0, 3]] },
  { axis: 'h', at: 50, cells: [[3, 3]] },
  { axis: 'v', at: 164, cells: [[5, 3], [5, 4]] },
  { axis: 'h', at: -130, cells: [[5, 0]] },
  { axis: 'h', at: 108, cells: [[1, 4]] },
  // A dirt track over the open ground.
  { axis: 'v', at: -22, cells: [[2, 3], [2, 4]] },
]
/** Street sections that are lanes instead of roads: [column, row]. The last is the wooden bridge. */
const LANE_COLS: [number, number][] = [[1, 0], [6, 2]]
const GONE_COLS: [number, number][] = [[0, 2], [2, 2], [4, 2]]
/** [row, column]: the railway cuts two streets, and the open ground swallows a third. */
const GONE_ROWS: [number, number][] = [[1, 4], [4, 4], [4, 2]]
const has = (list: [number, number][], a: number, b: number) => list.some(([x, y]) => x === a && y === b)
const isGround = (c: number, r: number) => c === 2 && (r === 3 || r === 4)

type EdgeKind = 'road' | 'lane' | null
export const colKind = (c: number, r: number): EdgeKind => (has(GONE_COLS, c, r) ? null : has(LANE_COLS, c, r) ? 'lane' : 'road')
export const rowKind = (r: number, c: number): EdgeKind => (has(GONE_ROWS, r, c) ? null : 'road')

export class City {
  readonly nodes: Node[] = []
  readonly edges: Edge[] = []
  readonly buildings: Building[] = []
  readonly trees: Tree[] = []
  readonly places: Place[] = []
  /** Everything a rickshaw cannot drive through. */
  readonly solids: Box[] = []
  readonly bounds: Box = box(XS[0] - FRONT - 18, ZS[0] - FRONT - 18, XS[6] + FRONT + 18, ZS[5] + FRONT + 18)
  private readonly byKey = new Map<string, number>()
  private readonly grid = new Map<number, Box[]>()
  private readonly treeGrid = new Map<number, Tree[]>()

  constructor() {
    this.layStreets()
    this.build(new Rng('pahiyapur'))
    this.plant(new Rng('pahiyapur trees'))
    this.fence()
    this.open()
    for (const s of this.solids) this.eachCell(s, (k) => { (this.grid.get(k) ?? this.grid.set(k, []).get(k)!).push(s) })
    for (const t of this.trees) this.eachCell(box(t.x - 1, t.z - 1, t.x + 1, t.z + 1), (k) => { (this.treeGrid.get(k) ?? this.treeGrid.set(k, []).get(k)!).push(t) })
  }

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
        crossing: axis === 'h' && stops[i] < RAIL.x && stops[i + 1] > RAIL.x, bridge: axis === 'v' && stops[i] < CANAL.z0 && stops[i + 1] > CANAL.z1,
      }
      this.edges.push(e); this.nodes[a].edges.push(e.id); this.nodes[b].edges.push(e.id)
    }
  }

  private layStreets() {
    // Where lanes meet the streets they start from.
    const cutsOnRow = (r: number, c: number) => LANES.filter((l) => l.axis === 'v' && l.cells.some(([lc, lr]) => lc === c && (lr === r || lr === r - 1))).map((l) => l.at)
    const cutsOnCol = (c: number, r: number) => LANES.filter((l) => l.axis === 'h' && l.cells.some(([lc, lr]) => lr === r && (lc === c || lc === c - 1))).map((l) => l.at)
    ZS.forEach((z, r) => { for (let c = 0; c < XS.length - 1; c++) { const k = rowKind(r, c); if (k) this.street('h', z, XS[c], XS[c + 1], cutsOnRow(r, c), k, ROW_NAMES[r]) } })
    XS.forEach((x, c) => { for (let r = 0; r < ZS.length - 1; r++) { const k = colKind(c, r); if (k) this.street('v', x, ZS[r], ZS[r + 1], cutsOnCol(c, r), k, COL_NAMES[c]) } })
    for (const l of LANES) for (const [c, r] of l.cells) {
      if (l.axis === 'h') this.street('h', l.at, XS[c], XS[c + 1], [], 'lane', 'the lane')
      // The track over the open ground has no street in its middle.
      else if (isGround(c, r)) { if (r === 3) this.street('v', l.at, ZS[3], ZS[5], [], 'lane', 'the maidan track') }
      else this.street('v', l.at, ZS[r], ZS[r + 1], [], 'lane', 'the lane')
    }
    for (const n of this.nodes) {
      const roads = n.edges.map((id) => this.edges[id]).filter((e) => e.kind === 'road')
      n.lights = roads.length >= 3
      n.r = n.lights || new Set(roads.map((e) => e.axis)).size === 2 ? JUNCTION : 0
    }
  }

  private build(rng: Rng) {
    const inset = (k: EdgeKind) => (k === 'road' ? FRONT : k === 'lane' ? LANE_HALF + 0.6 : 0)
    for (let c = 0; c < XS.length - 1; c++) for (let r = 0; r < ZS.length - 1; r++) {
      if (isGround(c, r)) continue
      const whole = box(XS[c] + inset(colKind(c, r)), ZS[r] + inset(rowKind(r, c)), XS[c + 1] - inset(colKind(c + 1, r)), ZS[r + 1] - inset(rowKind(r + 1, c)))
      let parts = [whole]
      // The south bank of the canal is a garden.
      if (r === CANAL.row) parts = [box(whole.x0, whole.z0, whole.x1, CANAL.z0 - 2)]
      if (c === RAIL.col) parts = parts.flatMap((p) => [box(p.x0, p.z0, RAIL.x0 - 1, p.z1), box(RAIL.x1 + 1, p.z0, p.x1, p.z1)])
      for (const l of LANES) if (l.cells.some(([lc, lr]) => lc === c && lr === r)) {
        const g = LANE_HALF + 0.6
        parts = parts.flatMap((p) => (l.axis === 'v' ? [box(p.x0, p.z0, l.at - g, p.z1), box(l.at + g, p.z0, p.x1, p.z1)] : [box(p.x0, p.z0, p.x1, l.at - g), box(p.x0, l.at + g, p.x1, p.z1)]))
      }
      for (const p of parts) this.lots(p, rng)
    }
    // Houses all round the edge close the city off.
    const b = this.bounds, [w, e] = [XS[0] - FRONT, XS[6] + FRONT], [n, s] = [ZS[0] - FRONT, ZS[5] + FRONT]
    for (const p of [box(b.x0, n, w, s), box(e, n, b.x1, s)]) this.lots(p, rng)
    for (const [z0, z1] of [[b.z0, n], [s, b.z1]]) { this.lots(box(b.x0, z0, RAIL.x0 - 1, z1), rng); this.lots(box(RAIL.x1 + 1, z0, b.x1, z1), rng) }
    this.landmark('clock', -14, -62); this.landmark('station', 86, -36); this.landmark('cinema', 20, -118); this.landmark('tank', 146, 92)
  }

  private lots(b: Box, rng: Rng) {
    const w = b.x1 - b.x0, d = b.z1 - b.z0
    if (w < 3 || d < 3) return
    if (w > 21 || (w > 15 && w >= d && rng.chance(0.6))) { const x = b.x0 + w * rng.range(0.38, 0.62); this.lots({ ...b, x1: x }, rng); this.lots({ ...b, x0: x }, rng); return }
    if (d > 21 || (d > 15 && rng.chance(0.6))) { const z = b.z0 + d * rng.range(0.38, 0.62); this.lots({ ...b, z1: z }, rng); this.lots({ ...b, z0: z }, rng); return }
    const floors = rng.pick([1, 2, 2, 2, 3])
    this.buildings.push({ box: b, height: floors * 3.1 + rng.range(0.4, 1.2), tone: rng.next(), roof: rng.next(), sector: sectorOf((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2) })
  }

  private landmark(kind: NonNullable<Building['landmark']>, x: number, z: number) {
    const mid = (b: Building) => Math.hypot((b.box.x0 + b.box.x1) / 2 - x, (b.box.z0 + b.box.z1) / 2 - z)
    const best = this.buildings.reduce((a, b) => (mid(b) < mid(a) ? b : a))
    best.landmark = kind; best.height = { clock: 5, tank: 3.5, station: 6, cinema: 9 }[kind]
  }

  private plant(rng: Rng) {
    const add = (x: number, z: number) => this.trees.push({ x, z, size: rng.range(0.8, 1.25) })
    // Round the open ground, with room to drive between them.
    for (let z = ZS[3] + 16; z < ZS[5] - 12; z += 13) { add(XS[2] + 10.5, z + rng.range(-2, 2)); add(XS[3] - 10.5, z + rng.range(-2, 2)) }
    for (let x = XS[2] + 22; x < XS[3] - 14; x += 12) if (Math.abs(x + 22) > 6) { add(x, ZS[3] + 11 + rng.range(0, 2)); add(x, ZS[5] - 11 - rng.range(0, 2)) }
    // The canal garden.
    for (let x = XS[0] + 14; x < XS[6] - 10; x += rng.range(11, 19)) if ([1, 3, 5, 6].every((c) => Math.abs(x - XS[c]) > 9) && Math.abs(x - RAIL.x) > 8) add(x, rng.range(-2.5, 9))
  }

  private fence() {
    for (const b of this.buildings) this.solids.push(b.box)
    const bank = [...[1, 3, 5].map((c) => [XS[c], ROAD_HALF]), [XS[6], LANE_HALF]]
    let x = this.bounds.x0
    for (const [at, half] of bank) { this.solids.push(box(x, CANAL.z0, at - half, CANAL.z1)); x = at + half }
    this.solids.push(box(x, CANAL.z0, this.bounds.x1, CANAL.z1))
    // The outer ends of the garden.
    this.solids.push(box(this.bounds.x0, CANAL.z1, XS[0] - FRONT, ZS[3]), box(XS[6] + FRONT, CANAL.z1, this.bounds.x1, ZS[3]))
    let z = this.bounds.z0
    for (const r of RAIL.rows) { this.solids.push(box(RAIL.x0 - 0.3, z, RAIL.x1 + 0.3, ZS[r] - ROAD_HALF)); z = ZS[r] + ROAD_HALF }
    this.solids.push(box(RAIL.x0 - 0.3, z, RAIL.x1 + 0.3, this.bounds.z1))
  }

  private open() {
    PLACES.forEach(([name, axis, line, cell, t, side, goods], id) => {
      const lines = axis === 'h' ? XS : ZS, along = lines[cell] + (lines[cell + 1] - lines[cell]) * t, off = side * 7.4
      const p = axis === 'h' ? { x: along, z: ZS[line] + off } : { x: XS[line] + off, z: along }
      const on = this.nearest(axis === 'h' ? { x: along, z: ZS[line] } : { x: XS[line], z: along })
      this.places.push({ id, name, ...p, nx: axis === 'h' ? 0 : side, nz: axis === 'h' ? side : 0, edge: on.edge.id, s: on.s, sector: sectorOf(p.x, p.z), goods, station: name.endsWith('Station') })
    })
  }

  private eachCell(b: Box, use: (key: number) => void) {
    // Grown by a rickshaw's size, so one lookup at a point is enough.
    for (let x = Math.floor((b.x0 - 2.5) / CELL); x <= Math.floor((b.x1 + 2.5) / CELL); x++) for (let z = Math.floor((b.z0 - 2.5) / CELL); z <= Math.floor((b.z1 + 2.5) / CELL); z++) use(x * 4096 + z)
  }
}

const CELL = 12
const cellKey = (x: number, z: number) => Math.floor(x / CELL) * 4096 + Math.floor(z / CELL)
