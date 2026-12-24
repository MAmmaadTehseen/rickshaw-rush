import * as THREE from 'three'
import type { City, Edge } from '../sim/city'
import { type Vec, clamp, wrap } from '../sim/math'
import { Rng } from '../sim/rng'
import { BARAAT, PITCH, type Trouble, baraatAt } from '../sim/troubles'
import type { World } from '../sim/world'
import { paint, paintMany, paintTinted } from './look'
import { Mesher } from './mesher'
import { groomModel, lampGeometry, personGeometry } from './models'

const CLOTHES = ['#f7f0e0', '#e8455a', '#2fa39a', '#f2b632', '#6b5bd0', '#3f78c9', '#f0803c', '#8fbf6a', '#d98fb4', '#9fb4c4', '#c9a27a']
const PARTY = ['#e8455a', '#f2b632', '#d94fa0', '#2fb39a', '#7b5bd8', '#ff8a3c', '#f7f0e0', '#3f9ad9']
const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), at = new THREE.Vector3(), size = new THREE.Vector3(), tint = new THREE.Color()

/** Many people in two draw calls. */
class Figures {
  private readonly parts: THREE.InstancedMesh[]
  private n = 0

  constructor(scene: THREE.Object3D, armsUp: boolean, private readonly room: number) {
    this.parts = personGeometry(armsUp).map((g, i) => { const o = new THREE.InstancedMesh(g, i ? paintMany : paintTinted, room); o.castShadow = true; o.frustumCulled = false; o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(o); return o })
    for (let i = 0; i < room; i++) this.parts[0].setColorAt(i, tint.set('#fff'))
  }
  begin() { this.n = 0 }
  add(x: number, y: number, z: number, yaw: number, tall: number, cloth: string) {
    if (this.n >= this.room) return
    m4.compose(at.set(x, y, z), q.setFromAxisAngle(up, yaw), size.set(tall, tall, tall))
    for (const p of this.parts) p.setMatrixAt(this.n, m4)
    this.parts[0].setColorAt(this.n++, tint.set(cloth))
  }
  end() { for (const p of this.parts) { p.count = this.n; p.instanceMatrix.needsUpdate = true }; if (this.parts[0].instanceColor) this.parts[0].instanceColor.needsUpdate = true }
}

interface Walker { edge: Edge; side: 1 | -1; s: number; dir: 1 | -1; pace: number; cloth: string; tall: number; away: number; phase: number }
interface Guest { along: number; across: number; cloth: string; dances: boolean; tall: number; phase: number; dx: number; dz: number }
interface Kid { x: number; z: number; home: Vec; cloth: string; phase: number }

/**
 * Everybody on foot. They are drawn only: nobody can be run over in this game, people see the rickshaw coming and
 * step out of its way.
 */
export class Crowd {
  private readonly calm: Figures
  private readonly merry: Figures
  private readonly walkers: Walker[] = []
  private readonly guests: Guest[] = []
  private readonly lamps: THREE.InstancedMesh
  private readonly groom = groomModel()
  private readonly stumps: THREE.Mesh
  private readonly bat: THREE.Mesh
  /** Chalk on the road, so that a game can be seen from the last corner. */
  private readonly chalk: THREE.Mesh
  private kids: Kid[] = []
  private game: Trouble | null = null
  private swing = 0

