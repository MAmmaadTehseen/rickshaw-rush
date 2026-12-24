import * as THREE from 'three'

const ICO = Array.from(new THREE.IcosahedronGeometry(1, 0).getAttribute('position').array)
const c = new THREE.Color(), v = new THREE.Vector3(), n = new THREE.Vector3(), nm = new THREE.Matrix3()

/**
 * Collects flat-shaded, coloured boxes and tubes into one geometry, so that a whole block of houses is one draw call.
 * `glow` marks what lights up when there is electricity: windows, lamps, signs.
 */
export class Mesher {
  private pos: number[] = []
  private nor: number[] = []
  private col: number[] = []
  private glow: number[] = []
  /** Applied to everything added from now on. */
  readonly at = new THREE.Matrix4()

  get empty() { return this.pos.length === 0 }

  moveTo(x = 0, y = 0, z = 0, yaw = 0) { this.at.makeRotationY(yaw).setPosition(x, y, z); return this }

  /** Corners in anticlockwise order as seen from outside. */
  quad(p: number[][], color: THREE.ColorRepresentation, glow = 0) {
    c.set(color); nm.getNormalMatrix(this.at)
    n.set(p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]).cross(v.set(p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]))
    n.applyMatrix3(nm).normalize()
    for (const i of p.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2]) {
      v.set(p[i][0], p[i][1], p[i][2]).applyMatrix4(this.at)
      this.pos.push(v.x, v.y, v.z); this.nor.push(n.x, n.y, n.z); this.col.push(c.r, c.g, c.b); this.glow.push(glow)
    }
    return this
  }

  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, color: THREE.ColorRepresentation, o: { top?: THREE.ColorRepresentation; glow?: number; bottom?: boolean } = {}) {
    const g = o.glow ?? 0
    this.quad([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], color, g)
    this.quad([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], color, g)
    this.quad([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], color, g)
    this.quad([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], color, g)
    this.quad([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], o.top ?? color, g)
    if (o.bottom) this.quad([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], color, g)
    return this
  }

  /** A box by its middle and size. */
  block(x: number, y: number, z: number, w: number, h: number, d: number, color: THREE.ColorRepresentation, glow = 0) {
    return this.box(x - w / 2, y - h / 2, z - d / 2, x + w / 2, y + h / 2, z + d / 2, color, { glow, bottom: true })
  }

  /** An upright tube or cone. */
  tube(x: number, y0: number, z: number, r0: number, r1: number, h: number, sides: number, color: THREE.ColorRepresentation, o: { top?: THREE.ColorRepresentation; glow?: number } = {}) {
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2, b = ((i + 1) / sides) * Math.PI * 2
      const [sa, ca, sb, cb] = [Math.sin(a), Math.cos(a), Math.sin(b), Math.cos(b)], y1 = y0 + h
      if (r0 > 0) this.quad(r1 > 0 ? [[x + sa * r0, y0, z + ca * r0], [x + sb * r0, y0, z + cb * r0], [x + sb * r1, y1, z + cb * r1], [x + sa * r1, y1, z + ca * r1]] : [[x + sa * r0, y0, z + ca * r0], [x + sb * r0, y0, z + cb * r0], [x, y1, z]], color, o.glow)
      else this.quad([[x, y0, z], [x + sb * r1, y1, z + cb * r1], [x + sa * r1, y1, z + ca * r1]], color, o.glow)
      if (r1 > 0) this.quad([[x + sa * r1, y1, z + ca * r1], [x + sb * r1, y1, z + cb * r1], [x, y1, z]], o.top ?? color, o.glow)
    }
    return this
  }

  /** A wheel lying across x. */
  wheel(x: number, y: number, z: number, r: number, w: number, color: THREE.ColorRepresentation = '#17171c', hub: THREE.ColorRepresentation = '#c9c4b5') {
    const sides = 10
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2, b = ((i + 1) / sides) * Math.PI * 2, p = (t: number, q: number, k = 1) => [q, y + Math.cos(t) * r * k, z + Math.sin(t) * r * k]
      this.quad([p(a, x - w / 2), p(a, x + w / 2), p(b, x + w / 2), p(b, x - w / 2)], color)
      this.quad([[x + w / 2, y, z], p(b, x + w / 2), p(a, x + w / 2)], color); this.quad([[x - w / 2, y, z], p(a, x - w / 2), p(b, x - w / 2)], color)
      this.quad([[x + w / 2 + 0.01, y, z], p(b, x + w / 2 + 0.01, 0.5), p(a, x + w / 2 + 0.01, 0.5)], hub); this.quad([[x - w / 2 - 0.01, y, z], p(a, x - w / 2 - 0.01, 0.5), p(b, x - w / 2 - 0.01, 0.5)], hub)
    }
    return this
  }

  /** A round-ish lump: leaves, heads, bundles. */
  ball(x: number, y: number, z: number, r: number, color: THREE.ColorRepresentation, squash = 1, glow = 0) {
    for (let i = 0; i < ICO.length; i += 9) this.quad([0, 3, 6].map((k) => [x + ICO[i + k] * r, y + ICO[i + k + 1] * r * squash, z + ICO[i + k + 2] * r]), color, glow)
    return this
  }

  build() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3))
    g.setAttribute('glow', new THREE.Float32BufferAttribute(this.glow, 1))
    return g
  }
}
