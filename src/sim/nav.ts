import type { City, Edge } from './city'
import { type Vec, dist } from './math'

/** What it costs to use a street, as a multiple of its length. Troubles make streets dear. */
export type Toll = (e: Edge) => number
export interface Route { points: Vec[]; length: number }

/** Shortest way over the streets from any point to any point. */
export function findRoute(city: City, from: Vec, to: Vec, toll: Toll = () => 1): Route {
  const a = city.nearest(from), b = city.nearest(to)
  const start = city.at(a.edge, a.s), end = city.at(b.edge, b.s)
  if (a.edge === b.edge) return { points: [from, start, end, to], length: Math.abs(a.s - b.s) }

  const n = city.nodes.length
  const cost = new Float64Array(n).fill(Infinity), back = new Int16Array(n).fill(-1), done = new Uint8Array(n)
  cost[a.edge.a] = a.s * toll(a.edge); cost[a.edge.b] = (a.edge.length - a.s) * toll(a.edge)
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
  let at = cost[b.edge.a] + b.s * last < cost[b.edge.b] + (b.edge.length - b.s) * last ? b.edge.a : b.edge.b
  const middle: Vec[] = []
  for (; at >= 0; at = back[at]) middle.unshift({ x: city.nodes[at].x, z: city.nodes[at].z })
  const points = [from, start, ...middle, end, to]
  let length = 0
  for (let i = 2; i < points.length - 1; i++) length += dist(points[i - 1], points[i])
  return { points, length }
}
