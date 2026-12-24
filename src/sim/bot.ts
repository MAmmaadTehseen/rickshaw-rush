import { LANE_OFFSET } from './city'
import type { Offer, Parcel } from './jobs'
import { type Vec, approach, clamp, dist, forwardOf, leftOf, lerp, wrap } from './math'
import { findRoute } from './nav'
import { type Controls, STEP, idle, steerTowards } from './rickshaw'
import { Rng } from './rng'
import { BARAAT, baraatAt, inBaraat } from './troubles'
import { TUNING as T } from './tuning'
import type { Ball, World } from './world'

/** How well a bot drives. Bots press the same controls as a player and see nothing a player could not. */
export interface Skill {
  name: string
  /** Cruising speed and speed through a bend, m/s. */
  pace: number; bend: number
  /** Seconds between looking again at what to do. */
  think: number
  /** Unsteadiness of the wheel, 0 to 1. */
  wobble: number
  boosts: boolean
  /** Uses the troubles: goes for dark drops, weddings, catches, and round blocked streets. */
  streetwise: boolean
  /** How many of the balls it goes for, 0 to 1. */
  catches: number
  /** Parcels it likes to carry at once. */
  room: number
}
export const SKILLS = {
  learner: { name: 'Nayi Learner', pace: 10.5, bend: 4.6, think: 1.6, wobble: 0.5, boosts: false, streetwise: false, catches: 0, room: 1 },
  regular: { name: 'Pakka Regular', pace: 14, bend: 7, think: 0.9, wobble: 0.22, boosts: true, streetwise: false, catches: 0.5, room: 2 },
  ustad: { name: 'Bulbul Ustad', pace: 17, bend: 9.5, think: 0.45, wobble: 0.08, boosts: true, streetwise: true, catches: 1, room: 3 },
} satisfies Record<string, Skill>

type Task = { kind: 'pick'; offer: Offer } | { kind: 'drop'; parcel: Parcel }

/** A scripted driver. It is plain rules and route finding, not a trained model. */
export class Bot {
  private readonly c = idle()
  private readonly rng: Rng
  private task: Task | null = null
  private path: Vec[] = []
  private leg = 0
  private clock = 0
  private slow = 0
  private back = 0
  private sway = 0
  private seen: Ball | null = null
  private goes = false

  constructor(readonly skill: Skill, seed: string) { this.rng = new Rng(`${seed} ${skill.name}`) }

  drive(w: World): Controls {
    const p = w.player, s = this.skill, c = this.c
    this.clock -= STEP
    const gone = this.task && (this.task.kind === 'pick' ? !w.jobs.offers.includes(this.task.offer) : !w.load.includes(this.task.parcel))
    if (this.clock <= 0 || gone || !this.task) { this.clock = s.think; this.decide(w) }
    c.boost = c.drift = c.horn = false
    if (!this.path.length) { c.gas = 0; c.brake = 0.5; c.steer = 0; return c }

    // Backing out of a corner it has got itself into.
    this.slow = Math.abs(p.speed) < 1 ? this.slow + STEP : 0
    if (this.back > 0) { this.back -= STEP; c.gas = 0; c.brake = 1; c.steer = clamp(-this.aim(w, 5).turn * 2, -1, 1); return c }
    if (this.slow > 0.9) { this.slow = 0; this.back = this.rng.range(0.6, 1.3) }

    const reach = 4.5 + Math.abs(p.speed) * 0.45, near = this.aim(w, reach), far = this.aim(w, 7 + p.speed * p.speed * 0.045)
    this.sway = approach(this.sway, this.rng.range(-1, 1) * s.wobble, STEP * 2)
    const block = this.avoid(w)
    const ball = this.ball(w)
    c.steer = clamp(steerTowards((ball?.turn ?? near.turn) + block.turn, reach, p.speed) + this.sway, -1, 1)
    const sharp = clamp(Math.max(Math.abs(near.turn), Math.abs(far.turn)) / 0.9, 0, 1)
    let want = lerp(s.pace, s.bend, sharp)
    if (Math.abs(near.turn) > 1.3) want = 4
    want = Math.min(want, block.speed, ball?.speed ?? Infinity)
    if (s.streetwise && this.dance(w)) want = 3
    c.gas = p.speed < want ? 1 : 0
    c.brake = p.speed > want + 1.5 ? 1 : 0
    c.boost = s.boosts && sharp < 0.12 && p.boost > 0.3 && block.speed > 20 && far.left > 25
    c.horn = block.speed < 12
    return c
  }

