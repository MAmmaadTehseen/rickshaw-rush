import { type City, type Edge, LANE_OFFSET, type Node, ROAD_HALF } from './city'
import { type Goal, Jobs, type Offer, type Parcel } from './jobs'
import { type Box, type Vec, box, clamp, dist, forwardOf, leftOf } from './math'
import { type Route, type Toll, findRoute } from './nav'
import { type Controls, REACH, RADIUS, Rickshaw, STEP } from './rickshaw'
import { Rng } from './rng'
import { type Car, type Rules, Traffic, greenAt } from './traffic'
import { BARAAT, EXPRESS, PITCH, type Trouble, baraatAt, gateAt, inBaraat, isOn, planTroubles, trainBox } from './troubles'
import { TUNING as T } from './tuning'

export type Bonus = 'dark' | 'rain' | 'stack' | 'slide'
/** Things that happened in a step, for whoever draws, sounds or counts them. */
export type GameEvent =
  | { type: 'pickup'; parcel: Parcel }
  | { type: 'full' }
  | { type: 'deliver'; parcel: Parcel; pay: number; chain: number; bonuses: Bonus[]; x: number; z: number }
  /** The chain will not hold for much longer. */
  | { type: 'chainLow'; chain: number }
  | { type: 'chainLost'; chain: number }
  | { type: 'crash'; power: number; car: boolean; /** What it took off the fares on board, 0 to 1. */ lost: number; x: number; z: number }
  /** A knock that costs nothing. */
  | { type: 'bump'; power: number; x: number; z: number }
  | { type: 'nearMiss'; pay: number; x: number; z: number }
  | { type: 'green'; streak: number }
  | { type: 'hit'; /** The ball leaves the bat. */ ball: Ball }
  | { type: 'catch'; pay: number; /** Catches until the side is all out. */ left: number; x: number; z: number }
  | { type: 'field'; pay: number; x: number; z: number }
  | { type: 'stumps'; x: number; z: number }
  | { type: 'dance'; pay: number }
  | { type: 'trouble'; trouble: Trouble; on: boolean }
  /** The last ten seconds, one by one. */
  | { type: 'second'; left: number }
  | { type: 'overtime' }
  | { type: 'end' }

export interface Ball { at: number; lands: number; x0: number; z0: number; x1: number; z1: number; done: boolean }
type Cricket = Extract<Trouble, { kind: 'cricket' }>
type Baraat = Extract<Trouble, { kind: 'baraat' }>

export interface Stats { deliveries: number; bestChain: number; nearMisses: number; catches: number; dances: number; greens: number; crashes: number; troublePay: number; metres: number; bestDrop: number; /** Most parcels on board at once. */ mostLoad: number; chainsLost: number }

/** One run through the city. The same seed and the same controls always give the same run. */
export class World {
  time = 0
  phase: 'run' | 'overtime' | 'over' = 'run'
  score = 0
  /** What deliveries are multiplied by. */
  chain = 1
  /** 0 to 1: how long the chain will still hold. */
  meter = 0
  readonly load: Parcel[] = []
  readonly player: Rickshaw
  readonly traffic: Traffic
  readonly jobs: Jobs
  readonly troubles: Trouble[]
  readonly stats: Stats = { deliveries: 0, bestChain: 1, nearMisses: 0, catches: 0, dances: 0, greens: 0, crashes: 0, troublePay: 0, metres: 0, bestDrop: 0, mostLoad: 0, chainsLost: 0 }
  /** What happened in the last step. */
  events: GameEvent[] = []
  ball: Ball | null = null
  /** The stumps of a cricket game are down, by trouble. */
  readonly stumpsDown = new Set<Trouble>()
  /** 0 to 1: how far the player has joined a dance. */
  dancing = 0
  readonly danced = new Set<Trouble>()
  private readonly rng: Rng
  private readonly rules: Rules
  private readonly on = new Set<Trouble>()
  private atNode = -1
  private greens = 0
  private sliding = 0
  private fullSaid = 0
  private lowSaid = false
  private crashed = 0
  private bumped = 0
  /** Seconds until the next ball, and wickets taken in this game. */
  private wait = 0
  private outs = 0

