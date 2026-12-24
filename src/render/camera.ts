import * as THREE from 'three'
import type { City } from '../sim/city'
import { inBox, lerp, wrap } from '../sim/math'
import type { Rickshaw } from '../sim/rickshaw'

const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt)

/**
 * A high chase camera: far enough up to read the street two corners ahead, close enough to feel the speed.
 * It looks where the rickshaw is going rather than where it points, so a slide can be seen.
 * That look into the slide, the shake and the smoothing are adapted from the author's own earlier project.
 */
export class Chase {
  private yaw = 0
  private height = 11
  private fov = 52
  private shake = 0
  private first = true
  private lookX = 0
  private lookZ = 0
  /** Reduced motion: no shake and no change of view with speed. */
  calm = false

  constructor(private readonly camera: THREE.PerspectiveCamera, private readonly city: City) {}

  cut() { this.first = true }
  bump(n: number) { if (!this.calm) this.shake = Math.min(1, this.shake + n) }

  update(p: Rickshaw, x: number, z: number, yaw: number, dt: number, orbit = 0) {
    const speed = Math.abs(p.speed), tall = this.camera.aspect < 1
    const travel = p.speed > 3 ? Math.atan2(p.vx, p.vz) : yaw, want = yaw + wrap(travel - yaw) * (p.slide ? 0.75 : 0.35) + orbit
    if (this.first) this.yaw = want
    this.yaw += wrap(want - this.yaw) * damp(p.slide ? 3 : 4.2, dt)

    const back = (tall ? 14 : 12.2) + (this.calm ? 0 : speed * 0.07), ahead = 6.5 + speed * 0.22
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), cx = x - fx * back, cz = z - fz * back
    this.height = this.first ? 11 : lerp(this.height, this.clear(x, z, cx, cz, (tall ? 14 : 10.6) + speed * 0.1), damp(5, dt))

    this.shake *= Math.exp(-dt * 6)
    const t = performance.now() * 0.045, s = this.shake * 0.5
    this.camera.position.set(cx + Math.sin(t * 1.7) * s, this.height + Math.sin(t * 2.3) * s, cz + Math.sin(t * 2.9) * s)
    const lx = x + fx * ahead, lz = z + fz * ahead, k = this.first ? 1 : damp(9, dt)
    this.lookX += (lx - this.lookX) * k; this.lookZ += (lz - this.lookZ) * k
    this.camera.lookAt(this.lookX, 0.6, this.lookZ)

    const wide = (tall ? 62 : 52) + (this.calm ? 0 : Math.max(0, speed - 10) * 0.75)
    this.fov += (wide - this.fov) * damp(3, dt)
    if (Math.abs(this.camera.fov - this.fov) > 0.02) { this.camera.fov = this.fov; this.camera.updateProjectionMatrix() }
    this.first = false
  }

  /** How high the camera has to be so that no house stands between it and the rickshaw. */
  private clear(x: number, z: number, cx: number, cz: number, least: number) {
    let need = least
    for (const k of [1, 0.75, 0.5, 0.3]) {
      const q = { x: lerp(x, cx, k), z: lerp(z, cz, k) }
      const b = this.city.buildings.find((o) => inBox(o.box, q, 0.6))
      if (b) need = Math.max(need, 1 + (b.height + 0.6) / k)
    }
    return Math.min(need, 25)
  }
}
