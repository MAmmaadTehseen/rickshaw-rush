import { describe, expect, it } from 'vitest'
import { City } from '../src/sim/city'
import { dist, inBox } from '../src/sim/math'
import { asDriven, findRoute } from '../src/sim/nav'

const seeds = Array.from({ length: 30 }, (_, i) => `quarter-${i}`), cities = seeds.map((s) => new City(s)), city = cities[0]

describe('the city', () => {
  it('is the same every time for the same seed', () => {
    const again = new City(seeds[0])
    expect(again.plan).toEqual(city.plan); expect(again.buildings).toEqual(city.buildings); expect(again.trees).toEqual(city.trees); expect(again.places).toEqual(city.places)
  })

  it('is another one for another seed', () => {
    const streets = new Set(cities.map((c) => JSON.stringify(c.edges.map((e) => [c.at(e, 0), e.length, e.kind]))))
    expect(streets.size).toBe(cities.length)
    const picks: ((c: City) => string | number)[] = [(c) => c.plan.paint, (c) => c.plan.day, (c) => c.plan.ground.kind, (c) => c.plan.canal.row, (c) => c.plan.rail.col, (c) => c.plan.marks.slice().sort().join()]
    for (const pick of picks) expect(new Set(cities.map(pick)).size).toBeGreaterThan(2)
  })

  it('has no solid thing standing on a street', () => {
    for (const c of cities) for (const e of c.edges) for (let s = 0; s <= e.length; s += 2) for (const off of [-e.half + 1, 0, e.half - 1]) {
      const p = c.at(e, s, off)
      if (e.crossing && Math.abs(p.x - c.plan.rail.x) < 6) continue
      if (c.near(p).some((b) => inBox(b, p)) || c.treesNear(p).some((t) => dist(t, p) < 1.1)) throw new Error(`${c.seed}: ${e.name} ${e.kind} at ${p.x.toFixed(0)},${p.z.toFixed(0)}`)
    }
  })

  it('never leaves a car in a dead end', () => {
    for (const c of cities) for (const n of c.nodes) { const roads = n.edges.filter((id) => c.edges[id].kind === 'road').length; expect(roads === 0 || roads > 1, c.seed).toBe(true) }
  })

  it('has every place on an open kerb, and four of them in every part', () => {
    for (const c of cities) {
      expect(c.places.length).toBe(24); expect(new Set(c.places.map((p) => p.name)).size).toBe(24); expect(c.places.filter((p) => p.station).length).toBe(1)
      for (let s = 0; s < 6; s++) expect(c.places.filter((p) => p.sector === s).length).toBe(4)
      for (const p of c.places) {
        expect(c.solids.find((b) => inBox(b, p, 0.8)), p.name).toBeUndefined()
        expect(c.trees.find((t) => dist(t, p) < 1.5), p.name).toBeUndefined()
        expect(Math.abs(p.x - c.plan.rail.x), p.name).toBeGreaterThan(7)
      }
    }
  })

  it('lets you get from every place to every other', () => {
    for (const c of cities.slice(0, 12)) for (const a of c.places) for (const b of c.places) {
      if (a === b) continue
      const r = findRoute(c, a, b)
      expect(r.length).toBeGreaterThan(5)
      expect(r.length).toBeLessThan(1100)
      expect(dist(r.points[r.points.length - 1], b)).toBeLessThan(0.01)
    }
  })

  it('draws arrows that lead over open road only', () => {
    for (const c of cities.slice(0, 12)) for (const a of c.places.slice(0, 8)) for (const b of c.places.slice(8)) {
      const way = asDriven(c, findRoute(c, a, b).points).slice(1)
      for (let i = 1; i < way.length; i++) for (let k = 0; k <= 1; k += 0.2) { const p = { x: way[i - 1].x + (way[i].x - way[i - 1].x) * k, z: way[i - 1].z + (way[i].z - way[i - 1].z) * k }; if (c.solids.some((s) => inBox(s, p, 0.3) && !(Math.abs(p.x - c.plan.rail.x) < 6))) throw new Error(`${c.seed}: ${a.name} to ${b.name}`) }
    }
  })

  it('goes round a street that costs too much', () => {
    const e = city.edges.find((o) => o.kind === 'road' && !o.crossing && !o.bridge && city.nodes[o.a].lights && city.nodes[o.b].lights)!, from = city.at(e, 1), to = city.at(e, e.length - 1)
    const plain = findRoute(city, city.nodes[e.a], city.nodes[e.b]), around = findRoute(city, city.nodes[e.a], city.nodes[e.b], (o) => (o === e ? 50 : 1))
    expect(findRoute(city, from, to).length).toBeCloseTo(e.length - 2); expect(plain.length).toBeLessThanOrEqual(around.length)
  })
})
