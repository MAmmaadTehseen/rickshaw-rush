import * as THREE from 'three'
import type { CarKind } from '../sim/traffic'
import { paint } from './look'
import { Mesher } from './mesher'

/** All vehicles face +z and stand on y = 0. White parts take the colour of the instance. */
export function carGeometry(kind: CarKind): THREE.BufferGeometry {
  const m = new Mesher(), W = '#ffffff', glass = '#2d3644', dark = '#22222a', lamp = '#fff2c8', tail = '#ff3b30'
  const lamps = (x: number, y: number, front: number, back: number, w = 0.3) => { for (const s of [-1, 1]) { m.block(s * x, y, front, w, 0.2, 0.08, lamp, 2); m.block(s * x, y, back, w, 0.18, 0.08, tail, 2) } }
  const wheels = (x: number, r: number, zs: number[]) => { for (const z of zs) for (const s of [-1, 1]) m.wheel(s * x, r, z, r, 0.2) }
  if (kind === 'car') {
    m.box(-0.85, 0.32, -1.95, 0.85, 0.92, 1.95, W); m.box(-0.74, 0.92, -1.35, 0.74, 1.5, 0.75, glass, { top: W })
    m.box(-0.78, 1.45, -1.2, 0.78, 1.54, 0.55, W); m.box(-0.86, 0.3, 1.85, 0.86, 0.5, 2.03, dark); m.box(-0.86, 0.3, -2.03, 0.86, 0.5, -1.85, dark); lamps(0.6, 0.72, 1.97, -1.97); wheels(0.8, 0.33, [1.2, -1.25])
  } else if (kind === 'van') {
    m.box(-0.95, 0.4, -2.3, 0.95, 1.2, 2.3, W); m.box(-0.92, 1.2, -2.25, 0.92, 1.75, 1.95, glass); m.box(-0.95, 1.75, -2.3, 0.95, 1.98, 2, W, { top: '#e8e2d2' })
    for (let i = 0; i < 4; i++) m.block(0, 2.2, -1.7 + i * 1, 1.5, 0.45, 0.8, ['#b0623f', '#3f7d73', '#d9a036', '#6b5bd0'][i]); lamps(0.7, 0.8, 2.32, -2.32); wheels(0.88, 0.36, [1.5, -1.5])
  } else if (kind === 'bus') {
    m.box(-1.2, 0.45, -3.9, 1.2, 1.35, 3.9, W); m.box(-1.17, 1.35, -3.85, 1.17, 2.15, 3.85, glass); m.box(-1.2, 2.15, -3.9, 1.2, 2.55, 3.9, W, { top: '#d9d2c0' })
    for (let i = 0; i < 9; i++) for (const s of [-1, 1]) m.block(s * 1.21, 0.95, -3.4 + i * 0.85, 0.03, 0.4, 0.4, ['#f2b632', '#1f8a80', '#d8433f'][i % 3])
    for (let i = 0; i < 6; i++) m.block((i % 2 ? 0.45 : -0.45), 2.8, -3 + i * 1.05, 0.8, 0.5, 0.8, ['#7d5a3e', '#3f78c9', '#e8455a'][i % 3]); lamps(0.9, 0.8, 3.93, -3.93, 0.4); wheels(1.1, 0.46, [2.5, -2.4])
  } else if (kind === 'rickshaw') {
    trike(m, W, '#23303a')
  } else if (kind === 'bike') {
    m.wheel(0, 0.32, 0.68, 0.32, 0.1); m.wheel(0, 0.32, -0.66, 0.32, 0.12); m.block(0, 0.62, 0, 0.24, 0.3, 1, W); m.block(0, 0.82, -0.3, 0.3, 0.12, 0.75, dark); m.block(0, 1.02, 0.55, 0.62, 0.06, 0.06, dark)
    m.block(0, 0.8, 0.78, 0.2, 0.2, 0.1, lamp, 2); m.block(0, 0.7, -0.78, 0.2, 0.1, 0.06, tail, 2)
    m.tube(0, 0.85, -0.2, 0.3, 0.2, 0.68, 6, '#e8e2d2'); m.ball(0, 1.72, -0.12, 0.19, '#3a3f58'); m.block(0, 0.7, 0.05, 0.6, 0.18, 0.5, '#50586a')
  } else {
    // A donkey cart with hay.
    m.box(-0.75, 0.6, -1.7, 0.75, 0.78, 0.2, '#9a6a3f'); m.ball(0, 1.05, -0.8, 0.85, '#d9b45a', 0.6); m.ball(0.1, 1.35, -1.1, 0.5, '#e4c46e', 0.6); wheels(0.8, 0.42, [-0.8])
    m.box(-0.22, 0.62, 0.55, 0.22, 1.12, 1.45, '#9a9089'); m.box(-0.13, 1, 1.4, 0.13, 1.5, 1.72, '#9a9089'); m.box(-0.1, 1.2, 1.65, 0.1, 1.42, 1.95, '#d9cfc4'); for (const s of [-1, 1]) { m.block(s * 0.09, 1.62, 1.45, 0.06, 0.3, 0.08, '#857b74'); for (const z of [0.65, 1.35]) m.block(s * 0.15, 0.32, z, 0.1, 0.64, 0.1, '#857b74'); m.block(s * 0.4, 0.7, 0.5, 0.06, 0.06, 1.5, '#7d5a3e') }
    m.tube(0, 0.78, -0.05, 0.3, 0.2, 0.7, 6, W); m.ball(0, 1.66, -0.05, 0.19, '#8a5a3c')
  }
  return m.build()
}

