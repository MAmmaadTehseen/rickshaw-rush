import type { City } from './city'
import { type Box, type Vec, approach, clamp, forwardOf, leftOf, wrap } from './math'

export interface Controls { gas: number; brake: number; /** -1 right to 1 left. */ steer: number; drift: boolean; boost: boolean; horn: boolean }
export const idle = (): Controls => ({ gas: 0, brake: 0, steer: 0, drift: false, boost: false, horn: false })

export const STEP = 1 / 60
/** Half the width of the rickshaw, and how far its two collision circles are from its middle. */
export const RADIUS = 0.78
export const REACH = 0.75

const TOP = 17
const TOP_BOOST = 25
const PULL = 12
const PULL_BOOST = 22
const STOP = 24
const REVERSE = 6
const WHEELBASE = 1.9
const STEER_SLOW = 0.62
const STEER_FAST = 0.13
/** Sine of the angle up to which a knock is a scrape: about 35 degrees. */
const SCRAPE = 0.57

/** The most the front wheel turns at a speed: a lot when slow, little when fast. */
export const steerLimit = (speed: number) => STEER_FAST + (STEER_SLOW - STEER_FAST) / (1 + (speed / 7.5) ** 2)
/** How far the wheel must turn to reach a point `turn` radians off the nose and `reach` metres away, -1 to 1. */
export const steerTowards = (turn: number, reach: number, speed: number) => clamp(Math.atan((2 * Math.sin(clamp(turn, -1.57, 1.57)) * WHEELBASE) / Math.max(1, reach)) / steerLimit(speed), -1, 1)

/** The ground the rickshaw is on this step. */
export interface Ground { /** 1 dry, less when wet. */ grip: number; /** Most speed there is room for: crowds part slowly. */ limit: number }

/**
 * The player's rickshaw: a small arcade model on flat ground.
 *
 * Three ideas are adapted from the author's own earlier driving code: steering that narrows with speed, a wheel that
 * straightens faster than it turns, and a slide that is started by hand and gives its grip back bit by bit.
 */
export class Rickshaw {
  vx = 0
  vz = 0
  /** Front wheel angle in radians, positive to the left. */
  steer = 0
  /** Forward speed, m/s. */
  speed = 0
  /** Sideways speed, m/s. */
  side = 0
  /** 1 sliding round a left-hand bend, -1 a right-hand one, 0 not sliding. */
  slide: 1 | -1 | 0 = 0
  slideTime = 0
  /** 0 to 1. */
  boost = 0.5
  boosting = false
  /** 0 to 1: tyre grip left; a slide takes it away. */
  hold = 1
  /** Hardest knock of this step, m/s into the thing that was hit. */
  impact = 0
  /** The part of that knock that was the rickshaw's own doing: what it drove into head-on, not what drove into it or what it only scraped along. */
  blame = 0
  private kick = 0

  constructor(public x: number, public z: number, public yaw: number) {}

  update(c: Controls, ground: Ground) {
    const dt = STEP, f = forwardOf(this.yaw), l = leftOf(this.yaw)
    this.impact = this.blame = 0
    let ahead = this.vx * f.x + this.vz * f.z, side = this.vx * l.x + this.vz * l.z
    const fast = Math.abs(ahead), steer = clamp(c.steer, -1, 1), gas = clamp(c.gas, 0, 1), brake = clamp(c.brake, 0, 1)

    this.boosting = c.boost && this.boost > 0.01 && ahead > 1
    if (this.boosting) this.boost = Math.max(0, this.boost - dt / 2.6)

    // Along the road.
    const top = (this.boosting || this.kick > 0 ? TOP_BOOST : TOP) * (ground.grip < 1 ? 0.95 : 1)
    this.kick = Math.max(0, this.kick - dt)
    const pull = this.boosting || this.kick > 0 ? PULL_BOOST : PULL, throttle = this.boosting ? 1 : gas
    if (throttle > 0 && ahead < top) ahead += (ahead < 0 ? STOP : pull * throttle * (1 - Math.max(0, ahead / top) ** 2)) * dt
    if (brake > 0) ahead = ahead > 0.4 ? Math.max(0, ahead - STOP * brake * dt) : Math.max(-REVERSE, ahead - 9 * brake * dt)
    if (ahead > top) ahead -= (ahead - top) * 1.6 * dt
    if (!throttle && !brake) ahead -= clamp(ahead, -1, 1) * 2.4 * dt
    if (ahead > ground.limit) ahead -= (ahead - ground.limit) * 5 * dt

    // The wheel: narrower with speed, quicker back to the middle than away from it.
    const max = steerLimit(fast)
    const want = steer * max, back = Math.sign(want) !== Math.sign(this.steer) || Math.abs(want) < Math.abs(this.steer)
    this.steer = approach(this.steer, want, max * dt * (back ? 14 : 7.5))

    // Sliding.
    if (c.drift && !this.slide && ahead > 7 && Math.abs(steer) > 0.25) { this.slide = steer > 0 ? 1 : -1; this.slideTime = 0 }
    if (this.slide) {
      this.slideTime += dt
      if (!c.drift || ahead < 4.5) {
        // A slide held for long enough is let out with a push.
        if (this.slideTime > 0.45 && ahead > 6) this.kick = Math.min(0.8, this.slideTime * 0.45)
        this.slide = 0
      } else this.boost = Math.min(1, this.boost + dt * 0.24 * (ground.grip < 1 ? 1.8 : 1))
    }
    this.hold = this.slide ? Math.max(0, this.hold - dt / 0.12) : Math.min(1, this.hold + dt / 0.35)
    const grip = (2.1 + 8.4 * this.hold) * (ground.grip < 1 ? 0.45 + 0.55 * ground.grip : 1)
    const lost = side * (1 - Math.exp(-grip * dt))
    side -= lost
    // Most of the speed that the tyres take from the side comes out at the front.
    ahead += Math.min(Math.abs(lost) * 0.55, 0.4) * (ahead > 0 ? 1 : 0)

    let turn = (ahead * Math.tan(this.steer)) / WHEELBASE
    if (this.slide) turn = this.slide * (1.15 + 1.15 * Math.max(0, steer * this.slide) - 0.75 * Math.max(0, -steer * this.slide)) * clamp(ahead / 9, 0.5, 1.15)
    this.vx = f.x * ahead + l.x * side; this.vz = f.z * ahead + l.z * side
    this.yaw = wrap(this.yaw + turn * dt)
    this.x += this.vx * dt; this.z += this.vz * dt
    this.speed = ahead; this.side = side
  }

