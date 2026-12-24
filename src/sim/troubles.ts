import type { City, Edge } from './city'
import { type Box, type Vec, box, clamp } from './math'
import type { Rng } from './rng'

/** What goes on in the city during a run. Everything is planned from the seed before the run starts, so it can be announced. */
export type Trouble =
  | { kind: 'powercut'; at: number; until: number; sector: number }
  | { kind: 'baraat'; at: number; until: number; axis: 'h' | 'v'; line: number; from: number; to: number; edges: number[] }
  | { kind: 'cricket'; at: number; until: number; edge: number }
  | { kind: 'train'; at: number; until: number; dir: 1 | -1 }
  | { kind: 'rain'; at: number; until: number }
export type TroubleKind = Trouble['kind']

const LENGTHS: Record<TroubleKind, number> = { powercut: 42, baraat: 58, cricket: 48, train: 0, rain: 32 }
/** Half the length and half the width of a wedding procession. */
export const BARAAT = { long: 12, wide: 6.4, dance: 17 }
export const TRAIN = { speed: 21, length: 78, half: 1.6, /** Seconds of bells before the gates are down. */ bells: 2.6, shut: 1.6 }
/** Seconds the express parcels wait at the station once the train is through. */
export const EXPRESS = 28
/** Half the length of a cricket pitch. */
export const PITCH = 9

export function planTroubles(city: City, rng: Rng, length: number): Trouble[] {
  // The three that the city is known for always come; one of them may come twice.
  const kinds: TroubleKind[] = rng.shuffle(['powercut', 'baraat', 'cricket', 'train', 'rain', rng.pick(['powercut', 'cricket', 'train'] as const)])
  // The same thing twice in a row reads as one long trouble.
  for (let i = 1; i < kinds.length; i++) if (kinds[i] === kinds[i - 1]) { const j = i + 1 < kinds.length ? i + 1 : i - 2; [kinds[i], kinds[j]] = [kinds[j], kinds[i]] }
  const plan: Trouble[] = [], gap = (length - 38) / (kinds.length - 1)
  kinds.forEach((kind, i) => {
    const at = 9 + i * gap + rng.range(-3, 5), until = at + LENGTHS[kind]
    if (kind === 'powercut') {
      const before = plan.flatMap((t) => (t.kind === 'powercut' ? [t.sector] : []))
      plan.push({ kind, at, until, sector: rng.pick(city.plan.sectors.map((_, s) => s).filter((s) => !before.includes(s))) })
    } else if (kind === 'rain') plan.push({ kind, at, until })
    else if (kind === 'train') plan.push({ kind, at, until: at + TRAIN.bells + (city.plan.zs[5] - city.plan.zs[0] + 60 + TRAIN.length) / TRAIN.speed, dir: rng.chance(0.5) ? 1 : -1 })
    else if (kind === 'baraat') plan.push({ kind, at, until, ...procession(city, rng) })
    else {
      const taken = new Set(plan.flatMap((t) => (t.kind === 'baraat' ? t.edges : t.kind === 'cricket' ? [t.edge] : [])))
      const fits = city.edges.filter((e) => e.kind === 'road' && e.length > 48 && !e.crossing && !e.bridge && !taken.has(e.id) && inner(city, e))
      // Rather where there is a shop: somebody there orders drinks for the players.
      const shops = fits.filter((e) => city.places.some((p) => p.edge === e.id))
      plan.push({ kind, at, until, edge: rng.pick(shops.length ? shops : fits).id })
    }
  })
  return plan
}

/** Not along the edge of the map: trouble there is trouble for nobody. */
const inner = (city: City, e: Edge) => { const a = city.nodes[e.a]; return e.axis === 'h' ? a.z !== city.plan.zs[0] && a.z !== city.plan.zs[5] : a.x !== city.plan.xs[0] && a.x !== city.plan.xs[6] }

