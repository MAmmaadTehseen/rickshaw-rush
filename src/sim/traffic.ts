import { type City, type Edge, LANE_OFFSET, type Node } from './city'
import { type Vec, approach, clamp, forwardOf, leftOf, lerp, wrap } from './math'
import type { Rng } from './rng'
import { STEP } from './rickshaw'

export type CarKind = 'car' | 'van' | 'bus' | 'bike' | 'cart' | 'rickshaw'
export interface CarSpec { long: number; wide: number; cruise: number; offset: number; share: number }
/** Sizes are halves, in metres. */
export const CARS: Record<CarKind, CarSpec> = {
  car: { long: 1.95, wide: 0.85, cruise: 8.8, offset: LANE_OFFSET, share: 9 },
  rickshaw: { long: 1.4, wide: 0.7, cruise: 8, offset: 3.9, share: 7 },
  bike: { long: 0.95, wide: 0.35, cruise: 10, offset: 5.2, share: 8 },
  van: { long: 2.3, wide: 0.95, cruise: 7.8, offset: LANE_OFFSET, share: 4 },
  bus: { long: 3.9, wide: 1.2, cruise: 6.8, offset: 3.3, share: 3 },
  cart: { long: 1.7, wide: 0.75, cruise: 3.4, offset: 4.9, share: 3 },
}

interface Turn { p0: Vec; mid: Vec; p1: Vec; length: number; edge: number; dir: 1 | -1 }
export interface Car {
  id: number; kind: CarKind; spec: CarSpec; tone: number
  edge: number; dir: 1 | -1
  /** Metres gone along this street, or along the turn while there is one. */
  s: number
  turn: Turn | null
  next: { edge: number; dir: 1 | -1 } | null
  speed: number
  x: number; z: number; yaw: number
  /** Pushed off its line by a knock, and coming back. */
  ox: number; oz: number; ovx: number; ovz: number
  /** Seconds left of keeping to the kerb because somebody blew a horn. */
  yields: number
  /** Seconds it has been held up by others. */
  held: number
  /** Seconds left of squeezing through a jam. */
  squeeze: number
  /** For near misses: passing close right now, and a rest before it counts again. */
  close: boolean; rest: number
}

/** What traffic has to know about the city at this moment. */
export interface Rules {
  time: number
  /** Which way has green, or null while all wait. */
  green(n: Node): 'h' | 'v' | null
  dark(n: Node): boolean
  /** No through traffic: a wedding or a game of cricket. */
  shut(e: Edge): boolean
  /** Metres to a crowd on this street ahead of a car, if there is one. */
  crowd(p: Vec, yaw: number): number
  gatesDown(z: number): boolean
}

const CYCLE = 13, GREEN = 5.3, HALF = CYCLE / 2
export function greenAt(n: Node, time: number): 'h' | 'v' | null {
  const t = (time + (n.id * 3.7) % CYCLE) % CYCLE
  return t < GREEN ? 'v' : t < HALF ? null : t < HALF + GREEN ? 'h' : null
}

/** The player, as other drivers see one: where, and how fast which way. */
export interface Mover extends Vec { vx: number; vz: number; speed: number }

export class Traffic {
  readonly cars: Car[] = []
  /** Which car a junction without power has let in. */
  private readonly turnOf = new Map<number, number>()

  constructor(private readonly city: City, private readonly rng: Rng, count: number, clearOf: Vec) {
    const deck = (Object.keys(CARS) as CarKind[]).flatMap((k) => Array<CarKind>(CARS[k].share).fill(k))
    const roads = city.edges.filter((e) => e.kind === 'road' && e.length > 30)
    for (let i = 0, tries = 0; i < count && tries < count * 20; tries++) {
      const e = rng.pick(roads), dir = rng.chance(0.5) ? 1 : -1, kind = rng.pick(deck)
      const c: Car = { id: i, kind, spec: CARS[kind], tone: rng.next(), edge: e.id, dir, s: rng.range(10, e.length - 10), turn: null, next: null, speed: 4, x: 0, z: 0, yaw: 0, ox: 0, oz: 0, ovx: 0, ovz: 0, yields: 0, held: 0, squeeze: 0, close: false, rest: 0 }
      this.place(c, true)
      if (Math.hypot(c.x - clearOf.x, c.z - clearOf.z) < 24 || Math.abs(c.x - city.plan.rail.x) < 9 || this.cars.some((o) => Math.hypot(o.x - c.x, o.z - c.z) < 9)) continue
      this.cars.push(c); i++
    }
  }

