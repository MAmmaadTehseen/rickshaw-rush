import * as THREE from 'three'
import { type City, ROAD_HALF } from '../sim/city'
import type { Vec } from '../sim/math'
import type { World } from '../sim/world'
import { paint, paintMany } from './look'
import { Mesher } from './mesher'

const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e3 = new THREE.Euler(), at = new THREE.Vector3(), size = new THREE.Vector3(), tint = new THREE.Color(), up = new THREE.Vector3(0, 1, 0)

/** Dust, sparks, petals and paper: small bits that fly and fall. */
export class Bits {
  private readonly mesh: THREE.InstancedMesh
  private readonly list = Array.from({ length: 420 }, () => ({ x: 0, y: -9, z: 0, vx: 0, vy: 0, vz: 0, life: 0, full: 1, size: 0, fall: 0, spin: 0 }))
  private next = 0

  constructor(scene: THREE.Object3D) {
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.3, 1), new THREE.MeshBasicMaterial(), this.list.length)
    this.mesh.frustumCulled = false; scene.add(this.mesh)
    for (let i = 0; i < this.list.length; i++) this.mesh.setColorAt(i, tint.set('#fff'))
  }
  throw(x: number, y: number, z: number, o: { count: number; colours: string[]; speed: number; rise: number; size: number; life: number; fall?: number; vx?: number; vz?: number }) {
    for (let i = 0; i < o.count; i++) {
      const p = this.list[this.next], a = Math.random() * 6.3, s = o.speed * (0.3 + Math.random() * 0.7)
      Object.assign(p, { x, y, z, vx: Math.cos(a) * s + (o.vx ?? 0), vz: Math.sin(a) * s + (o.vz ?? 0), vy: o.rise * (0.4 + Math.random() * 0.6), life: o.life * (0.6 + Math.random() * 0.4), full: o.life, size: o.size * (0.6 + Math.random() * 0.8), fall: o.fall ?? 9, spin: Math.random() * 9 })
      this.mesh.setColorAt(this.next, tint.set(o.colours[Math.floor(Math.random() * o.colours.length)])); this.next = (this.next + 1) % this.list.length
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true
  }
  update(dt: number) {
    this.list.forEach((p, i) => {
      if (p.life > 0) { p.life -= dt; p.vy -= p.fall * dt; p.x += p.vx * dt; p.y = Math.max(0.05, p.y + p.vy * dt); p.z += p.vz * dt; p.vx *= 1 - dt * 1.5; p.vz *= 1 - dt * 1.5 }
      const s = p.life > 0 ? p.size * Math.min(1, (p.life / p.full) * 2.5) : 0
      m4.compose(at.set(p.x, p.y, p.z), q.setFromEuler(e3.set(p.spin + p.life * 5, p.spin, p.life * 4)), size.setScalar(s)); this.mesh.setMatrixAt(i, m4)
    })
    this.mesh.instanceMatrix.needsUpdate = true
  }
}

/** Rubber left on the road by slides. */
export class Skids {
  private readonly mesh: THREE.InstancedMesh
  private n = 0
  constructor(scene: THREE.Object3D) {
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.16, 0.5).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#1c1820', transparent: true, opacity: 0.45, depthWrite: false }), 500)
    this.mesh.frustumCulled = false; this.mesh.count = 0; scene.add(this.mesh)
  }
  mark(x: number, z: number, yaw: number, go: number) {
    const c = Math.cos(yaw), s = Math.sin(yaw)
    for (const k of [-0.64, 0.64]) { m4.compose(at.set(x + c * k - s * 0.88, 0.075, z - s * k - c * 0.88), q.setFromAxisAngle(up, go), size.setScalar(1)); this.mesh.setMatrixAt(this.n % 500, m4); this.n++ }
    this.mesh.count = Math.min(500, this.n); this.mesh.instanceMatrix.needsUpdate = true
  }
  clear() { this.n = 0; this.mesh.count = 0 }
}