  constructor(readonly city: City, readonly seed: string) {
    const root = new Rng(seed)
    this.rng = root.fork('cricket')
    this.troubles = planTroubles(city, root.fork('troubles'), T.runLength)
    // Start a little before a shop that has something to carry.
    const start = root.fork('start'), at = start.pick(city.places.filter((p) => !p.station && this.runUp(p.edge, p.s) !== 0))
    const e = city.edges[at.edge], dir = this.runUp(at.edge, at.s) as 1 | -1
    const from = city.at(e, at.s - dir * 34, (e.axis === 'h' ? -LANE_OFFSET : LANE_OFFSET) * dir)
    this.player = new Rickshaw(from.x, from.z, e.axis === 'h' ? (dir * Math.PI) / 2 : dir > 0 ? 0 : Math.PI)
    this.jobs = new Jobs(city, root.fork('jobs')); this.jobs.first(at.id)
    this.traffic = new Traffic(city, root.fork('traffic'), T.cars, this.player)
    this.rules = {
      time: 0,
      green: (n) => (this.dark(n) ? null : greenAt(n, this.time)),
      dark: (n) => this.dark(n),
      shut: (edge) => this.shutByCrowd(edge),
      crowd: (p, yaw) => this.crowdAhead(p, yaw),
      gatesDown: (z) => this.gate(z) !== 'up',
    }
  }

  get left() { return Math.max(0, T.runLength - this.time) }
  get overtimeLeft() { return this.phase === 'overtime' ? Math.max(0, T.runLength + T.overtime - this.time) : 0 }
  get active(): Trouble[] { return [...this.on] }
  get raining() { return this.is('rain') }

  /** Is the electricity off here? */
  dark(p: Vec) { const s = this.city.sectorOf(p.x, p.z); return this.active.some((t) => t.kind === 'powercut' && t.sector === s) }
  light(n: Node) { return this.rules.green(n) }
  gate(z: number): 'up' | 'bells' | 'shut' {
    for (const t of this.on) if (t.kind === 'train') return gateAt(this.city, t, this.time, z)
    return 'up'
  }

  /** Where a goal is now. The wedding walks. */
  goal(g: Goal): Vec {
    if (g !== 'wedding') return this.city.places[g]
    const b = this.troubles.find((t): t is Baraat => t.kind === 'baraat' && this.time > t.at - 1)
    return b ? baraatAt(b, this.time) : this.player
  }

  /** What would be paid for this parcel here and now. */
  payFor(p: Offer & { care?: number }, stacked = this.load.length): { pay: number; bonuses: Bonus[] } {
    const bonuses: Bonus[] = []
    let pay = p.fare * (0.5 + 0.5 * (p.care ?? 1))
    if (p.to !== 'wedding' && this.dark(this.goal(p.to))) { pay *= T.pay.dark; bonuses.push('dark') }
    if (this.raining) { pay *= T.pay.rain; bonuses.push('rain') }
    if (stacked > 1) { pay *= 1 + T.pay.stack * (stacked - 1); bonuses.push('stack') }
    return { pay, bonuses }
  }

  /** What the price tags say: the money for bringing this one home now, chain and all. An offer counts as one more on board. */
  worth(p: Offer & { care?: number }) { return this.payFor(p, this.load.length + (this.load.some((q) => q.id === p.id) ? 0 : 1)).pay * this.chain }

  /** Streets to stay out of cost more; a rickshaw may still use them. */
  readonly toll: Toll = (e) => (this.game(e) ? 0.8 : this.shutByCrowd(e) ? 2.6 : e.crossing && this.gate(this.city.nodes[e.a].z) !== 'up' ? 3 : e.kind === 'lane' ? 1.08 : 1)
  routeTo(g: Goal): Route { return findRoute(this.city, this.player, this.goal(g), this.toll, Math.abs(this.player.speed) > 3 ? this.player.yaw : undefined) }

  step(c: Controls) {
    this.events = []
    if (this.phase === 'over') return
    this.time += STEP; this.rules.time = this.time
    this.clock()
    this.troublesStep()
    if (c.horn) this.traffic.horn(this.player.x, this.player.z, this.player.yaw)
    this.traffic.step(this.rules, this.player)
    this.move(c)
    if (this.phase === 'run') this.jobs.step(STEP, this.time, this.player, this.load)
    this.shops()
    this.chainStep()
    this.junctions()
    if (this.phase === 'overtime' && (!this.load.length || this.overtimeLeft <= 0)) this.end()
  }