  /** A ball in the air that comes down close to the way ahead: how far to turn for it, and how fast to go. */
  private ball(w: World): { turn: number; speed: number } | null {
    const b = w.ball, p = w.player
    if (!b || b.done || w.time < b.at || w.time > b.lands + 1.2) return null
    if (b !== this.seen) { this.seen = b; this.goes = this.rng.chance(this.skill.catches) }
    if (!this.goes) return null
    const to = w.time < b.lands ? { x: b.x1, z: b.z1 } : w.ballAt(b), turn = wrap(Math.atan2(to.x - p.x, to.z - p.z) - p.yaw)
    const d = dist(to, p)
    // Not there before the ball is.
    return d < 45 && (Math.abs(turn) < 0.6 || d < 2) ? { turn: d < 2 ? 0 : turn, speed: w.time < b.lands ? Math.max(2, d / Math.max(0.15, b.lands - w.time)) : 8 } : null
  }

  /** Is it worth stopping at the wedding for a moment? Only with a chain that the dance would save. */
  private dance(w: World) {
    const t = w.active.find((o) => o.kind === 'baraat')
    return !!t && w.chain > 2 && !w.danced.has(t) && t.until - w.time > 3 && inBaraat(t, w.time, w.player, 3)
  }

  /** Picks what to do next: the most money for the time it takes. */
  private decide(w: World) {
    const s = this.skill, p = w.player, toll = s.streetwise ? w.toll : () => 1
    let best = 0, task: Task | null = null, path: Vec[] = []
    const hold = w.chain > 1 ? w.meter * (T.chain.seconds - T.chain.quicker * (w.chain - 1)) : Infinity
    const speed = s.pace * 0.72
    const consider = (t: Task, goal: Vec, value: (seconds: number) => number) => {
      const r = findRoute(w.city, p, goal, toll), worth = value((r.length + 6) / speed) * (this.same(t) ? 1.25 : 1)
      if (worth > best) { best = worth; task = t; path = legs(r.points) }
    }
    for (const parcel of w.load) consider({ kind: 'drop', parcel }, w.goal(parcel.to), (sec) => ((s.streetwise ? w.payFor(parcel).pay : parcel.fare) * (sec < hold ? 1.5 : 1)) / (sec + 1))
    if (w.load.length < s.room && w.phase === 'run') for (const offer of w.jobs.offers) {
      const from = w.city.places[offer.from], to = w.goal(offer.to)
      const trip = (Math.abs(from.x - to.x) + Math.abs(from.z - to.z)) / speed
      consider({ kind: 'pick', offer }, from, (sec) => {
        // Too late for this one: at least be on the way to it, in case something closer turns up.
        if (sec + trip > w.left + T.overtime * 0.6 || w.time + sec > offer.until) return 0.01 / (sec + 1)
        // Going out of the way while something is on board puts the chain at risk.
        const risk = w.load.length && sec > hold * 0.5 ? 0.4 : 1
        // One more on board also makes everything else on board worth more.
        const more = s.streetwise ? w.load.reduce((sum, p) => sum + p.fare, 0) * T.pay.stack : 0
        return (((s.streetwise ? w.payFor(offer, w.load.length + 1).pay : offer.fare) + more) * risk) / (sec + trip * (w.load.length ? 0.6 : 1) + 2)
      })
    }
    this.task = task; this.path = path; this.leg = 1
  }

  private same(t: Task) {
    const o = this.task
    return !!o && ((o.kind === 'pick' && t.kind === 'pick' && o.offer === t.offer) || (o.kind === 'drop' && t.kind === 'drop' && o.parcel === t.parcel))
  }