function trike(m: Mesher, body: string, hood: string) {
  m.box(-0.68, 0.34, -1.25, 0.68, 0.95, 0.35, body); m.quad([[-0.5, 0.34, 1.05], [0.5, 0.34, 1.05], [0.5, 1.12, 0.95], [-0.5, 1.12, 0.95]], body); m.box(-0.5, 0.34, 0.3, 0.5, 0.55, 1.05, body)
  m.quad([[0.5, 0.34, 1.05], [0.68, 0.34, 0.3], [0.68, 0.95, 0.3], [0.5, 1.12, 0.95]], body); m.quad([[-0.68, 0.34, 0.3], [-0.5, 0.34, 1.05], [-0.5, 1.12, 0.95], [-0.68, 0.95, 0.3]], body)
  m.quad([[-0.5, 1.12, 0.95], [0.5, 1.12, 0.95], [0.5, 1.72, 0.7], [-0.5, 1.72, 0.7]], '#8fb8c4'); m.box(-0.7, 0.95, -1.27, 0.7, 1.72, -0.75, hood); m.box(-0.72, 1.7, -1.3, 0.72, 1.84, 0.75, hood)
  for (const s of [-1, 1]) { m.block(s * 0.63, 1.34, 0.6, 0.07, 0.8, 0.07, hood); m.block(s * 0.63, 1.34, -0.2, 0.05, 0.8, 0.05, hood); m.wheel(s * 0.6, 0.27, -0.8, 0.27, 0.15); m.block(s * 0.5, 0.6, -1.28, 0.2, 0.14, 0.04, '#ff3b30', 2) }
  m.wheel(0, 0.27, 0.95, 0.27, 0.13); m.block(0, 0.85, 1.05, 0.26, 0.2, 0.12, '#fff2c8', 2)
}

const COLOURS = { teal: '#12908a', saffron: '#f6a21b', rose: '#e23a5f', cream: '#fff0cf', night: '#24304f' }

/** The player's rickshaw, in parts that move. */
export class RickshawModel {
  readonly root = new THREE.Group()
  /** Leans and bounces on its springs. */
  readonly body = new THREE.Group()
  private readonly fork = new THREE.Group()
  private readonly parcels: THREE.Mesh[] = []
  private readonly flame: THREE.Mesh
  private roll = 0
  private pitch = 0
  private bounce = 0