  private emit(e: GameEvent) { this.events.push(e) }
  private is(kind: Trouble['kind']) { for (const t of this.on) if (t.kind === kind) return true; return false }
  private earn(points: number) { const p = Math.round(points); this.score += p; return p }
  private hold(by: number) { if (this.chain > 1) this.meter = Math.min(1, this.meter + by) }

  private clock() {
    const left = Math.ceil(T.runLength - this.time)
    if (left > 0 && left <= 10 && left !== Math.ceil(T.runLength - this.time + STEP)) this.emit({ type: 'second', left })
    if (this.phase !== 'run' || this.time < T.runLength) return
    this.jobs.offers.length = 0
    if (!this.load.length) return this.end()
    this.phase = 'overtime'; this.emit({ type: 'overtime' })
  }
  private end() { this.phase = 'over'; this.emit({ type: 'end' }) }

  private troublesStep() {
    for (const t of this.troubles) {
      const now = isOn(t, this.time), was = this.on.has(t)
      if (now && !was) { this.on.add(t); this.emit({ type: 'trouble', trouble: t, on: true }); this.begin(t) }
      if (!now && was) { this.on.delete(t); this.emit({ type: 'trouble', trouble: t, on: false }); if (t.kind === 'train') this.expressIn() }
    }
    for (const t of this.on) { if (t.kind === 'cricket') this.cricket(t); if (t.kind === 'baraat') this.dance(t) }
    if (!this.is('cricket')) { this.ball = null; this.outs = 0; this.wait = 1.5 }
    if (!this.is('baraat')) this.dancing = 0
  }

  /** Every trouble brings work with it. */
  private begin(t: Trouble) {
    const p = this.player, places = this.city.places, free = places.filter((q) => !this.jobs.offers.some((o) => o.from === q.id))
    if (t.kind === 'powercut') {
      const near = free.filter((q) => q.sector !== t.sector).sort((a, b) => dist(a, p) - dist(b, p))
      for (const q of near.slice(1, 3)) this.jobs.add('candles', q.id, (d) => d > 60, { sector: t.sector, good: 'candles and batteries', until: t.until - 6 })
    }
    if (t.kind === 'cricket') {
      const to = places.find((q) => q.edge === t.edge)
      if (to) for (const q of free.filter((q) => q.edge !== t.edge && dist(q, to) > 50).sort((a, b) => dist(a, p) + dist(a, to) - dist(b, p) - dist(b, to)).slice(0, 2)) this.jobs.add('drinks', q.id, () => true, { to: to.id, good: 'cold drinks for the players', until: t.until - 10 })
    }
    if (t.kind === 'baraat') {
      const w = baraatAt(t, t.at), near = free.filter((q) => dist(q, w) > 55).sort((a, b) => dist(a, p) + dist(a, w) - dist(b, p) - dist(b, w))
      if (near.length) this.jobs.add('wedding', near[0].id, () => true, { good: 'garlands for the groom', until: t.until - 8 })
    }
  }
  private expressIn() {
    if (this.phase !== 'run') return
    const s = this.city.places.find((p) => p.station)!
    for (let i = this.jobs.offers.length - 1; i >= 0; i--) if (this.jobs.offers[i].from === s.id) this.jobs.offers.splice(i, 1)
    for (let i = 0; i < 2; i++) this.jobs.add('express', s.id, (d) => d > 90 && d < 240, { good: 'express parcel', until: this.time + EXPRESS })
  }

  /** Is there a game of cricket in this street? No cars, and a ball to catch: worth a small detour. */
  private game(e: Edge) { for (const t of this.on) if (t.kind === 'cricket' && t.edge === e.id) return true; return false }
  private shutByCrowd(e: Edge) {
    for (const t of this.on) {
      if (t.kind === 'cricket' && t.edge === e.id) return true
      if (t.kind === 'baraat' && t.edges.includes(e.id)) {
        const c = baraatAt(t, this.time), a = this.city.nodes[e.a], s = t.axis === 'h' ? c.x - a.x : c.z - a.z
        if (s > -BARAAT.long && s < e.length + BARAAT.long) return true
      }
    }
    return false
  }

