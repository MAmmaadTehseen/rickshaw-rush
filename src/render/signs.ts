import * as THREE from 'three'
import { lit } from './look'
import { Rng } from '../sim/rng'

const COLS = 4, W = 512, H = 72
/** Hand-painted colours: board, letters, border. */
const PAINTS = [
  ['#b3262e', '#ffe9b0', '#f4b12f'], ['#0f6b6b', '#fff3cf', '#f08a3c'], ['#f2b632', '#8c1d2f', '#0f6b6b'], ['#27408b', '#ffe27a', '#e4573d'],
  ['#f6ead0', '#a32035', '#1d7a70'], ['#5b2a6e', '#ffd9e8', '#f2b632'], ['#1f7a3d', '#fff6cf', '#f2d13a'], ['#e4643c', '#fff3d6', '#5a1f3d'],
]
/** General shops without a job to give. "Tea", "books", "flowers", "sweets", "tailor", "ice", "milk and yoghurt", "bicycle repairs". */
const EXTRA = ['چائے', 'کتابیں', 'پھول', 'مٹھائی', 'درزی', 'برف', 'دودھ دہی', 'سائیکل مرمت', 'Paan House', 'Kapra Ghar', 'Taaza Juice', 'City Opticals', 'Shoe Hospital', 'Lassi Point', 'Photo Studio', 'Motia Bakery', 'Umbrella Works', 'Bangles', 'Sabzi Wala', 'Copy Shop', 'Mithu Pets', 'Ladder & Rope', 'Qulfi', 'Bank of Smiles']

/** All shop signs of the city on one picture, painted at the start. */
export class Signs {
  readonly material: THREE.MeshLambertMaterial
  private readonly slot = new Map<string, number>()
  private readonly pos: number[] = []
  private readonly uv: number[] = []
  private readonly nor: number[] = []
  readonly extra = EXTRA

  constructor(names: string[]) {
    const canvas = document.createElement('canvas'); canvas.width = COLS * W; canvas.height = 1024
    const g = canvas.getContext('2d')!, rng = new Rng('signs')
    ;[...names, ...EXTRA].forEach((name, i) => { this.slot.set(name, i); this.paint(g, name, (i % COLS) * W, Math.floor(i / COLS) * H, PAINTS[i % PAINTS.length], rng) })
    const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4
    this.material = lit(new THREE.MeshLambertMaterial({ map }))
  }

  private paint(g: CanvasRenderingContext2D, name: string, x: number, y: number, [board, letters, border]: string[], rng: Rng) {
    g.save(); g.beginPath(); g.rect(x, y, W, H); g.clip(); g.translate(x, y)
    g.fillStyle = border; g.fillRect(0, 0, W, H); g.fillStyle = board; g.fillRect(6, 6, W - 12, H - 12)
    // A flower at each end.
    for (const fx of [38, W - 38]) { for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; g.fillStyle = i % 2 ? border : letters; g.beginPath(); g.arc(fx + Math.cos(a) * 11, H / 2 + Math.sin(a) * 11, 8, 0, 7); g.fill() } g.fillStyle = board; g.beginPath(); g.arc(fx, H / 2, 6, 0, 7); g.fill() }
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = 'rgba(0,0,0,.35)'
    let size = 46
    do g.font = `800 ${size}px "Baloo Bhaijaan 2", sans-serif`; while (g.measureText(name).width > W - 150 && --size > 20)
    g.fillText(name, W / 2 + 3, H / 2 + 7); g.fillStyle = letters; g.fillText(name, W / 2, H / 2 + 4)
    for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(40,20,10,${rng.range(0.02, 0.1)})`; g.fillRect(rng.range(0, W), rng.range(0, H), rng.range(1, 26), 1.5) }
    g.restore()
  }

  /** Hangs a sign with its middle at a point, facing (nx, nz). */
  hang(name: string, x: number, y: number, z: number, nx: number, nz: number, width: number, tilt = 0.12) {
    const i = this.slot.get(name) ?? 0, u0 = (i % COLS) / COLS, v1 = 1 - (Math.floor(i / COLS) * H) / 1024, u1 = u0 + 1 / COLS, v0 = v1 - H / 1024
    // To the right of somebody who looks at the sign.
    const rx = nz, rz = -nx, h = (width * H) / W / 2, w = width / 2
    const p = (s: number, t: number) => [x + rx * w * s + nx * tilt * t, y + h * t, z + rz * w * s + nz * tilt * t]
    const [a, b, c, d] = [p(-1, -1), p(1, -1), p(1, 1), p(-1, 1)]
    for (const q of [a, b, c, a, c, d]) this.pos.push(...q)
    this.uv.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1)
    for (let k = 0; k < 6; k++) this.nor.push(nx, 0, nz)
  }

  build() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    g.setAttribute('glow', new THREE.Float32BufferAttribute(new Float32Array(this.pos.length / 3).fill(0.75), 1))
    return new THREE.Mesh(g, this.material)
  }
}
