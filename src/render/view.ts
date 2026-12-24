import * as THREE from 'three'
import type { City } from '../sim/city'
import { type Pose, type Vec, clamp, lerp, wrap } from '../sim/math'
import { CARS, type CarKind } from '../sim/traffic'
import { TRAIN, trainNose } from '../sim/troubles'
import { TUNING } from '../sim/tuning'
import type { GameEvent, World } from '../sim/world'
import { Chase } from './camera'
import { drawCity } from './cityMesh'
import { Crowd } from './crowd'
import { Beacons, Bits, type Mark, Rain, Signals, Skids, Trail } from './effects'
import { Sky, light, paint, paintMany, paintTinted } from './look'
import { RickshawModel, carGeometry, trainModel } from './models'

const CAR_COLOURS = ['#e9e4d8', '#c9423f', '#3d6fae', '#e0a02f', '#4d8f78', '#7a7f8c', '#b7643f', '#8b5aa0', '#2f3a4c', '#d98fa8']
const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), at = new THREE.Vector3(), size = new THREE.Vector3(1, 1, 1), tint = new THREE.Color()

export interface Scenery { marks: Mark[]; trail: Vec[]; trailColour: string; load: string[]; ghost: Pose | null; /** 0 to 1 through the day. */ hour: number; orbit: number }

/** Draws a World. It reads the simulation and never changes it. */
export class View {
  readonly camera = new THREE.PerspectiveCamera(52, 1, 1, 420)
  readonly chase: Chase
  readonly renderer: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly sky: Sky
  /** Everything that belongs to one city and goes when another one comes. */
  private town = new THREE.Group()
  private wheel: THREE.Object3D | null = null
  private city!: City
  private readonly me = new RickshawModel()
  private readonly ghost: THREE.Mesh
  private readonly fleets = new Map<CarKind, THREE.InstancedMesh>()
  private readonly train = trainModel(TRAIN.length)
  private crowd!: Crowd
  private readonly bits: Bits
  private readonly skids: Skids
  private readonly rain: Rain
  private readonly beacons: Beacons
  private readonly trail: Trail
  private signals!: Signals
  private pools!: THREE.InstancedMesh
  private readonly ball: THREE.Mesh
  private readonly landing: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>
  private readonly was = { x: 0, z: 0, yaw: 0, cars: new Float32Array(TUNING.cars * 3) }
  private readonly power = [1, 1, 1, 1, 1, 1]
  private wet = 0
  private time = 0
  private skidAt = 0
  /** Frame times, for the quality to follow. */
  private slow = 0
  /** Seconds of frames in time. */
  private good = 0
  private raises = 0
  private readonly best = Math.min(devicePixelRatio || 1, 1.5)
  private ratio = this.best
  /** The quality may be held, for measuring. */
  adapt = true