function procession(city: City, rng: Rng) {
  // A straight piece of street long enough for the walk, away from the railway.
  const { from: first, to: last, ...l } = rng.pick(city.avenues()), walk = 74, start = rng.range(first + 14, last - 14 - walk), turned = rng.chance(0.5)
  const [from, to] = turned ? [start + walk, start] : [start, start + walk]
  const edges = city.edges.filter((e) => {
    const a = city.nodes[e.a]
    if (e.axis !== l.axis || e.kind !== 'road' || (l.axis === 'h' ? a.z : a.x) !== l.line) return false
    const s = l.axis === 'h' ? a.x : a.z
    return s < start + walk + BARAAT.long && s + e.length > start - BARAAT.long
  }).map((e) => e.id)
  return { ...l, from, to, edges }
}

/** A few words for the bulletin and the map. */
export function describe(city: City, t: Trouble): { title: string; where: string; tip: string } {
  if (t.kind === 'powercut') return { title: 'Power cut', where: city.plan.sectors[t.sector], tip: 'Signals are dead. Drops in the dark pay double.' }
  if (t.kind === 'rain') return { title: 'Cloudburst', where: 'the whole city', tip: 'Slippery. Rain fares pay half as much again.' }
  if (t.kind === 'train') return { title: 'Train coming', where: 'all level crossings', tip: 'Gates shut. Express parcels at the station after.' }
  if (t.kind === 'cricket') return { title: 'Street cricket', where: city.edges[t.edge].name, tip: 'No cars. Catch the ball in its ring: 150 times your chain.' }
  return { title: 'Wedding procession', where: city.edges[t.edges[0]].name, tip: 'Road blocked. Slow down beside it to join the dance.' }
}

export const isOn = (t: Trouble, time: number) => time >= t.at && time < t.until

/** The middle of the procession and the way it walks. */
export function baraatAt(t: Extract<Trouble, { kind: 'baraat' }>, time: number): { x: number; z: number; yaw: number } {
  const k = clamp((time - t.at) / (t.until - t.at), 0, 1), s = t.from + (t.to - t.from) * k, on = t.to > t.from
  return t.axis === 'h' ? { x: s, z: t.line, yaw: on ? Math.PI / 2 : -Math.PI / 2 } : { x: t.line, z: s, yaw: on ? 0 : Math.PI }
}

/** Is a point among the wedding guests? `grow` widens the crowd. */
export function inBaraat(t: Extract<Trouble, { kind: 'baraat' }>, time: number, p: Vec, grow = 0) {
  const c = baraatAt(t, time), along = t.axis === 'h' ? p.x - c.x : p.z - c.z, across = t.axis === 'h' ? p.z - c.z : p.x - c.x
  return Math.abs(along) < BARAAT.long + grow && Math.abs(across) < BARAAT.wide + grow
}

type Train = Extract<Trouble, { kind: 'train' }>
/** Where the nose of the train is along the line. */
export function trainNose(city: City, t: Train, time: number) {
  const gone = (time - t.at - TRAIN.bells) * TRAIN.speed
  return t.dir > 0 ? city.plan.zs[0] - 30 + gone : city.plan.zs[5] + 30 - gone
}
export function trainBox(city: City, t: Train, time: number): Box {
  const { x } = city.plan.rail, nose = trainNose(city, t, time), tail = nose - t.dir * TRAIN.length
  return box(x - TRAIN.half, Math.min(nose, tail), x + TRAIN.half, Math.max(nose, tail))
}
/** Level crossing gates: up, bells ringing with the gates on their way down, or shut. */
export function gateAt(city: City, t: Train, time: number, z: number): 'up' | 'bells' | 'shut' {
  const toCome = ((z - trainNose(city, t, time)) * t.dir - 7) / TRAIN.speed, past = ((trainNose(city, t, time) - t.dir * TRAIN.length - z) * t.dir - 7) / TRAIN.speed
  if (past > 0.3 || toCome > TRAIN.bells + TRAIN.shut) return 'up'
  return toCome > TRAIN.shut ? 'bells' : 'shut'
}