  /** Blowing the horn: those ahead keep to the kerb for a moment. */
  horn(x: number, z: number, yaw: number) {
    const f = forwardOf(yaw), l = leftOf(yaw)
    for (const c of this.cars) {
      const dx = c.x - x, dz = c.z - z, ahead = dx * f.x + dz * f.z
      if (ahead > 0 && ahead < 26 && Math.abs(dx * l.x + dz * l.z) < 5) c.yields = 2.2
    }
  }

  step(rules: Rules, player: Mover) {
    for (const c of this.cars) this.drive(c, rules, player)
  }

  private drive(c: Car, rules: Rules, player: Mover) {
    const city = this.city, e = city.edges[c.edge], f = forwardOf(c.yaw), l = leftOf(c.yaw)
    c.yields = Math.max(0, c.yields - STEP); c.squeeze = Math.max(0, c.squeeze - STEP); c.rest = Math.max(0, c.rest - STEP)
    let room = Infinity, others = false

    // Whoever is in front, the player too.
    if (c.squeeze === 0) {
      for (const o of this.cars) {
        // Most cars are far away; this check comes before anything dearer.
        const dx = o.x - c.x, dz = o.z - c.z
        if (dx > 17 || dx < -17 || dz > 17 || dz < -17 || o === c) continue
        const gap = this.gapTo(c, f, l, o.x, o.z, o.spec.long, o.spec.wide)
        if (gap < room) { room = gap; others = true }
      }
    }
    // The player is never pushed through, not even out of a jam: then they only creep.
    const mine = this.gapTo(c, f, l, player.x, player.z, 1.4, 0.8)
    if (c.squeeze === 0 && mine < room) { room = mine; others = true }
    const watch = this.watch(c, f, l, player)
    if (watch === 'brake') { room = 0; others = false }
    if (watch === 'aside') c.yields = Math.max(c.yields, 0.5)
    const crowd = rules.crowd(c, c.yaw)
    if (crowd < room) { room = crowd - c.spec.long; others = false }

    let cruise = c.spec.cruise * (c.yields > 0 ? 0.6 : 1)
    if (c.squeeze > 0 && mine < 4) cruise = 2
    if (c.turn) cruise = Math.min(cruise, 5.8)
    else {
      const endNode = city.nodes[c.dir > 0 ? e.b : e.a], end = e.length - endNode.r, left = end - c.s
      c.next ??= this.choose(c, e, endNode, rules)
      if (endNode.r > 0 && left < 30) {
        cruise = Math.min(cruise, 5.8 + left * 0.4)
        if (left > -0.5 && this.mustWait(c, e, endNode, rules, left)) { const r = left - c.spec.long - 0.4; if (r < room) { room = r; others = false } }
      }
      if (e.crossing && rules.gatesDown(city.nodes[e.a].z)) {
        const at = (city.plan.rail.x - city.nodes[e.a].x), toLine = (c.dir > 0 ? at : e.length - at) - 8 - c.s - c.spec.long
        if (toLine > -3 && toLine < room) { room = toLine; others = false }
      }
    }
    const want = Math.min(cruise, Math.sqrt(2 * 7 * Math.max(0, room)))
    c.speed = approach(c.speed, want, (want < c.speed ? 13 : 4.5) * STEP)
    c.s += c.speed * STEP

    // Nobody waits for ever: turn back before a crowd, squeeze through a jam.
    c.held = c.speed < 0.4 ? c.held + STEP : 0
    if (!c.turn && crowd < 14 && c.held > 2.5) { c.dir = c.dir > 0 ? -1 : 1; c.s = e.length - c.s; c.next = null; c.held = 0; const { x, z } = c; this.place(c, false); c.ox += x - c.x; c.oz += z - c.z }
    if (others && c.held > 4.5) { c.squeeze = 2; c.held = 0 }

    this.advance(c, rules)
    c.ovx += (-c.ox * 9 - c.ovx * 5) * STEP; c.ovz += (-c.oz * 9 - c.ovz * 5) * STEP
    c.ox += c.ovx * STEP; c.oz += c.ovz * STEP
    this.place(c, false)
  }