/** Rain that is always around the camera. */
export class Rain {
  private readonly lines: THREE.LineSegments<THREE.BufferGeometry, THREE.ShaderMaterial>
  constructor(scene: THREE.Object3D) {
    const n = 700, pos = new Float32Array(n * 6), tip = new Float32Array(n * 2)
    for (let i = 0; i < n; i++) { const x = Math.random() * 44, y = Math.random() * 24, z = Math.random() * 44; pos.set([x, y, z, x, y, z], i * 6); tip[i * 2 + 1] = 1 }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('tip', new THREE.BufferAttribute(tip, 1))
    this.lines = new THREE.LineSegments(g, new THREE.ShaderMaterial({
      uniforms: { t: { value: 0 }, eye: { value: new THREE.Vector3() }, a: { value: 0 } }, transparent: true, depthWrite: false,
      vertexShader: 'attribute float tip; uniform float t; uniform vec3 eye; void main(){ vec3 p = position; p.y -= t*30.0; p.x += t*3.0; p = mod(p - eye, vec3(44.0,24.0,44.0)) + eye - vec3(22.0,16.0,22.0); p.y += tip*0.9; p.x -= tip*0.09; gl_Position = projectionMatrix*viewMatrix*vec4(p,1.0); }',
      fragmentShader: 'uniform float a; void main(){ gl_FragColor = vec4(0.78,0.86,1.0,a); }',
    })); this.lines.frustumCulled = false; scene.add(this.lines)
  }
  update(amount: number, eye: THREE.Vector3, time: number) { const u = this.lines.material.uniforms; this.lines.visible = amount > 0.02; u.t.value = time; u.eye.value.copy(eye); u.a.value = amount * 0.5 }
}

/** A pillar of light with a ring on the ground and a tag, for shops and doors. */
class Beacon {
  readonly root = new THREE.Group()
  key = ''
  private readonly light: THREE.MeshBasicMaterial
  private readonly ground: THREE.MeshBasicMaterial
  private readonly pillar: THREE.Mesh
  private readonly ring: THREE.Mesh
  private readonly tag: THREE.Sprite
  private readonly canvas = document.createElement('canvas')
  private readonly picture: THREE.CanvasTexture

  constructor(scene: THREE.Object3D, fade: THREE.Texture) {
    this.light = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, alphaMap: fade, opacity: 0.5, fog: false }); this.ground = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: 0.95 })
    this.pillar = new THREE.Mesh(PILLAR, this.light); this.ring = new THREE.Mesh(RING, this.ground); this.ring.position.y = 0.09
    this.canvas.width = 256; this.canvas.height = 120; this.picture = new THREE.CanvasTexture(this.canvas); this.picture.colorSpace = THREE.SRGBColorSpace
    this.tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.picture, depthTest: false, transparent: true, fog: false })); this.tag.renderOrder = 5
    this.root.add(this.pillar, this.ring, this.tag); scene.add(this.root)
  }
  write(key: string, colour: string, line: string, small: string, drop: boolean) {
    if (key === this.key) return
    this.key = key; this.light.color.set(colour); this.ground.color.set(colour)
    const g = this.canvas.getContext('2d')!; g.clearRect(0, 0, 256, 120)
    g.fillStyle = drop ? colour : '#241a30'; g.beginPath(); g.roundRect(8, 6, 240, 92, 20); g.fill(); g.beginPath(); g.moveTo(112, 97); g.lineTo(144, 97); g.lineTo(128, 116); g.fill()
    g.lineWidth = 6; g.strokeStyle = drop ? '#241a30' : colour; g.beginPath(); g.roundRect(11, 9, 234, 86, 18); g.stroke()
    g.textAlign = 'center'; g.fillStyle = drop ? '#241a30' : colour; g.font = '800 46px "Baloo Bhaijaan 2", sans-serif'; g.fillText(line, 128, 53)
    let px = 26; do g.font = `700 ${px}px "Baloo Bhaijaan 2", sans-serif`; while (g.measureText(small).width > 216 && --px > 14)
    g.fillStyle = drop ? '#241a30' : '#fff0cf'; g.fillText(small, 128, 82); this.picture.needsUpdate = true
  }
  place(p: Vec, camera: THREE.Camera, time: number, strong: boolean) {
    this.root.visible = true; this.root.position.set(p.x, 0, p.z)
    const d = Math.hypot(camera.position.x - p.x, camera.position.z - p.z), k = Math.max(3.4, d * 0.1)
    // Far offers are on the map; their tags would only crowd the top of the picture.
    this.tag.visible = strong || d < 105
    this.tag.scale.set(k, k * 0.47, 1); this.tag.position.set(0, 5 + k * 0.2 + Math.sin(time * 3) * 0.15, 0)
    if (strong && this.tag.visible) this.keepIn(camera)
    this.pillar.scale.set(1, strong ? 1.5 : 0.8, 1); this.light.opacity = (strong ? 0.62 : 0.36) * THREE.MathUtils.clamp((d - 14) / 22, 0.12, 1)
    const s = 1 + Math.sin(time * 5) * 0.04; this.ring.scale.set(s, 1, s)
  }
  /** The tag of the goal stays below the top edge of the picture. */
  private keepIn(camera: THREE.Camera) {
    at.copy(this.tag.position).add(this.root.position).project(camera)
    if (at.z > 1 || Math.abs(at.x) > 1 || at.y < 0.74 || at.y > 1.4) return
    at.y = 0.74; this.tag.position.copy(at.unproject(camera).sub(this.root.position))
  }
  hide() { this.root.visible = false }
}
const PILLAR = new THREE.CylinderGeometry(5.6, 5.6, 9, 28, 1, true).translate(0, 4.5, 0)
const RING = new THREE.RingGeometry(5.3, 6, 44).rotateX(-Math.PI / 2)