  constructor() {
    const mesh = (m: Mesher) => { const o = new THREE.Mesh(m.build(), paint); o.castShadow = true; return o }
    const m = new Mesher(), c = COLOURS
    // Tub, nose and cabin.
    m.box(-0.74, 0.36, -1.35, 0.74, 1.02, 0.35, c.teal)
    m.box(-0.76, 0.52, -1.37, 0.76, 0.6, 0.37, c.saffron); m.box(-0.76, 0.98, -1.37, 0.76, 1.06, 0.37, c.cream)
    m.quad([[-0.5, 0.36, 1.12], [0.5, 0.36, 1.12], [0.5, 1.15, 1], [-0.5, 1.15, 1]], c.teal); m.box(-0.5, 0.36, 0.3, 0.5, 0.5, 1.1, c.night)
    m.quad([[0.5, 0.36, 1.12], [0.74, 0.36, 0.3], [0.74, 1.02, 0.3], [0.5, 1.15, 1]], c.teal); m.quad([[-0.74, 0.36, 0.3], [-0.5, 0.36, 1.12], [-0.5, 1.15, 1], [-0.74, 1.02, 0.3]], c.teal)
    m.quad([[-0.5, 1.15, 1.01], [0.5, 1.15, 1.01], [0.52, 1.8, 0.72], [-0.52, 1.8, 0.72]], '#a9d6de', 0.15)
    // Painted flowers on the flanks and the back: petals of plain colour.
    const flower = (x: number, y: number, z: number, nx: number, nz: number, r: number, petal: string, heart: string) => {
      for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2, u = Math.cos(a) * r, v = Math.sin(a) * r; m.block(x + (nz ? u : nx * 0.012), y + v, z + (nx ? u : nz * 0.012), nz ? r * 0.8 : 0.03, r * 0.8, nx ? r * 0.8 : 0.03, petal) }
      m.block(x + nx * 0.02, y, z + nz * 0.02, nz ? r : 0.04, r, nx ? r : 0.04, heart)
    }
    for (const s of [-1, 1]) { flower(s * 0.745, 0.79, -0.95, s, 0, 0.11, c.rose, c.cream); flower(s * 0.745, 0.79, -0.5, s, 0, 0.11, c.saffron, c.rose); flower(s * 0.745, 0.79, -0.05, s, 0, 0.11, c.rose, c.cream) }
    for (const x of [-0.45, 0, 0.45]) flower(x, 0.8, -1.36, 0, -1, 0.11, x ? c.saffron : c.rose, c.cream)
    // Hood: a dark cover with coloured ribs and a fringe.
    m.box(-0.76, 1.06, -1.38, 0.76, 1.86, -0.8, c.night); m.box(-0.6, 1.25, -1.4, 0.6, 1.7, -1.37, '#8fb8c4')
    m.box(-0.8, 1.84, -1.42, 0.8, 1.98, 0.85, c.saffron, { top: c.saffron })
    for (const z of [-1.1, -0.55, 0, 0.55]) m.box(-0.82, 1.83, z - 0.07, 0.82, 2.01, z + 0.07, c.rose)
    for (let i = 0; i < 9; i++) { const z = -1.3 + i * 0.26; for (const s of [-1, 1]) m.block(s * 0.8, 1.78, z, 0.05, 0.14, 0.12, i % 2 ? c.cream : c.rose) }
    for (let i = 0; i < 7; i++) m.block(-0.6 + i * 0.2, 1.8, -1.44, 0.12, 0.14, 0.05, i % 2 ? c.cream : c.rose)
    for (const s of [-1, 1]) { m.block(s * 0.68, 1.45, 0.72, 0.07, 0.85, 0.07, c.cream); m.block(s * 0.68, 1.45, -0.25, 0.05, 0.85, 0.05, c.cream); m.block(s * 0.55, 0.62, -1.38, 0.2, 0.16, 0.05, '#ff3b30', 2); m.block(s * 0.86, 1.25, 0.95, 0.2, 0.18, 0.05, '#c9d3d8') }
    // Parcel rack.
    for (const s of [-1, 1]) m.block(s * 0.6, 2.1, -0.3, 0.05, 0.08, 2, '#3a3a44'); for (const z of [-1.2, -0.3, 0.6]) m.block(0, 2.1, z, 1.25, 0.05, 0.05, '#3a3a44')
    // The driver, seen through the open sides and the windscreen.
    m.tube(0, 0.85, 0.1, 0.32, 0.22, 0.6, 7, '#f7f0e0'); m.ball(0, 1.58, 0.14, 0.17, '#9a6544'); m.ball(0, 1.68, 0.1, 0.18, '#2a2026', 0.6); m.block(0, 1.2, 0.4, 0.62, 0.1, 0.5, '#f7f0e0'); m.block(0, 0.75, -0.1, 0.9, 0.18, 0.4, c.rose)
    for (const s of [-1, 1]) m.wheel(s * 0.64, 0.29, -0.88, 0.29, 0.17, '#17171c', c.saffron)
    this.body.add(mesh(m))