  constructor(private readonly scene: THREE.Object3D, private readonly city: City) {
    this.calm = new Figures(scene, false, 170); this.merry = new Figures(scene, true, 60)
    const rng = new Rng(`${city.seed} crowd`), roads = city.edges.filter((e) => e.kind === 'road' && !e.bridge && !e.crossing)
    for (let i = 0; i < 130; i++) { const edge = rng.pick(roads); this.walkers.push({ edge, side: rng.chance(0.5) ? 1 : -1, s: rng.range(8, edge.length - 8), dir: rng.chance(0.5) ? 1 : -1, pace: rng.range(0.8, 1.6), cloth: rng.pick(CLOTHES), tall: rng.range(0.9, 1.1), away: 0, phase: rng.range(0, 6) }) }
    for (let i = 0; i < 52; i++) {
      const band = i < 10, along = band ? BARAAT.long - 1 - Math.floor(i / 5) * 1.8 : rng.range(-BARAAT.long + 0.5, BARAAT.long - 5), across = band ? ((i % 5) - 2) * 1.9 : rng.range(-5.4, 5.4)
      if (!band && Math.abs(along) < 2.4 && Math.abs(across) < 1.5) continue
      this.guests.push({ along, across, cloth: band ? '#c2264e' : rng.pick(PARTY), dances: !band && along > 1 ? rng.chance(0.75) : !band && rng.chance(0.25), tall: rng.range(0.85, 1.1), phase: rng.range(0, 6), dx: 0, dz: 0 })
    }
    this.lamps = new THREE.InstancedMesh(lampGeometry(), paintMany, 12); this.lamps.frustumCulled = false
    const s = new Mesher(); for (const x of [-0.16, 0, 0.16]) s.block(x, 0.42, 0, 0.07, 0.84, 0.07, '#f2dfb0'); s.block(0, 0.05, 0, 0.6, 0.12, 0.3, '#b0623f'); this.stumps = new THREE.Mesh(s.build(), paint)
    const b = new Mesher(); b.block(0, 0.45, 0, 0.14, 0.7, 0.06, '#e4c08a'); b.block(0, 0.95, 0, 0.05, 0.35, 0.05, '#2b2b33'); this.bat = new THREE.Mesh(b.build(), paint)
    const c = new Mesher(), line = (x0: number, z0: number, x1: number, z1: number, colour: string, y: number) => c.quad([[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]], colour)
    line(-1.5, -PITCH - 1.4, 1.5, PITCH + 1.4, '#b98d5c', 0.055); for (const s of [-1, 1]) { line(-2, s * PITCH - s * 1.2 - 0.09, 2, s * PITCH - s * 1.2 + 0.09, '#fff6e0', 0.065); line(s * 5.6 - 0.12, -PITCH - 6, s * 5.6 + 0.12, PITCH + 12, '#c8f13a', 0.06) }
    this.chalk = new THREE.Mesh(c.build(), paint); this.chalk.receiveShadow = true
    scene.add(this.lamps, this.groom, this.stumps, this.bat, this.chalk)
  }

  reset() { this.game = null; this.kids = [] }
  /** The batter plays a stroke. */
  hit() { this.swing = 1 }

  update(w: World, x: number, z: number, dt: number, time: number) {
    this.calm.begin(); this.merry.begin()
    this.walk(w, x, z, dt, time)
    const wedding = w.active.find((t) => t.kind === 'baraat'), cricket = w.active.find((t) => t.kind === 'cricket')
    this.lamps.visible = this.groom.visible = !!wedding; this.stumps.visible = this.bat.visible = this.chalk.visible = !!cricket
    if (wedding?.kind === 'baraat') this.wedding(w, wedding, x, z, dt, time)
    if (cricket?.kind === 'cricket') this.cricket(w, cricket, x, z, dt, time)
    this.calm.end(); this.merry.end()
  }

  private walk(w: World, x: number, z: number, dt: number, time: number) {
    const wet = w.raining
    for (const p of this.walkers) {
      p.s += p.pace * p.dir * dt * (wet ? 1.6 : 1)
      if (p.s < 5 || p.s > p.edge.length - 5) p.dir = p.s < 5 ? 1 : -1
      const c = this.city.at(p.edge, p.s, p.side * 8.5), dx = c.x - x, dz = c.z - z
      if (Math.abs(dx) > 62 || Math.abs(dz) > 62) { p.away = 0; continue }
      // A step back towards the houses, or off the pavement if the rickshaw is between.
      const near = Math.hypot(dx, dz) < 4.2
      p.away += ((near ? 1 : 0) - p.away) * Math.min(1, dt * (near ? 14 : 3))
      const d = Math.hypot(dx, dz) || 1, off = p.away * 1.9, across = p.edge.axis === 'h' ? { x: (dx / d) * off, z: clamp((dz / d) * off, p.side > 0 ? -3 : -0.9, p.side > 0 ? 0.9 : 3) } : { x: clamp((dx / d) * off, p.side > 0 ? -3 : -0.9, p.side > 0 ? 0.9 : 3), z: (dz / d) * off }
      const yaw = p.edge.axis === 'h' ? (p.dir * Math.PI) / 2 : p.dir > 0 ? 0 : Math.PI
      ;(p.away > 0.5 ? this.merry : this.calm).add(c.x + across.x, Math.abs(Math.sin(time * 7 + p.phase)) * 0.06 + p.away * 0.35 * Math.abs(Math.sin(time * 9)), c.z + across.z, p.away > 0.3 ? Math.atan2(-dx, -dz) : yaw, p.tall, p.cloth)
    }
  }