export interface Mark { key: string; at: Vec; colour: string; line: string; small: string; drop: boolean; strong: boolean }

export class Beacons {
  private readonly pool: Beacon[] = []
  private readonly fade: THREE.Texture
  constructor(private readonly scene: THREE.Object3D) {
    const c = document.createElement('canvas'); c.width = 4; c.height = 64; const g = c.getContext('2d')!, f = g.createLinearGradient(0, 0, 0, 64); f.addColorStop(0, '#000'); f.addColorStop(1, '#fff'); g.fillStyle = f; g.fillRect(0, 0, 4, 64); this.fade = new THREE.CanvasTexture(c)
  }
  show(marks: Mark[], camera: THREE.Camera, time: number) {
    // A beacon keeps its mark for as long as it can, so that its tag is not painted again every frame.
    const free: Beacon[] = [], waiting = new Map(marks.map((m) => [m.key, m]))
    for (const b of this.pool) { const m = waiting.get(b.key); if (m) { b.place(m.at, camera, time, m.strong); waiting.delete(b.key) } else free.push(b) }
    for (const m of waiting.values()) { let b = free.pop(); if (!b) { b = new Beacon(this.scene, this.fade); this.pool.push(b) } b.write(m.key, m.colour, m.line, m.small, m.drop); b.place(m.at, camera, time, m.strong) }
    for (const b of free) b.hide()
  }
}

/** Arrows painted on the road, leading to where the player is going. */
export class Trail {
  private readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  constructor(scene: THREE.Object3D) {
    const s = new THREE.Shape(); s.moveTo(0, 0.9); s.lineTo(1.1, -0.1); s.lineTo(1.1, -0.8); s.lineTo(0, 0.2); s.lineTo(-1.1, -0.8); s.lineTo(-1.1, -0.1); s.closePath()
    this.mesh = new THREE.InstancedMesh(new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2).rotateY(Math.PI), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.85, depthWrite: false }), 40); this.mesh.frustumCulled = false; scene.add(this.mesh)
  }
  show(points: Vec[], colour: string, time: number) {
    this.mesh.material.color.set(colour)
    let n = 0, next = 7 + ((time * 5) % 4.5), gone = 0
    for (let i = 1; i < points.length && n < 40; i++) {
      const a = points[i - 1], b = points[i], d = Math.hypot(b.x - a.x, b.z - a.z), yaw = Math.atan2(b.x - a.x, b.z - a.z)
      while (next < gone + d && n < 40) { const k = (next - gone) / d; m4.compose(at.set(a.x + (b.x - a.x) * k, 0.1, a.z + (b.z - a.z) * k), q.setFromAxisAngle(up, yaw), size.setScalar(Math.min(1, (40 - n) / 8))); this.mesh.setMatrixAt(n++, m4); next += 4.5 }
      gone += d
    }
    this.mesh.count = n; this.mesh.instanceMatrix.needsUpdate = true
  }
}

const GREEN = '#36e08a', RED = '#ff4438', AMBER = '#ffb62e', OFF = '#2a2a34'

/** Traffic lights and level crossing gates. Each approach also has its colour painted across the lane, to be read from above. */
export class Signals {
  private readonly ways: { node: number; axis: 'h' | 'v' }[] = []
  private readonly bars: THREE.InstancedMesh
  private readonly heads: THREE.InstancedMesh
  private readonly arms: THREE.InstancedMesh
  private readonly bells: THREE.InstancedMesh

