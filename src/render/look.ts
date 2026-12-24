import * as THREE from 'three'
import type { Day } from '../sim/plan'

/** What every surface in the city needs to know about light. One set of uniforms, shared by all materials. */
export const light = {
  /** Electricity in each part of the city, 0 off to 1 on. */
  uPower: { value: [1, 1, 1, 1, 1, 1] },
  /** Where the parts of the city meet: two lines across x and one across z. */
  uParts: { value: new THREE.Vector3() },
  /** 0 afternoon to 1 night. */
  uNight: { value: 0.3 },
  /** Where the headlight is (x, z) and where it points. */
  uHead: { value: new THREE.Vector4(0, 0, 0, 1) },
  uTime: { value: 0 },
  uWet: { value: 0 },
}

const VERTEX_TOP = /* glsl */ `
  attribute float glow;
  varying float vGlow;
  varying vec3 vCity;
`
const VERTEX = /* glsl */ `
  vGlow = glow;
  vec4 cityAt = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    cityAt = instanceMatrix * cityAt;
  #endif
  vCity = (modelMatrix * cityAt).xyz;
`
const FRAGMENT_TOP = /* glsl */ `
  varying float vGlow;
  varying vec3 vCity;
  uniform float uPower[6];
  uniform vec3 uParts;
  uniform float uNight;
  uniform vec4 uHead;
  uniform float uTime;
  uniform float uWet;
  /** Electricity at a point, soft over the borders between feeders. */
  float powerAt(vec3 p) {
    float a = smoothstep(-4.0, 4.0, p.x - uParts.x), b = smoothstep(-4.0, 4.0, p.x - uParts.y), s = smoothstep(-4.0, 4.0, p.z - uParts.z);
    float north = mix(mix(uPower[0], uPower[1], a), uPower[2], b), south = mix(mix(uPower[3], uPower[4], a), uPower[5], b);
    return mix(north, south, s);
  }
`
const FRAGMENT = /* glsl */ `
  {
    float power = powerAt(vCity), low = exp(-max(vCity.y, 0.0) * 0.16);
    // Street light close to the ground, and none of it where the power is out.
    outgoingLight += diffuseColor.rgb * vec3(1.0, 0.62, 0.3) * 0.5 * uNight * power * low;
    outgoingLight *= mix(1.0, 0.34, (1.0 - power) * smoothstep(0.1, 0.5, uNight));
    // The rickshaw's own headlight matters most in the dark.
    vec2 to = vCity.xz - uHead.xy;
    float d = length(to), along = dot(to / max(d, 0.01), uHead.zw);
    float beam = smoothstep(0.8, 0.965, along) * smoothstep(34.0, 6.0, d) * smoothstep(0.4, 2.0, d);
    outgoingLight += diffuseColor.rgb * vec3(1.0, 0.9, 0.68) * beam * (0.25 + 1.5 * (1.0 - power)) * uNight;
    float on = vGlow > 1.0 ? 1.0 : power;
    float lit = min(vGlow, 1.0);
    outgoingLight = mix(outgoingLight, diffuseColor.rgb * (0.55 + 0.75 * uNight) * 1.25, lit * on);
  }
`

/** Adds the city's light to a standard material. */
export function lit<M extends THREE.Material>(m: M): M {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, light)
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${VERTEX_TOP}`).replace('#include <project_vertex>', `#include <project_vertex>\n${VERTEX}`)
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${FRAGMENT_TOP}`).replace('#include <opaque_fragment>', `${FRAGMENT}\n#include <opaque_fragment>`)
  }
  m.customProgramCacheKey = () => 'city'
  return m
}

/** The one material that nearly everything is made of. */
export const paint = lit(new THREE.MeshLambertMaterial({ vertexColors: true }))
/** The same for things drawn many at a time, with and without a colour of their own. Sharing one material between these would make three.js look up its shader again for every object. */
export const paintTinted = lit(new THREE.MeshLambertMaterial({ vertexColors: true }))
export const paintMany = lit(new THREE.MeshLambertMaterial({ vertexColors: true }))

