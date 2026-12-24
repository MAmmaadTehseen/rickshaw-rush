import { describe, expect, it } from 'vitest'
import { City, RAIL, XS } from '../src/sim/city'
import { dist, inBox } from '../src/sim/math'
import { findRoute } from '../src/sim/nav'

const city = new City()

describe('the city', () => {
  it('is the same every time', () => {
    const again = new City()
    expect(again.buildings).toEqual(city.buildings)
    expect(again.trees).toEqual(city.trees)
  })

  it('has no solid thing standing on a street', () => {
    for (const e of city.edges) for (let s = 0; s <= e.length; s += 2) for (const off of [-e.half + 1, 0, e.half - 1]) {
      const p = city.at(e, s, off)
      if (e.crossing && Math.abs(p.x - RAIL.x) < 6) continue
      const hit = city.solids.find((b) => inBox(b, p))
      expect(hit, `${e.name} ${e.kind} at ${p.x.toFixed(0)},${p.z.toFixed(0)}`).toBeUndefined()
      expect(city.trees.find((t) => dist(t, p) < 1.1), `tree on ${e.name} at ${p.x},${p.z}`).toBeUndefined()
    }
  })

  it('has every place on an open kerb', () => {
    for (const p of city.places) {
      expect(city.solids.find((b) => inBox(b, p, 0.8)), p.name).toBeUndefined()
      expect(city.trees.find((t) => dist(t, p) < 1.5), p.name).toBeUndefined()
      expect(Math.abs(p.x - RAIL.x), p.name).toBeGreaterThan(7)
    }
  })

  it('lets you get from every place to every other', () => {
    for (const a of city.places) for (const b of city.places) {
      if (a === b) continue
      const r = findRoute(city, a, b)
      expect(r.length).toBeGreaterThan(5)
      expect(r.length).toBeLessThan(900)
      expect(dist(r.points[r.points.length - 1], b)).toBeLessThan(0.01)
    }
  })

  it('goes round a street that costs too much', () => {
    const from = { x: XS[1], z: -102 }, to = { x: XS[3], z: -102 }
    const plain = findRoute(city, from, to), around = findRoute(city, from, to, (e) => (e.name === 'Motia Road' ? 50 : 1))
    expect(around.length).toBeGreaterThan(plain.length)
  })
})