  private crowdAhead(p: Vec, yaw: number) {
    for (const t of this.on) if (t.kind === 'baraat') {
      const c = baraatAt(t, this.time), f = forwardOf(yaw), l = leftOf(yaw), dx = c.x - p.x, dz = c.z - p.z, ahead = dx * f.x + dz * f.z, across = Math.abs(dx * l.x + dz * l.z)
      const along = Math.abs(t.axis === 'h' ? f.x : f.z) > 0.7, long = along ? BARAAT.long : BARAAT.wide, wide = along ? BARAAT.wide : BARAAT.long
      if (across < wide + 1 && ahead > 0 && ahead - long < 22) return Math.max(0, ahead - long - 2)
    }
    return Infinity
  }

  private move(c: Controls) {
    const p = this.player, solids: Box[] = [], { rail, zs } = this.city.plan
    let limit = Infinity
    for (const t of this.on) {
      // Guests make way, but only for somebody who is gentle about it.
      if (t.kind === 'baraat' && inBaraat(t, this.time, p)) limit = Math.min(limit, 3.2)
      if (t.kind === 'train') {
        solids.push(trainBox(this.city, t, this.time))
        // Nobody is ever locked in on the rails.
        if (p.x < rail.x0 - 0.5 || p.x > rail.x1 + 0.5) for (const r of rail.rows) if (gateAt(this.city, t, this.time, zs[r]) === 'shut') solids.push(box(rail.x0 - 0.2, zs[r] - ROAD_HALF, rail.x1 + 0.2, zs[r] + ROAD_HALF))
      }
    }
    const x = p.x, z = p.z
    p.update(c, { grip: this.raining ? T.wetGrip : 1, limit })
    p.collide(this.city, solids)
    this.sliding = p.slide ? 0.5 : Math.max(0, this.sliding - STEP)
    this.stats.metres += Math.hypot(p.x - x, p.z - z)
    let car = false
    for (const o of this.traffic.cars) if (Math.abs(o.x - p.x) < 7 && Math.abs(o.z - p.z) < 7 && this.meet(o)) car = true
    this.crashed = Math.max(0, this.crashed - STEP)
    this.bumped = Math.max(0, this.bumped - STEP)
    if (p.blame > T.crash.from && this.crashed === 0) {
      this.crashed = T.crash.rest; this.bumped = 0.4; this.stats.crashes++
      let lost = 0
      for (const q of this.load) { const care = Math.max(0, q.care - (p.blame - T.crash.from + 1) * T.crash.care); lost = Math.max(lost, (q.care - care) / 2); q.care = care }
      this.meter = Math.max(0, this.meter - T.crash.meter)
      this.emit({ type: 'crash', power: p.blame, car, lost, x: p.x, z: p.z })
    } else if (p.impact > 3 && this.bumped === 0) { this.bumped = 0.4; this.emit({ type: 'bump', power: p.impact, x: p.x, z: p.z }) }
  }

  /** The player and another vehicle: a knock, or a near miss. */
  private meet(o: Car) {
    const p = this.player, f = forwardOf(p.yaw), of = forwardOf(o.yaw), ol = leftOf(o.yaw)
    let gap = Infinity, touched = false
    for (const end of [REACH, -REACH]) {
      const dx = p.x + f.x * end - o.x, dz = p.z + f.z * end - o.z, u = dx * of.x + dz * of.z, v = dx * ol.x + dz * ol.z
      const qu = clamp(u, -o.spec.long, o.spec.long), qv = clamp(v, -o.spec.wide, o.spec.wide)
      let nu = u - qu, nv = v - qv, d = Math.hypot(nu, nv)
      const inside = d < 1e-6
      if (inside) { nu = 0; nv = v >= 0 ? 1 : -1; d = 1 } else { nu /= d; nv /= d }
      const depth = inside ? RADIUS + o.spec.wide - Math.abs(v) : RADIUS - d
      gap = Math.min(gap, -depth)
      if (depth <= 0) continue
      touched = true
      const nx = of.x * nu + ol.x * nv, nz = of.z * nu + ol.z * nv, their = (of.x * o.speed + o.ovx) * nx + (of.z * o.speed + o.ovz) * nz
      const into = Math.max(0, their - (p.vx * nx + p.vz * nz)), light = o.kind === 'bus' ? 0.25 : o.kind === 'bike' || o.kind === 'cart' ? 0.9 : 0.6
      p.hit(nx, nz, depth * 0.7, their, end, 0.35)
      o.ovx -= nx * (into * light + 0.6); o.ovz -= nz * (into * light + 0.6); o.speed *= 0.9
    }
    if (touched) { o.close = false; o.rest = 2 }
    else if (gap < T.nearMiss.gap && o.rest === 0 && Math.hypot(p.vx - of.x * o.speed, p.vz - of.z * o.speed) > T.nearMiss.speed) o.close = true
    else if (o.close && gap > T.nearMiss.gap + 0.8) {
      o.close = false; o.rest = 2.5; this.stats.nearMisses++
      p.boost = Math.min(1, p.boost + T.nearMiss.boost); this.hold(T.nearMiss.meter)
      this.emit({ type: 'nearMiss', pay: this.earn(T.nearMiss.pay * this.chain), x: p.x, z: p.z })
    }
    return touched
  }