  constructor(scene: THREE.Object3D, private readonly city: City) {
    const spots: { bar: Vec; axis: 'h' | 'v'; head: Vec }[] = [], posts = new Mesher()
    for (const n of city.nodes) if (n.lights) for (const id of n.edges) {
      const e = city.edges[id]; if (e.kind !== 'road') continue
      // Coming in along this street, in the lane on the left.
      const s = e.a === n.id ? 1 : -1, d = n.r + 2.4
      spots.push(e.axis === 'h' ? { axis: 'h', bar: { x: n.x + s * d, z: n.z + s * 3.6 }, head: { x: n.x + s * 8, z: n.z + s * 8.1 } } : { axis: 'v', bar: { x: n.x - s * 3.6, z: n.z + s * d }, head: { x: n.x - s * 8.1, z: n.z + s * 8 } })
      this.ways.push({ node: n.id, axis: e.axis }); const p = spots[spots.length - 1].head; posts.tube(p.x, 0, p.z, 0.09, 0.09, 3.6, 5, '#4a4850')
    }
    scene.add(new THREE.Mesh(posts.build(), paint))
    this.bars = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.04, 1), new THREE.MeshBasicMaterial(), spots.length); this.heads = new THREE.InstancedMesh(new THREE.BoxGeometry(0.65, 0.9, 0.65), new THREE.MeshBasicMaterial(), spots.length)
    spots.forEach((p, i) => {
      this.bars.setMatrixAt(i, m4.compose(at.set(p.bar.x, 0.07, p.bar.z), q.identity(), p.axis === 'h' ? size.set(0.5, 1, 6.2) : size.set(6.2, 1, 0.5))); this.bars.setColorAt(i, tint.set(RED))
      this.heads.setMatrixAt(i, m4.compose(at.set(p.head.x, 3.7, p.head.z), q.identity(), size.setScalar(1))); this.heads.setColorAt(i, tint.set(RED))
    })
    const arm = new Mesher(); for (let i = 0; i < 7; i++) arm.block(0, 0, 0.5 + i, 0.16, 0.2, 1, i % 2 ? '#fff0cf' : '#d8433f', i % 2 ? 0 : 2)
    this.arms = new THREE.InstancedMesh(arm.build(), paintMany, city.plan.rail.rows.length * 4); this.bells = new THREE.InstancedMesh(new THREE.BoxGeometry(0.4, 0.4, 0.4), new THREE.MeshBasicMaterial(), city.plan.rail.rows.length * 4)
    for (const o of [this.bars, this.heads, this.arms, this.bells]) { o.frustumCulled = false; scene.add(o) }
    for (let i = 0; i < this.bells.count; i++) this.bells.setColorAt(i, tint.set(OFF))
  }

  update(w: World, time: number) {
    this.ways.forEach((s, i) => {
      const n = this.city.nodes[s.node], g = w.light(n), colour = w.dark(n) ? OFF : g === s.axis ? GREEN : g === null ? AMBER : RED
      this.bars.setColorAt(i, tint.set(colour)); this.heads.setColorAt(i, tint)
    })
    let i = 0
    const { rail, zs } = this.city.plan
    for (const r of rail.rows) {
      const g = w.gate(zs[r]), tilt = g === 'shut' ? 0 : g === 'bells' ? -0.5 : -1.35, flash = g !== 'up' && Math.sin(time * 14) > 0
      for (const x of [rail.x0 - 0.4, rail.x1 + 0.4]) for (const s of [-1, 1]) {
        this.arms.setMatrixAt(i, m4.compose(at.set(x, 1.05, zs[r] + s * (ROAD_HALF + 0.2)), q.setFromEuler(e3.set(tilt, s > 0 ? Math.PI : 0, 0, 'YXZ')), size.setScalar(1)))
        this.bells.setMatrixAt(i, m4.compose(at.set(x, 2.6, zs[r] + s * (ROAD_HALF + 0.5)), q.identity(), size.setScalar(1))); this.bells.setColorAt(i, tint.set((s > 0) === flash && g !== 'up' ? RED : OFF)); i++
      }
    }
    for (const o of [this.bars, this.heads, this.bells]) o.instanceColor!.needsUpdate = true
    this.arms.instanceMatrix.needsUpdate = true
  }
}