  constructor(canvas: HTMLCanvasElement, city: City) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFShadowMap
    const s = this.scene; this.sky = new Sky(s); this.chase = new Chase(this.camera, city)
    s.add(this.me.root, this.train)
    for (const kind of Object.keys(CARS) as CarKind[]) { const o = new THREE.InstancedMesh(carGeometry(kind), paintTinted, TUNING.cars); o.castShadow = true; o.frustumCulled = false; o.setColorAt(0, tint.set('#fff')); this.fleets.set(kind, o); s.add(o) }
    this.ghost = new THREE.Mesh(carGeometry('rickshaw'), new THREE.MeshBasicMaterial({ color: '#8fe8ff', transparent: true, opacity: 0.34, depthWrite: false })); s.add(this.ghost)
    this.bits = new Bits(s); this.skids = new Skids(s); this.rain = new Rain(s); this.beacons = new Beacons(s); this.trail = new Trail(s)
    this.ball = new THREE.Mesh(new THREE.IcosahedronGeometry(0.28, 1), new THREE.MeshBasicMaterial({ color: '#d8ff3a' })); this.landing = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#d8ff3a', transparent: true, depthWrite: false })); s.add(this.ball, this.landing)
    this.load(city); this.resize()
  }

  /** Takes the old city down and builds another one. */
  load(city: City) {
    if (this.city === city) return
    this.scene.remove(this.town)
    this.town.traverse((o) => { if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) { o.geometry.dispose(); const m = o.material as THREE.MeshBasicMaterial; if (![paint, paintMany, paintTinted].includes(m as never)) { m.map?.dispose(); m.dispose() } } if (o instanceof THREE.InstancedMesh) o.dispose() })
    this.city = this.chase.city = city; this.town = new THREE.Group()
    const drawn = drawCity(city), { xs, canal, day } = city.plan
    this.town.add(drawn.group); this.wheel = drawn.wheel; if (drawn.wheel) this.town.add(drawn.wheel)
    this.crowd = new Crowd(this.town, city); this.signals = new Signals(this.town, city); this.pools = this.drawPools(drawn.poles); this.town.add(this.pools)
    light.uParts.value.set(xs[2], xs[4], (canal.z0 + canal.z1) / 2); this.sky.day = day
    this.scene.add(this.town)
  }

  /** Soft circles of lamplight on the ground. */
  private drawPools(poles: Vec[]) {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!, f = g.createRadialGradient(32, 32, 0, 32, 32, 32); f.addColorStop(0, '#fff'); f.addColorStop(0.45, '#777'); f.addColorStop(1, '#000'); g.fillStyle = f; g.fillRect(0, 0, 64, 64)
    const o = new THREE.InstancedMesh(new THREE.PlaneGeometry(13, 13).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false }), poles.length)
    poles.forEach((p, i) => { o.setMatrixAt(i, m4.makeTranslation(p.x, 0.12, p.z)); o.setColorAt(i, tint.set('#000')) }); o.frustumCulled = false; o.userData.at = poles
    return o
  }

  resize() {
    const w = innerWidth, h = innerHeight
    this.renderer.setPixelRatio(this.ratio); this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix()
  }

  /** A new run begins. */
  reset(w: World) { this.load(w.city); this.skids.clear(); this.crowd.reset(); this.chase.cut(); this.power.fill(1); this.wet = 0; this.remember(w) }

  /** Keeps where things are before a step, to draw smoothly between two steps. */
  remember(w: World) {
    const p = w.player, m = this.was; m.x = p.x; m.z = p.z; m.yaw = p.yaw
    w.traffic.cars.forEach((c, i) => { m.cars[i * 3] = c.x; m.cars[i * 3 + 1] = c.z; m.cars[i * 3 + 2] = c.yaw })
  }

  /** What happened in a step. */
  react(e: GameEvent) {
    const b = this.bits
    if (e.type === 'deliver') { b.throw(e.x, 1.5, e.z, { count: 34, colours: ['#f6a21b', '#e23a5f', '#12908a', '#fff0cf', '#7b5bd8'], speed: 6, rise: 9, size: 0.26, life: 1.3 }); }
    if (e.type === 'crash') { b.throw(e.x, 0.8, e.z, { count: 16, colours: ['#ffd257', '#fff0cf', '#8a8078'], speed: 7, rise: 5, size: 0.2, life: 0.6 }); this.chase.bump(e.power * 0.05) }
    if (e.type === 'bump') b.throw(e.x, 0.6, e.z, { count: 4, colours: ['#ffd257', '#fff0cf'], speed: 5, rise: 3, size: 0.12, life: 0.4 })
    if (e.type === 'catch') b.throw(e.x, 1.6, e.z, { count: 26, colours: ['#d8ff3a', '#ffffff'], speed: 5, rise: 8, size: 0.2, life: 1 })
    if (e.type === 'nearMiss') b.throw(e.x, 1, e.z, { count: 5, colours: ['#ffffff', '#ffe9a0'], speed: 4, rise: 3, size: 0.12, life: 0.4 })
    if (e.type === 'hit') this.crowd.hit()
    if (e.type === 'field') b.throw(e.x, 1, e.z, { count: 8, colours: ['#d8ff3a'], speed: 4, rise: 5, size: 0.16, life: 0.6 })
    if (e.type === 'stumps') b.throw(e.x, 0.5, e.z, { count: 9, colours: ['#f2dfb0'], speed: 5, rise: 6, size: 0.3, life: 0.9 })
  }

  frame(w: World, alpha: number, dt: number, o: Scenery) {
    this.time += dt
    const p = w.player, t = this.time, x = lerp(this.was.x, p.x, alpha), z = lerp(this.was.z, p.z, alpha), yaw = this.was.yaw + wrap(p.yaw - this.was.yaw) * alpha
    this.electricity(w, dt)
    this.wet += ((w.raining ? 1 : 0) - this.wet) * Math.min(1, dt * 1.2)
    this.sky.set(o.hour, this.wet); this.sky.follow(x + Math.sin(yaw) * 14, z + Math.cos(yaw) * 14)
    light.uHead.value.set(x + Math.sin(yaw) * 1.1, z + Math.cos(yaw) * 1.1, Math.sin(yaw), Math.cos(yaw)); light.uTime.value = t

    this.me.root.position.set(x, 0.05, z); this.me.root.rotation.y = yaw; this.me.update(p, o.load, dt, t)
    this.ghost.visible = !!o.ghost; if (o.ghost) { this.ghost.position.set(o.ghost.x, 0.06, o.ghost.z); this.ghost.rotation.y = o.ghost.yaw }
    this.cars(w, alpha); this.express(w); this.cricketBall(w)
    this.crowd.update(w, x, z, dt, t); this.signals.update(w, t)
    if (this.wheel) this.wheel.rotation.x = t * 0.22
    this.trails(w, x, z, yaw, dt)
    this.chase.update(p, x, z, yaw, dt, o.orbit)
    this.beacons.show(o.marks, this.camera, t); this.trail.show(o.trail, o.trailColour, t)
    this.rain.update(this.wet, this.camera.position, t); this.bits.update(dt)
    this.renderer.render(this.scene, this.camera)
    if (this.adapt) this.keepUp(dt)
  }

  /** The power fails with a stutter and comes back at once. */
  private electricity(w: World, dt: number) {
    let changed = false
    for (let i = 0; i < 6; i++) {
      const cut = w.active.find((t) => t.kind === 'powercut' && t.sector === i), since = cut ? w.time - cut.at : 0
      const want = cut ? (since < 0.7 && Math.sin(since * 40) > 0 ? 0.8 : 0) : 1, now = this.power[i] + (want - this.power[i]) * Math.min(1, dt * 18)
      if (Math.abs(now - this.power[i]) > 0.002) { this.power[i] = now; changed = true }
    }
    light.uPower.value = this.power
    const night = light.uNight.value
    if (!changed && Math.abs(night - (this.pools.userData.night ?? -1)) < 0.01) return
    this.pools.userData.night = night
    ;(this.pools.userData.at as Vec[]).forEach((p, i) => { const on = this.power[this.city.sectorOf(p.x, p.z)]; this.pools.setColorAt(i, tint.setRGB(1, 0.66, 0.32).multiplyScalar(0.5 * on * night)) }); this.pools.instanceColor!.needsUpdate = true
  }

  private cars(w: World, alpha: number) {
    const count = new Map<CarKind, number>(), m = this.was.cars
    w.traffic.cars.forEach((c, i) => {
      const o = this.fleets.get(c.kind)!, n = count.get(c.kind) ?? 0, yaw = m[i * 3 + 2] + wrap(c.yaw - m[i * 3 + 2]) * alpha
      o.setMatrixAt(n, m4.compose(at.set(lerp(m[i * 3], c.x, alpha), 0.05, lerp(m[i * 3 + 1], c.z, alpha)), q.setFromAxisAngle(up, yaw), size)); o.setColorAt(n, tint.set(CAR_COLOURS[Math.floor(c.tone * CAR_COLOURS.length)])); count.set(c.kind, n + 1)
    })
    for (const [k, o] of this.fleets) { o.count = count.get(k) ?? 0; o.instanceMatrix.needsUpdate = true; if (o.instanceColor) o.instanceColor.needsUpdate = true }
  }

  private express(w: World) {
    const t = w.active.find((a) => a.kind === 'train'); this.train.visible = !!t
    if (t?.kind === 'train') { this.train.position.set(this.city.plan.rail.x, 0.15, trainNose(this.city, t, w.time)); this.train.rotation.y = t.dir > 0 ? 0 : Math.PI }
  }

  private cricketBall(w: World) {
    const b = w.ball, on = !!b && !b.done && w.time > b.at && w.time < b.lands + 1.9; this.ball.visible = this.landing.visible = on
    if (!b || !on) return
    const p = w.ballAt(b), k = (w.time - b.at) / (b.lands - b.at), high = k < 1 ? 4 * k * (1 - k) * 9 + 0.9 * (1 - k) : Math.abs(Math.sin((k - 1) * 9)) * 1.1 * Math.max(0, 1.6 - k)
    this.ball.position.set(p.x, 0.35 + high, p.z); const r = k < 1 ? 2.4 + (1 - k) * 4.5 : 2.4
    this.landing.position.set(k < 1 ? b.x1 : p.x, 0.13, k < 1 ? b.z1 : p.z); this.landing.scale.set(r, 1, r); this.landing.material.opacity = clamp(k * 2, 0.3, 1)
  }

  private trails(w: World, x: number, z: number, yaw: number, dt: number) {
    const p = w.player, sliding = Math.abs(p.side) > 2.2 || p.slide !== 0
    this.skidAt -= dt
    if (this.skidAt > 0) return
    this.skidAt = 0.024
    const bx = x - Math.sin(yaw) * 1, bz = z - Math.cos(yaw) * 1
    if (sliding && Math.abs(p.speed) > 5) { if (this.wet < 0.5) this.skids.mark(x, z, yaw, Math.atan2(p.vx, p.vz)); this.bits.throw(bx, 0.2, bz, { count: 1, colours: this.wet > 0.5 ? ['#cfe4f4'] : ['#d8c3a0', '#c4ab88'], speed: 1.5, rise: 2, size: 0.42, life: 0.5, fall: 2 }) }
    if (this.wet > 0.5 && p.speed > 8) this.bits.throw(bx, 0.1, bz, { count: 1, colours: ['#cfe4f4', '#e9f4ff'], speed: 2.4, rise: 3, size: 0.16, life: 0.35 })
    if (p.boosting) this.bits.throw(bx, 0.5, bz, { count: 1, colours: ['#ffb02e', '#ff6a3c', '#fff0cf'], speed: 1, rise: 1, size: 0.24, life: 0.35, fall: 0 })
    const b = w.active.find((t) => t.kind === 'baraat')
    if (b?.kind === 'baraat' && Math.random() < 0.6) { const c = w.goal('wedding'); if (Math.hypot(c.x - x, c.z - z) < 60) this.bits.throw(c.x + (Math.random() - 0.5) * 16, 3.6, c.z + (Math.random() - 0.5) * 16, { count: 1, colours: ['#e23a5f', '#f6a21b', '#ff8fb0'], speed: 1, rise: 1.5, size: 0.2, life: 2, fall: 1.6 }) }
  }

  /** Gives up sharpness, and then shadows, before it gives up smoothness. Takes them back when there is time to spare again, but not for ever: that would flicker. */
  private keepUp(dt: number) {
    if (dt > 0.2) return
    const late = dt > 0.0205
    this.slow = clamp(this.slow + (late ? 1 : -0.35), 0, 90); this.good = late ? Math.max(0, this.good - 0.5) : this.good + dt
    if (this.slow >= 90) {
      this.slow = this.good = 0
      if (this.ratio > 0.75) this.sharpness(Math.max(0.7, this.ratio - 0.2)); else if (this.renderer.shadowMap.enabled) this.shadows(false)
    } else if (this.good > 10 && this.raises < 6 && (this.ratio < this.best || !this.renderer.shadowMap.enabled)) {
      this.good = 0; this.raises++
      if (!this.renderer.shadowMap.enabled) this.shadows(true); else this.sharpness(Math.min(this.best, this.ratio + 0.2))
    }
  }
  private sharpness(ratio: number) { this.ratio = ratio; this.resize() }
  private shadows(on: boolean) { this.renderer.shadowMap.enabled = on; for (const m of [paint, paintMany, paintTinted]) m.needsUpdate = true }

  /** Where a point of the city is on the screen, in pixels. */
  project(x: number, y: number, z: number) { at.set(x, y, z).project(this.camera); return { x: (at.x * 0.5 + 0.5) * innerWidth, y: (-at.y * 0.5 + 0.5) * innerHeight, seen: at.z < 1 } }
}