    const f = new Mesher(); f.wheel(0, 0.29, 0, 0.29, 0.14, '#17171c', COLOURS.saffron); f.block(0, 0.6, 0, 0.3, 0.12, 0.55, COLOURS.rose); f.block(0, 0.86, 0.16, 0.34, 0.26, 0.14, COLOURS.cream); f.block(0, 0.86, 0.24, 0.24, 0.18, 0.04, '#fff2c8', 2); f.block(0, 1.24, -0.18, 0.8, 0.06, 0.06, '#2b2b33')
    this.fork.add(mesh(f)); this.fork.position.set(0, 0, 0.98); this.body.add(this.fork)

    const p = new Mesher(); p.box(-0.3, 0, -0.3, 0.3, 0.5, 0.3, '#ffffff', { glow: 0 }); p.block(0, 0.25, 0, 0.62, 0.52, 0.1, '#fff0cf'); p.block(0, 0.25, 0, 0.1, 0.52, 0.62, '#fff0cf'); const box = p.build()
    for (let i = 0; i < 3; i++) { const o = new THREE.Mesh(box, new THREE.MeshLambertMaterial({ vertexColors: true })); o.castShadow = true; o.position.set(0, 2.13, 0.35 - i * 0.68); o.visible = false; this.parcels.push(o); this.body.add(o) }

    const fl = new Mesher(); fl.tube(0, 0, 0, 0.16, 0, 1.1, 6, '#ffb02e', { glow: 2 }); this.flame = new THREE.Mesh(fl.build(), paint); this.flame.rotation.x = -Math.PI / 2; this.flame.position.set(0.35, 0.42, -1.4); this.body.add(this.flame)
    this.root.add(this.body)
  }

  /** colours: one for each parcel on board. */
  update(s: { speed: number; steer: number; side: number; slide: number; boosting: boolean; impact: number }, colours: string[], dt: number, time: number) {
    const turn = (s.speed * Math.tan(s.steer)) / 1.9, k = 1 - Math.exp(-dt * 9)
    // It leans out of a bend, like the light three-wheeler it is.
    const lean = THREE.MathUtils.clamp(turn * s.speed * 0.0085 + s.slide * 0.16, -0.3, 0.3)
    this.roll += (lean - this.roll) * k; this.pitch += ((s.boosting ? -0.09 : 0) - this.pitch) * k
    this.bounce = Math.max(this.bounce * Math.exp(-dt * 6), Math.min(0.35, s.impact * 0.03))
    this.body.rotation.set(this.pitch, 0, this.roll)
    this.body.position.y = Math.abs(this.roll) * 0.45 + Math.abs(Math.sin(time * 30)) * this.bounce + Math.sin(time * 38) * 0.008 * Math.min(1, 0.4 + s.speed / 10)
    this.fork.rotation.y = s.steer * 1.1
    this.flame.visible = s.boosting; this.flame.scale.setScalar(0.8 + 0.4 * Math.abs(Math.sin(time * 47)))
    this.parcels.forEach((o, i) => { o.visible = i < colours.length; if (o.visible) { (o.material as THREE.MeshLambertMaterial).color.set(colours[i]); (o.material as THREE.MeshLambertMaterial).emissive.set(colours[i]).multiplyScalar(0.25); o.rotation.y = 0.1 * (i - 1) } })
  }
}

export function trainModel(length: number): THREE.Group {
  const g = new THREE.Group(), m = new Mesher(), cars = 4, one = length / cars
  for (let i = 0; i < cars; i++) {
    const z1 = -i * one, z0 = z1 - one + 0.8, body = i ? '#2f6f9c' : '#1f7a55'
    m.box(-1.5, 0.7, z0, 1.5, 3.3, z1, body, { top: '#cfd2cf' }); m.box(-1.53, 1.5, z0, 1.53, 1.65, z1, '#f2b632'); m.box(-1.3, 3.3, z0 + 0.3, 1.3, 3.6, z1 - 0.3, '#b9bcc0')
    if (i) for (let z = z0 + 1.2; z < z1 - 1; z += 2) for (const s of [-1, 1]) m.block(s * 1.52, 2.35, z, 0.05, 0.85, 1.2, '#ffdf9e', 2)
    else { m.block(0, 2.5, z1 + 0.03, 2.3, 0.9, 0.06, '#2d3644'); m.block(0, 3.1, z1 + 0.05, 0.5, 0.4, 0.1, '#fff2c8', 2); for (let k = 0; k < 5; k++) m.block(0, 0.95, z1 + 0.06, 2.6 - k * 0.5, 0.25, 0.06, k % 2 ? '#f2b632' : '#d8433f') }
    for (const z of [z0 + 2, z0 + 4, z1 - 4, z1 - 2]) m.block(0, 0.4, z, 2.2, 0.7, 0.9, '#2a2a30')
  }
  const o = new THREE.Mesh(m.build(), paint); o.castShadow = true; g.add(o); return g
}