  private wedding(w: World, t: Extract<Trouble, { kind: 'baraat' }>, x: number, z: number, dt: number, time: number) {
    const c = baraatAt(t, w.time), fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), beat = time * 7.4
    // It gathers at the start and is welcomed in at the end.
    const here = clamp(Math.min(w.time - t.at, t.until - w.time) / 1.5, 0, 1)
    const spot = (along: number, across: number) => ({ x: c.x + fx * along + fz * across, z: c.z + fz * along - fx * across })
    for (const g of this.guests) {
      const sway = g.dances ? Math.sin(beat * 0.5 + g.phase) * 0.7 : 0, p = spot(g.along, g.across + sway)
      const dx = p.x + g.dx - x, dz = p.z + g.dz - z, d = Math.hypot(dx, dz) || 1, push = d < 2.6 ? (2.6 - d) * 9 : 0
      g.dx += ((dx / d) * push - g.dx * 1.6) * dt; g.dz += ((dz / d) * push - g.dz * 1.6) * dt
      const hop = Math.abs(Math.sin(beat + g.phase * (g.dances ? 0 : 1))) * (g.dances ? 0.32 : 0.07)
      ;(g.dances ? this.merry : this.calm).add(p.x + g.dx, hop, p.z + g.dz, c.yaw + (g.dances ? Math.sin(beat * 0.25 + g.phase) * 1.6 : 0), g.tall * here, g.cloth)
    }
    const h = spot(0, 0); this.groom.position.set(h.x, Math.abs(Math.sin(beat * 0.5)) * 0.08, h.z); this.groom.rotation.y = c.yaw; this.groom.scale.setScalar(here || 0.01)
    for (let i = 0; i < 12; i++) { const p = spot(-BARAAT.long + 1.5 + Math.floor(i / 2) * 4.2, i % 2 ? 6 : -6); m4.compose(at.set(p.x, Math.sin(beat + i) * 0.05, p.z), q.identity(), size.setScalar(here || 0.01)); this.lamps.setMatrixAt(i, m4) }
    this.lamps.instanceMatrix.needsUpdate = true
  }

  private cricket(w: World, t: Extract<Trouble, { kind: 'cricket' }>, x: number, z: number, dt: number, time: number) {
    const m = w.pitch(t), along = (a: number, b: number): Vec => (m.axis === 'h' ? { x: m.x + a, z: m.z + b } : { x: m.x + b, z: m.z + a }), face = m.axis === 'h' ? Math.PI / 2 : 0
    if (this.game !== t) {
      this.game = t
      // Batter, keeper, bowler, and five in the field.
      this.kids = [[-PITCH + 1, 0.8], [-PITCH - 2.6, 0], [PITCH, 1], [2, -5.6], [7, 5.6], [15, -4.5], [19, 4], [-4, 6]].map(([a, b], i) => ({ ...along(a, b), home: along(a, b), cloth: i === 0 ? '#f7f0e0' : CLOTHES[(i * 3) % CLOTHES.length], phase: i }))
    }
    const b = w.ball, flying = !!b && w.time > b.at && w.time < b.lands + 1.8 && !b.done, there = b && flying ? w.ballAt(b) : null
    const chaser = there ? this.kids.slice(3).reduce((a, k) => (Math.hypot(k.x - there.x, k.z - there.z) < Math.hypot(a.x - there.x, a.z - there.z) ? k : a)) : null
    const here = clamp(Math.min(w.time - t.at, t.until - w.time) / 1, 0, 1)
    this.kids.forEach((k, i) => {
      const goal = k === chaser && b ? { x: b.x1, z: b.z1 } : k.home
      let gx = goal.x, gz = goal.z
      const dx = k.x - x, dz = k.z - z, d = Math.hypot(dx, dz) || 1, near = d < 5.5
      if (near) { // Off the road, whichever side is nearer.
        const side = m.axis === 'h' ? (k.z > z ? 1 : -1) : k.x > x ? 1 : -1
        if (m.axis === 'h') gz = z + side * 4.4; else gx = x + side * 4.4
      }
      const e = Math.hypot(gx - k.x, gz - k.z), step = Math.min(e, dt * (near ? 9 : k === chaser ? 6 : 2.8))
      if (e > 0.05) { k.x += ((gx - k.x) / e) * step; k.z += ((gz - k.z) / e) * step }
      const yaw = near ? Math.atan2(-dx, -dz) : e > 0.4 ? Math.atan2(gx - k.x, gz - k.z) : i === 0 ? face : wrap(face + Math.PI)
      ;(near || (k === chaser && flying) ? this.merry : this.calm).add(k.x, e > 0.4 ? Math.abs(Math.sin(time * 11 + k.phase)) * 0.16 : 0, k.z, yaw, 0.82 * here, k.cloth)
    })
    this.swing = Math.max(0, this.swing - dt * 2.6)
    const s = along(-PITCH, 0), kid = this.kids[0]
    this.chalk.position.set(m.x, 0, m.z); this.chalk.rotation.y = face
    this.stumps.position.set(s.x, 0, s.z); this.stumps.rotation.set(w.stumpsDown.has(t) ? -1.4 : 0, face, 0, 'YXZ')
    this.bat.position.set(kid.x, 0.55, kid.z); this.bat.rotation.set(-0.5 - Math.sin(this.swing * Math.PI) * 1.9, face, 0.5, 'YXZ')
  }

  get root() { return this.scene }
}