  /** How far to turn towards a point some way along the path, on the proper side of the road. */
  private aim(w: World, reach: number): { turn: number; left: number } {
    const p = w.player, pts = this.path
    // Which leg of the path it is on: never backwards.
    while (this.leg < pts.length - 1 && progress(pts[this.leg - 1], pts[this.leg], p) > 0.98) this.leg++
    let i = this.leg, from = onto(pts[i - 1], pts[i], p), left = reach
    while (i < pts.length - 1 && dist(from, pts[i]) < left) { left -= dist(from, pts[i]); from = pts[i]; i++ }
    const d = dist(from, pts[i]) || 1, k = Math.min(1, left / d), dx = (pts[i].x - from.x) / d, dz = (pts[i].z - from.z) / d
    const at = { x: from.x + dx * d * k, z: from.z + dz * d * k }
    let rest = dist(at, pts[pts.length - 1])
    if (i < pts.length - 1) {
      const e = w.city.nearest(at).edge, keep = e.kind === 'lane' ? 0 : LANE_OFFSET - 0.4
      at.x += dz * keep; at.z -= dx * keep
    } else rest = 0
    return { turn: wrap(Math.atan2(at.x - p.x, at.z - p.z) - p.yaw), left: rest }
  }

  /** Steers round others and slows down for what cannot be passed. */
  private avoid(w: World): { turn: number; speed: number } {
    const p = w.player, f = forwardOf(p.yaw), l = leftOf(p.yaw), reach = 7 + Math.max(0, p.speed) * 0.75
    const rail = w.city.plan.rail.x
    let turn = 0, speed = Infinity, nearest = reach
    for (const o of w.traffic.cars) {
      const dx = o.x - p.x, dz = o.z - p.z, ahead = dx * f.x + dz * f.z, across = dx * l.x + dz * l.z, wide = o.spec.wide + 1.5
      if (ahead < -1 || ahead - o.spec.long > nearest || Math.abs(across) > wide) continue
      nearest = Math.max(1, ahead - o.spec.long)
      const side = Math.abs(across) < 0.3 ? -1 : -Math.sign(across)
      turn = side * (wide - Math.abs(across)) / Math.max(4, nearest) * 1.5
      const theirs = o.speed * Math.cos(wrap(o.yaw - p.yaw))
      if (nearest < 6) speed = Math.max(3.5, theirs + 3)
    }
    for (const t of w.active) {
      if (t.kind === 'baraat') { const b = baraatAt(t, w.time); if (dist(b, p) < BARAAT.long + 8) speed = Math.min(speed, 7) }
      if (t.kind === 'train' && Math.abs(p.x - rail) < 22 && Math.abs(p.x - rail) > 5 && Math.sign(rail - p.x) === Math.sign(f.x) && Math.abs(f.x) > 0.6) {
        const r = w.city.nearest(p).edge
        if (r.crossing && w.gate(w.city.nodes[r.a].z) !== 'up') speed = Math.min(speed, Math.max(0, (Math.abs(p.x - rail) - 8) * 1.2))
      }
    }
    return { turn, speed }
  }
}

/** Without the short steps on and off the street, which would only make it zigzag. */
const legs = (points: Vec[]) => points.filter((_, i) => i !== 0 && i !== points.length - 2)

function progress(a: Vec, b: Vec, p: Vec) {
  const dx = b.x - a.x, dz = b.z - a.z, l = dx * dx + dz * dz
  return l < 1e-6 ? 1 : ((p.x - a.x) * dx + (p.z - a.z) * dz) / l + 5 / Math.sqrt(l) * (l > 100 ? 1 : 0)
}
function onto(a: Vec, b: Vec, p: Vec): Vec {
  const dx = b.x - a.x, dz = b.z - a.z, l = dx * dx + dz * dz || 1, k = clamp(((p.x - a.x) * dx + (p.z - a.z) * dz) / l, 0, 1)
  return { x: a.x + dx * k, z: a.z + dz * k }
}