interface Hour { at: number; sky: string; sun: string; sunPower: number; air: string; ground: string; airPower: number; night: number; height: number }
/** Colours of the hour through a run. It is never quite bright day: a power cut has to be seen. */
const HOURS: Record<Day, Hour[]> = {
  evening: [
  { at: 0, sky: '#f3b27a', sun: '#ffc98a', sunPower: 2.9, air: '#c9b4c9', ground: '#a87f63', airPower: 1.35, night: 0.32, height: 0.62 },
  { at: 0.45, sky: '#e58a74', sun: '#ff9a63', sunPower: 2.3, air: '#a996c6', ground: '#8d6a6c', airPower: 1.2, night: 0.62, height: 0.42 },
  { at: 0.75, sky: '#7f6aa3', sun: '#e58a8a', sunPower: 1.2, air: '#7f86cf', ground: '#5f5a80', airPower: 1.15, night: 0.88, height: 0.36 },
  { at: 1, sky: '#3b437e', sun: '#8fa0e8', sunPower: 0.85, air: '#6a78c8', ground: '#4a4c78', airPower: 1.1, night: 1, height: 0.6 },
  ],
  dawn: [
    { at: 0, sky: '#4b5590', sun: '#9aa8ee', sunPower: 0.9, air: '#7480c8', ground: '#50507c', airPower: 1.15, night: 1, height: 0.5 },
    { at: 0.35, sky: '#c98aa6', sun: '#ff9f8f', sunPower: 1.7, air: '#a79ad0', ground: '#7d667c', airPower: 1.2, night: 0.78, height: 0.32 },
    { at: 0.7, sky: '#f7c79a', sun: '#ffc68a', sunPower: 2.6, air: '#c3bcd6', ground: '#a3836f', airPower: 1.3, night: 0.48, height: 0.42 },
    { at: 1, sky: '#a9d8ec', sun: '#fff0cf', sunPower: 3, air: '#cfe0ee', ground: '#a8957c', airPower: 1.4, night: 0.32, height: 0.7 },
  ],
  monsoon: [
    { at: 0, sky: '#9db7b4', sun: '#f3f0cf', sunPower: 1.7, air: '#c4d6d4', ground: '#7f8a78', airPower: 1.6, night: 0.42, height: 0.8 },
    { at: 0.5, sky: '#7f9aa0', sun: '#d9dcc2', sunPower: 1.2, air: '#a9c2c8', ground: '#6c7a72', airPower: 1.5, night: 0.62, height: 0.7 },
    { at: 1, sky: '#465e70', sun: '#a9c0d0', sunPower: 0.8, air: '#7d98ac', ground: '#4d5c62', airPower: 1.3, night: 0.95, height: 0.6 },
  ],
  night: [
    { at: 0, sky: '#4a3b78', sun: '#c79ad8', sunPower: 0.95, air: '#8078c8', ground: '#564b78', airPower: 1.2, night: 0.95, height: 0.5 },
    { at: 0.4, sky: '#252c60', sun: '#a6b6ff', sunPower: 0.95, air: '#6474c4', ground: '#40446c', airPower: 1.2, night: 1, height: 0.7 },
    { at: 1, sky: '#1b2450', sun: '#b4c4ff', sunPower: 1, air: '#6076c0', ground: '#3c446a', airPower: 1.2, night: 1, height: 0.8 },
  ],
}
const c1 = new THREE.Color(), c2 = new THREE.Color()

export class Sky {
  readonly sun = new THREE.DirectionalLight('#fff', 2)
  readonly air = new THREE.HemisphereLight('#fff', '#888', 1)
  readonly color = new THREE.Color()
  private readonly fog = new THREE.Fog('#fff', 90, 260)
  private height = 0.6
  day: Day = 'evening'

  constructor(scene: THREE.Scene) {
    scene.add(this.sun, this.sun.target, this.air); scene.fog = this.fog; scene.background = this.color
    const s = this.sun.shadow, cam = s.camera
    this.sun.castShadow = true; s.mapSize.set(1536, 1536); s.bias = -0.0006; s.normalBias = 0.05
    cam.left = cam.bottom = -58; cam.right = cam.top = 58; cam.near = 1; cam.far = 190
  }

  /** k: 0 at the start of a run, 1 at its end. */
  set(k: number, rain: number) {
    const hours = HOURS[this.day]
    let i = 0
    while (i < hours.length - 2 && k > hours[i + 1].at) i++
    const a = hours[i], b = hours[i + 1], t = THREE.MathUtils.clamp((k - a.at) / (b.at - a.at), 0, 1), mix = (x: number, y: number) => x + (y - x) * t
    const wet = (c: THREE.Color) => c.lerp(c2.set('#6d7f96'), rain * 0.55)
    wet(this.color.set(a.sky).lerp(c1.set(b.sky), t)); this.fog.color.copy(this.color)
    this.fog.near = mix(95, 80) - rain * 45; this.fog.far = 270 - rain * 90
    this.sun.color.set(a.sun).lerp(c1.set(b.sun), t); this.sun.intensity = mix(a.sunPower, b.sunPower) * (1 - rain * 0.75)
    this.air.color.set(a.air).lerp(c1.set(b.air), t); this.air.groundColor.set(a.ground).lerp(c1.set(b.ground), t); this.air.intensity = mix(a.airPower, b.airPower)
    light.uNight.value = Math.min(1, mix(a.night, b.night) + rain * 0.2); light.uWet.value = rain
    this.height = mix(a.height, b.height)
  }

  /** Keeps the shadows round the player, in whole texels so that they do not crawl. */
  follow(x: number, z: number) {
    const texel = 116 / 1536 * 4, sx = Math.round(x / texel) * texel, sz = Math.round(z / texel) * texel
    this.sun.target.position.set(sx, 0, sz)
    // The morning sun is on the other side.
    this.sun.position.set(sx + (this.day === 'dawn' ? 62 : -62), 30 + 70 * this.height, sz + 48)
  }
}