  private shops() {
    const p = this.player
    this.fullSaid = Math.max(0, this.fullSaid - STEP)
    for (const q of [...this.load]) {
      if (q.to === 'wedding') { const b = this.troubles.find((t): t is Baraat => t.kind === 'baraat')!; if (!inBaraat(b, this.time, p, 3)) continue }
      else if (dist(p, this.goal(q.to)) > T.ring) continue
      const { pay, bonuses } = this.payFor(q)
      let full = pay
      if (this.sliding > 0) { full += T.pay.slide; bonuses.push('slide') }
      const chain = this.chain, paid = this.earn(full * chain)
      this.load.splice(this.load.indexOf(q), 1)
      this.stats.deliveries++; this.stats.bestDrop = Math.max(this.stats.bestDrop, paid)
      if (q.kind !== 'plain' || bonuses.includes('dark') || bonuses.includes('rain')) this.stats.troublePay += paid
      this.chain = Math.min(T.chain.most, chain + 1); this.meter = 1; this.stats.bestChain = Math.max(this.stats.bestChain, this.chain)
      p.boost = Math.min(1, p.boost + 0.12)
      this.crashed = Math.max(this.crashed, T.crash.grace)
      this.emit({ type: 'deliver', parcel: q, pay: paid, chain, bonuses, x: p.x, z: p.z })
    }
    if (this.phase !== 'run') return
    for (const o of [...this.jobs.offers]) {
      if (dist(p, this.city.places[o.from]) > T.ring) continue
      if (this.load.length >= T.room) { if (this.fullSaid === 0) this.emit({ type: 'full' }); this.fullSaid = 3; continue }
      const parcel = this.jobs.take(o)
      this.load.push(parcel); this.stats.mostLoad = Math.max(this.stats.mostLoad, this.load.length); this.hold(T.chain.pickup); this.crashed = Math.max(this.crashed, T.crash.grace); this.emit({ type: 'pickup', parcel })
    }
  }

  private chainStep() {
    if (this.chain === 1) { this.meter = 0; return }
    this.meter -= STEP / (T.chain.seconds - T.chain.quicker * (this.chain - 1))
    if (this.meter < 0.25 && !this.lowSaid && this.meter > 0) { this.lowSaid = true; this.emit({ type: 'chainLow', chain: this.chain }) }
    if (this.meter > 0.35) this.lowSaid = false
    if (this.meter > 0) return
    this.stats.chainsLost++; this.chain = 1 + Math.floor((this.chain - 1) / 2); this.meter = this.chain > 1 ? 0.6 : 0
    this.emit({ type: 'chainLost', chain: this.chain })
  }

  /** Crossing on green fills the boost; doing it again and again fills it more. */
  private junctions() {
    const p = this.player
    if (this.atNode >= 0) { if (dist(p, this.city.nodes[this.atNode]) > 11) this.atNode = -1; return }
    const n = this.city.nodes.find((q) => q.lights && Math.abs(q.x - p.x) < 6 && Math.abs(q.z - p.z) < 6)
    if (!n) return
    this.atNode = n.id
    if (this.dark(n)) return
    if (greenAt(n, this.time) !== (Math.abs(p.vx) > Math.abs(p.vz) ? 'h' : 'v')) { this.greens = 0; return }
    this.greens++; this.stats.greens++
    p.boost = Math.min(1, p.boost + Math.min(0.2, 0.07 + this.greens * 0.03)); this.emit({ type: 'green', streak: this.greens })
  }