/** A person in two parts, so that clothes can have any colour: [clothes, head and hands]. */
export function personGeometry(armsUp: boolean): [THREE.BufferGeometry, THREE.BufferGeometry] {
  const a = new Mesher(), b = new Mesher()
  a.tube(0, 0.32, 0, 0.3, 0.17, 0.98, 6, '#ffffff'); for (const s of [-1, 1]) a.block(s * 0.1, 0.18, 0, 0.13, 0.36, 0.15, '#d9d4c8')
  for (const s of [-1, 1]) if (armsUp) a.block(s * 0.32, 1.38, 0.05, 0.11, 0.5, 0.12, '#ffffff'); else a.block(s * 0.27, 0.92, 0.04, 0.11, 0.55, 0.13, '#ffffff')
  b.ball(0, 1.52, 0, 0.2, '#a8714c'); b.ball(0, 1.6, -0.04, 0.215, '#2b2024', 0.72)
  for (const s of [-1, 1]) b.block(s * (armsUp ? 0.32 : 0.27), armsUp ? 1.7 : 0.6, 0.05, 0.1, 0.12, 0.1, '#a8714c')
  return [a.build(), b.build()]
}

/** The groom on a white horse, both dressed for the day. */
export function groomModel(): THREE.Mesh {
  const m = new Mesher(), w = '#f7f1e6'
  m.box(-0.36, 0.95, -0.95, 0.36, 1.7, 0.75, w); m.quad([[-0.2, 1.5, 0.95], [0.2, 1.5, 0.95], [0.16, 2.35, 1.15], [-0.16, 2.35, 1.15]], w); m.box(-0.2, 1.4, 0.55, 0.2, 2.3, 0.95, w); m.box(-0.15, 2.05, 0.85, 0.15, 2.4, 1.55, w); m.block(0, 2.3, 0.6, 0.1, 0.8, 0.2, '#c9a45c')
  for (const s of [-1, 1]) for (const z of [-0.75, 0.55]) m.block(s * 0.24, 0.48, z, 0.17, 0.96, 0.19, w)
  m.block(0, 1.35, -1.05, 0.14, 0.9, 0.14, '#c9a45c'); m.box(-0.4, 1.2, -0.7, 0.4, 1.76, 0.35, '#c2264e'); for (let i = 0; i < 5; i++) for (const s of [-1, 1]) m.block(s * 0.41, 1.2, -0.6 + i * 0.22, 0.04, 0.12, 0.1, '#ffcf4a')
  m.tube(0, 1.7, -0.15, 0.34, 0.22, 0.75, 7, '#f3dfae'); m.ball(0, 2.62, -0.13, 0.2, '#a8714c'); m.ball(0, 2.78, -0.15, 0.27, '#e23a5f', 0.7); m.block(0, 3, -0.02, 0.1, 0.32, 0.06, '#ffcf4a'); m.block(0.3, 2.05, 0.15, 0.12, 0.12, 0.5, '#f3dfae'); m.block(-0.3, 2.05, 0.15, 0.12, 0.12, 0.5, '#f3dfae')
  for (let i = 0; i < 5; i++) m.ball(Math.sin(i - 2) * 0.24, 2.35 - Math.cos(i - 2) * 0.12, 0.12, 0.06, '#ffb02e')
  const o = new THREE.Mesh(m.build(), paint); o.castShadow = true; return o
}

/** A lamp on a pole, as carried on both sides of a wedding procession. It has its own gas, so a power cut does not touch it. */
export function lampGeometry() {
  const m = new Mesher(); m.tube(0, 0, 0, 0.04, 0.04, 2.5, 4, '#c9a45c'); m.ball(0, 2.75, 0, 0.27, '#fff0b8', 1.1, 2); m.tube(0, 2.42, 0, 0.22, 0.12, 0.12, 6, '#c9a45c'); m.tube(0, 3, 0, 0.16, 0, 0.2, 6, '#c9a45c')
  return m.build()
}
