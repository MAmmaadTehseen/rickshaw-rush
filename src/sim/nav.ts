import type { City, Edge } from './city'
import { type Vec, dist, forwardOf } from './math'

/** What it costs to use a street, as a multiple of its length. Troubles make streets dear. */
export type Toll = (e: Edge) => number
export interface Route { points: Vec[]; length: number; /** Length with the tolls and the turning round. */ cost: number }
/** Metres that turning round in the street is worth. */
const ABOUT = 16

/** Shortest way over the streets from any point to any point. With a heading, it prefers not to start by turning round. */
export function findRoute(city: City, from: Vec, to: Vec, toll: Toll = () => 1, yaw?: number): Route {
  const a = city.nearest(from), b = city.nearest(to)
  const start = city.at(a.edge, a.s), end = city.at(b.edge, b.s)
  const f = yaw === undefined ? 0 : a.edge.axis === 'h' ? forwardOf(yaw).x : forwardOf(yaw).z, back1 = f > 0.5 ? ABOUT : 0, on1 = f < -0.5 ? ABOUT : 0
  if (a.edge === b.edge) return { points: [from, start, end, to], length: Math.abs(a.s - b.s), cost: Math.abs(a.s - b.s) * toll(a.edge) + (b.s < a.s ? back1 : on1) }

  const n = city.nodes.length
  const cost = new Float64Array(n).fill(Infinity), back = new Int16Array(n).fill(-1), done = new Uint8Array(n)
  cost[a.edge.a] = a.s * toll(a.edge) + back1; cost[a.edge.b] = (a.edge.length - a.s) * toll(a.edge) + on1
  const last = toll(b.edge)
  for (;;) {
    let at = -1
    for (let i = 0; i < n; i++) if (!done[i] && cost[i] < Infinity && (at < 0 || cost[i] < cost[at])) at = i
    if (at < 0) break
    done[at] = 1
    for (const id of city.nodes[at].edges) {
      const e = city.edges[id], next = e.a === at ? e.b : e.a, c = cost[at] + e.length * toll(e)
      if (c < cost[next]) { cost[next] = c; back[next] = at }
    }
  }
  const total = Math.min(cost[b.edge.a] + b.s * last, cost[b.edge.b] + (b.edge.length - b.s) * last)
  let at = cost[b.edge.a] + b.s * last < cost[b.edge.b] + (b.edge.length - b.s) * last ? b.edge.a : b.edge.b
  const middle: Vec[] = []
  for (; at >= 0; at = back[at]) middle.unshift({ x: city.nodes[at].x, z: city.nodes[at].z })
  const points = [from, start, ...middle, end, to]
  let length = 0
  for (let i = 2; i < points.length - 1; i++) length += dist(points[i - 1], points[i])
  return { points, length, cost: total }
}

/** Metres left of the middle of a road, and of a lane: clear of what comes the other way, and just past what is slower on this side. */
const KEEP = 1.3, KEEP_LANE = 0.3
/**
 * A route as somebody would drive it, for the arrows on the road: on its own side, round the corners instead of
 * through their middle, and up to the kerb at the end.
 */
export function asDriven(city: City, route: Vec[], toKerb = 0.3): Vec[] {
  // Points on top of each other have no direction.
  const mid = route.slice(1, -1).filter((p, i, l) => i === 0 || dist(p, l[i - 1]) > 0.5), last = route[route.length - 1], end = route[route.length - 2]
  const goal = { x: end.x + (last.x - end.x) * toKerb, z: end.z + (last.z - end.z) * toKerb }
  if (mid.length < 2) return [route[0], goal]
  const way = mid.slice(1).map((b, i) => { const a = mid[i], d = dist(a, b); return { x: (b.x - a.x) / d, z: (b.z - a.z) / d, keep: city.nearest({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }).edge.kind === 'lane' ? KEEP_LANE : KEEP } })
  const out: Vec[] = [route[0]], shift = (p: Vec, w: Vec & { keep: number }, on = 0) => ({ x: p.x + w.z * w.keep + w.x * on, z: p.z - w.x * w.keep + w.z * on })
  // It joins its side of the road a little further on, not beside the wheels.
  const first = dist(mid[0], mid[1]); if (first > 14) out.push(shift(mid[0], way[0], 9))
  for (let i = 1; i < mid.length - 1; i++) {
    const a = way[i - 1], b = way[i], p = mid[i]
    if (a.x * b.x + a.z * b.z > 0.5) continue
    const r = Math.min(a.keep + b.keep < KEEP ? 3 : 6, dist(mid[i - 1], p) / 2, dist(p, mid[i + 1]) / 2), v = { x: p.x + a.z * a.keep + b.z * b.keep, z: p.z - a.x * a.keep - b.x * b.keep }
    const from = { x: v.x - a.x * r, z: v.z - a.z * r }, to = { x: v.x + b.x * r, z: v.z + b.z * r }
    for (const k of [0, 0.25, 0.5, 0.75, 1]) out.push({ x: (1 - k) ** 2 * from.x + 2 * k * (1 - k) * v.x + k * k * to.x, z: (1 - k) ** 2 * from.z + 2 * k * (1 - k) * v.z + k * k * to.z })
  }
  if (dist(mid[mid.length - 2], mid[mid.length - 1]) > 14) out.push(shift(mid[mid.length - 1], way[way.length - 1], -9))
  out.push(goal)
  return out
}