  /** What a driver who looks out does about the player: stops for one who is about to cross in front, keeps to the kerb for one who comes at him. */
  private watch(c: Car, f: Vec, l: Vec, p: Mover): 'brake' | 'aside' | null {
    const dx = p.x - c.x, dz = p.z - c.z, pace = Math.hypot(p.vx, p.vz)
    if (pace < 4 || dx * dx + dz * dz > 32 * 32) return null
    const along = (p.vx * f.x + p.vz * f.z) / pace, ahead = dx * f.x + dz * f.z, across = dx * l.x + dz * l.z
    if (along < -0.7) return ahead > 0 && Math.abs(across) < 2.6 ? 'aside' : null
    if (Math.abs(along) > 0.75) return null
    // Already in the player's way: stopping there would be the worst thing to do.
    const ux = p.vx / pace, uz = p.vz / pace, before = -(dx * ux + dz * uz), beside = Math.abs(dx * uz - dz * ux)
    if (before < 0 || beside < 1.4 + c.spec.long) return null
    // Where both will be when they are closest, if this one keeps going.
    const mine = Math.max(c.speed, 4), rx = p.vx - f.x * mine, rz = p.vz - f.z * mine, t = -(dx * rx + dz * rz) / (rx * rx + rz * rz || 1)
    return t > 0 && t < 1.9 && Math.hypot(dx + rx * t, dz + rz * t) < 2.2 + c.spec.long ? 'brake' : null
  }

  /** Free metres to something in a car's way, or Infinity when it is not in the way. */
  private gapTo(c: Car, f: Vec, l: Vec, x: number, z: number, long: number, wide: number) {
    const dx = x - c.x, dz = z - c.z
    if (dx > 17 || dx < -17 || dz > 17 || dz < -17) return Infinity
    const ahead = dx * f.x + dz * f.z
    if (ahead <= 0 || Math.abs(dx * l.x + dz * l.z) > (wide + c.spec.wide) * 0.95 + 0.15) return Infinity
    return ahead - long - c.spec.long - 1.1
  }

  private mustWait(c: Car, e: Edge, n: Node, rules: Rules, left: number) {
    if (n.lights) {
      if (rules.dark(n)) {
        // No signal: one at a time, whoever comes first.
        const holder = this.turnOf.get(n.id)
        if (holder === c.id) return false
        if (holder === undefined && left < 6) { this.turnOf.set(n.id, c.id); return false }
        return left < 14
      }
      const green = rules.green(n)
      if (green !== e.axis && !(green === null && left < 2.5 && c.speed > 3)) return true
    }
    // Do not drive into a junction that cannot be left.
    const next = c.next
    return !!next && this.cars.some((o) => o !== c && !o.turn && o.edge === next.edge && o.dir === next.dir && o.speed < 1 && o.s < n.r + o.spec.long + c.spec.long * 2 + 1.5)
  }