  /** Pushes the rickshaw out of anything solid and takes away the speed that went into it. */
  collide(city: City, moving: readonly Box[]) {
    const f = forwardOf(this.yaw)
    for (const end of [REACH, -REACH]) {
      const p = { x: this.x + f.x * end, z: this.z + f.z * end }
      for (const s of city.near(p)) this.outOfBox(p, s, end)
      for (const s of moving) this.outOfBox(p, s, end)
      for (const t of city.treesNear(p)) this.outOfCircle(p, t, 0.35, end)
    }
    this.speed = this.vx * f.x + this.vz * f.z
  }

  /** A knock along n (a unit vector away from the thing hit), with the thing moving at speed `their` along n. */
  hit(nx: number, nz: number, depth: number, their: number, end: number, spring = 0.25) {
    this.x += nx * depth; this.z += nz * depth
    const into = this.vx * nx + this.vz * nz - their
    if (into >= 0) return
    this.impact = Math.max(this.impact, -into)
    const own = -(this.vx * nx + this.vz * nz), pace = Math.hypot(this.vx, this.vz) || 1
    if (own / pace > SCRAPE) this.blame = Math.max(this.blame, Math.min(-into, own))
    this.vx -= nx * into * (1 + spring); this.vz -= nz * into * (1 + spring)
    this.vx *= 0.985; this.vz *= 0.985
    // Scraping along something costs little: part of what went into it comes out along it.
    const tx = -nz, tz = nx, slip = this.vx * tx + this.vz * tz
    if (own / pace <= SCRAPE && Math.abs(slip) > 1) { const more = Math.min(own * 0.3, 2) * Math.sign(slip); this.vx += tx * more; this.vz += tz * more }
    // The nose turns along the wall instead of digging in.
    if (end > 0) {
      const l = leftOf(this.yaw), f = forwardOf(this.yaw), away = l.x * nx + l.z * nz, headOn = -(f.x * nx + f.z * nz)
      if (headOn > 0.1 && headOn < 0.94) this.yaw = wrap(this.yaw + Math.sign(away) * Math.min(0.13, -into * 0.024))
    }
  }

  private outOfBox(p: Vec, b: Box, end: number) {
    const qx = clamp(p.x, b.x0, b.x1), qz = clamp(p.z, b.z0, b.z1), dx = p.x - qx, dz = p.z - qz, d = Math.hypot(dx, dz)
    if (d >= RADIUS) return
    if (d > 1e-6) return this.shift(p, dx / d, dz / d, RADIUS - d, end)
    // The circle's middle is inside: leave by the nearest side.
    const out: [number, number, number][] = [[p.x - b.x0, -1, 0], [b.x1 - p.x, 1, 0], [p.z - b.z0, 0, -1], [b.z1 - p.z, 0, 1]]
    const [depth, nx, nz] = out.reduce((a, o) => (o[0] < a[0] ? o : a))
    this.shift(p, nx, nz, depth + RADIUS, end)
  }

  private outOfCircle(p: Vec, c: Vec, r: number, end: number) {
    const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz) || 1e-6
    if (d < RADIUS + r) this.shift(p, dx / d, dz / d, RADIUS + r - d, end)
  }

  private shift(p: Vec, nx: number, nz: number, depth: number, end: number) { this.hit(nx, nz, depth, 0, end); p.x += nx * depth; p.z += nz * depth }
}