  /** The pitch: its middle, and the way the batter hits. */
  pitch(t: Cricket) { const e = this.city.edges[t.edge], m = this.city.at(e, e.length / 2); return { ...m, axis: e.axis } }

  private cricket(t: Cricket) {
    const p = this.player, m = this.pitch(t), along = (a: number, b: number): Vec => (m.axis === 'h' ? { x: m.x + a, z: m.z + b } : { x: m.x + b, z: m.z + a })
    if (!this.stumpsDown.has(t) && dist(p, along(-PITCH, 0)) < 1.3) { this.stumpsDown.add(t); this.meter = Math.max(0, this.meter - 0.2); this.emit({ type: 'stumps', x: p.x, z: p.z }) }
    const b = this.ball
    if (!b || this.time > b.lands + 1.9 || (b.done && this.time > b.lands + 0.6)) return this.bowl(t, along)
    if (b.done || this.time < b.lands - 0.35 || this.time > b.lands + 1.8 || dist(p, this.ballAt(b)) > T.catch.reach) return
    // In the air it is a catch; off the ground it is only fielding.
    const clean = this.time < b.lands + 0.2
    b.done = true; p.boost = Math.min(1, p.boost + (clean ? 0.35 : 0.1))
    if (!clean) return this.emit({ type: 'field', pay: this.earn(T.catch.field * this.chain), x: p.x, z: p.z })
    this.stats.catches++; this.outs++; this.hold(T.catch.meter)
    this.emit({ type: 'catch', pay: this.earn(T.catch.pay * this.chain), left: T.catch.wickets - this.outs, x: p.x, z: p.z })
    // All out: the street is free again.
    if (this.outs >= T.catch.wickets) t.until = Math.min(t.until, this.time + 1)
  }

  /** The next stroke. The batter waits for somebody to come along, and hits to where they can just reach it. */
  private bowl(t: Cricket, along: (a: number, b: number) => Vec) {
    const p = this.player, m = this.pitch(t), h = m.axis === 'h', a = h ? p.x - m.x : p.z - m.z, across = h ? p.z - m.z : p.x - m.x, pace = h ? p.vx : p.vz
    const half = this.city.edges[t.edge].length / 2, here = Math.abs(across) < 9 && Math.abs(a) < half + 12 && (Math.abs(a) < half - 8 || a * pace < 0)
    this.wait = Math.max(0, this.wait - STEP)
    if (this.wait > 0 || t.until - this.time < T.catch.flight + 1 || !here) return
    const far = clamp(a + (Math.abs(pace) < 6 ? 6 * Math.sign(pace || -a || 1) : pace) * T.catch.flight, -half + 9, half - 9), aside = this.rng.range(3, 4.6) * (this.rng.chance(0.5) ? 1 : -1)
    const to = along(far, Math.abs(across + aside) < 6 ? across + aside : clamp(across - aside, -6, 6)), from = along(-PITCH + 1, 0)
    this.ball = { at: this.time, lands: this.time + T.catch.flight, x0: from.x, z0: from.z, x1: to.x, z1: to.z, done: false }; this.wait = 0.9
    this.emit({ type: 'hit', ball: this.ball })
  }
  /** The ball on the ground plan; it rolls on a little after it lands. */
  ballAt(b: Ball): Vec {
    const k = clamp((this.time - b.at) / (b.lands - b.at), 0, 1.35)
    const roll = k > 1 ? 1 + (k - 1) * 0.5 : k
    return { x: b.x0 + (b.x1 - b.x0) * roll, z: b.z0 + (b.z1 - b.z0) * roll }
  }

  private dance(t: Baraat) {
    const p = this.player, near = inBaraat(t, this.time, p, 3.5) && Math.abs(p.speed) < 4
    this.dancing = this.danced.has(t) ? 0 : clamp(this.dancing + (near ? STEP / T.dance.seconds : -STEP), 0, 1)
    if (this.dancing < 1) return
    this.danced.add(t); this.dancing = 0; this.stats.dances++
    p.boost = 1; if (this.chain > 1) this.meter = 1
    this.emit({ type: 'dance', pay: this.earn(T.dance.pay * this.chain) })
  }

  /** Is there room to start 34 metres before this point, on the shop's side? 0 if there is none. */
  private runUp(edge: number, s: number): 1 | -1 | 0 { const e = this.city.edges[edge]; return s > 46 ? 1 : e.length - s > 46 ? -1 : 0 }
}