  private choose(c: Car, e: Edge, n: Node, rules: Rules): { edge: number; dir: 1 | -1 } {
    const all = n.edges.map((id) => this.city.edges[id]).filter((o) => o.kind === 'road' && o !== e)
    const open = all.filter((o) => !rules.shut(o)), go = (o: Edge) => ({ edge: o.id, dir: (o.a === n.id ? 1 : -1) as 1 | -1 })
    // Caught between a crowd and a corner: on ahead of the crowd, not back and forth.
    if (!open.length && all.length && rules.shut(e)) return go(all.find((o) => o.axis === e.axis) ?? all[0])
    if (!open.length) return { edge: e.id, dir: c.dir > 0 ? -1 : 1 }
    // Mostly straight on.
    const straight = open.find((o) => o.axis === e.axis)
    return go(straight && this.rng.chance(0.5) ? straight : this.rng.pick(open))
  }

  private advance(c: Car, rules: Rules) {
    const city = this.city
    if (c.turn) {
      if (c.s < c.turn.length) return
      const t = c.turn, e = city.edges[t.edge], from = city.nodes[t.dir > 0 ? e.a : e.b]
      c.s = from.r + (c.s - t.length); c.edge = t.edge; c.dir = t.dir; c.turn = null; c.next = null
      if (this.turnOf.get(from.id) === c.id) this.turnOf.delete(from.id)
      return
    }
    const e = city.edges[c.edge], n = city.nodes[c.dir > 0 ? e.b : e.a], end = e.length - n.r
    if (c.s < end) return
    let next = c.next ?? this.choose(c, e, n, rules)
    if (rules.shut(city.edges[next.edge]) && next.edge !== c.edge) next = this.choose(c, e, n, rules)
    const to = city.edges[next.edge]
    if (n.r === 0) { c.s -= end; c.edge = next.edge; c.dir = next.dir; c.next = null; return }
    const p0 = this.lane(e, c.dir, end, c.spec.offset), p1 = this.lane(to, next.dir, n.r, c.spec.offset)
    const mid = to === e ? { x: n.x, z: n.z } : to.axis === e.axis ? { x: (p0.x + p1.x) / 2, z: (p0.z + p1.z) / 2 } : e.axis === 'h' ? { x: p1.x, z: p0.z } : { x: p0.x, z: p1.z }
    const length = (Math.hypot(p1.x - p0.x, p1.z - p0.z) + Math.hypot(mid.x - p0.x, mid.z - p0.z) + Math.hypot(p1.x - mid.x, p1.z - mid.z)) / 2
    c.turn = { p0, mid, p1, length, ...next }; c.s -= end
  }

  /** A point on the left-hand lane of a street, `s` metres along the way of travel. */
  private lane(e: Edge, dir: 1 | -1, s: number, offset: number): Vec {
    // Left of +x is -z, left of +z is +x.
    return this.city.at(e, dir > 0 ? s : e.length - s, (e.axis === 'h' ? -offset : offset) * dir)
  }

  private place(c: Car, atOnce: boolean) {
    let p: Vec, yaw: number
    if (c.turn) {
      const { p0, mid, p1, length } = c.turn, k = clamp(c.s / length, 0, 1)
      const ax = lerp(p0.x, mid.x, k), az = lerp(p0.z, mid.z, k), bx = lerp(mid.x, p1.x, k), bz = lerp(mid.z, p1.z, k)
      p = { x: lerp(ax, bx, k), z: lerp(az, bz, k) }; yaw = Math.atan2(bx - ax, bz - az)
    } else {
      const e = this.city.edges[c.edge]
      p = this.lane(e, c.dir, c.s, c.spec.offset + (c.yields > 0 ? 1 : 0))
      yaw = e.axis === 'h' ? (c.dir > 0 ? Math.PI / 2 : -Math.PI / 2) : c.dir > 0 ? 0 : Math.PI
    }
    c.yaw = atOnce ? yaw : wrap(c.yaw + clamp(wrap(yaw - c.yaw), -5 * STEP, 5 * STEP))
    const x = p.x + c.ox, z = p.z + c.oz
    // Changes of line are driven, not jumped.
    if (atOnce) { c.x = x; c.z = z } else { const k = Math.hypot(x - c.x, z - c.z) > 0.35 ? 0.2 : 1; c.x = lerp(c.x, x, k); c.z = lerp(c.z, z, k) }
  }
}
