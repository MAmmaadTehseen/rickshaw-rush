import { describe, expect, it } from 'vitest'
import { Bot, SKILLS } from '../src/sim/bot'
import { City, RAIL, SECTORS, XS } from '../src/sim/city'
import { dist } from '../src/sim/math'
import { idle } from '../src/sim/rickshaw'
import { BARAAT, TRAIN, baraatAt, gateAt, trainBox } from '../src/sim/troubles'
import { TUNING } from '../src/sim/tuning'
import { type GameEvent, World } from '../src/sim/world'

const city = new City()

function play(seed: string, skill: keyof typeof SKILLS = 'ustad') {
  const w = new World(city, seed), bot = new Bot(SKILLS[skill], seed), log: GameEvent[] = []
  while (w.phase !== 'over') { w.step(bot.drive(w)); log.push(...w.events) }
  return { w, log }
}

describe('a run', () => {
  it('is decided by the seed and the controls alone', () => {
    const a = play('twice').w, b = play('twice').w
    expect(b.score).toBe(a.score)
    expect(b.stats).toEqual(a.stats)
    expect([b.player.x, b.player.z]).toEqual([a.player.x, a.player.z])
  })

  it('differs from seed to seed', () => {
    expect(new World(city, 'one').troubles).not.toEqual(new World(city, 'two').troubles)
  })

  it('ends on time', () => {
    const w = new World(city, 'still')
    while (w.phase !== 'over') w.step(idle())
    expect(w.time).toBeGreaterThan(TUNING.runLength - 0.1)
    expect(w.time).toBeLessThan(TUNING.runLength + TUNING.overtime + 0.1)
  })

  it('starts close to something to pick up', () => {
    for (let i = 0; i < 40; i++) {
      const w = new World(city, `start-${i}`)
      expect(w.jobs.offers.length).toBe(1)
      expect(dist(w.player, city.places[w.jobs.offers[0].from])).toBeLessThan(45)
    }
  })

  it('pays more for each delivery in a chain', () => {
    const drops = play('chain').log.filter((e) => e.type === 'deliver')
    expect(drops.length).toBeGreaterThan(3)
    expect(Math.max(...drops.map((d) => d.chain))).toBeGreaterThan(2)
    for (const d of drops) expect(d.pay).toBeGreaterThanOrEqual(Math.floor(d.parcel.fare * 0.5) * d.chain)
  })

  it('never leaves a driver stuck for long', () => {
    for (let i = 0; i < 6; i++) {
      const w = new World(city, `stuck-${i}`), bot = new Bot(SKILLS.ustad, `stuck-${i}`)
      let still = 0
      while (w.phase !== 'over') { w.step(bot.drive(w)); still = Math.abs(w.player.speed) < 0.5 ? still + 1 : 0; expect(still).toBeLessThan(60 * 14) }
    }
  })
})

describe('troubles', () => {
  it('always include a power cut, a wedding and cricket', () => {
    for (let i = 0; i < 60; i++) {
      const w = new World(city, `plan-${i}`), kinds = w.troubles.map((t) => t.kind)
      expect(kinds).toEqual(expect.arrayContaining(['powercut', 'baraat', 'cricket']))
      for (const t of w.troubles) { expect(t.at).toBeGreaterThan(4); expect(t.at).toBeLessThan(TUNING.runLength - 20) }
    }
  })

  it('keep a power cut to its own part of the city and pay double there', () => {
    const w = new World(city, 'dark'), cut = w.troubles.find((t) => t.kind === 'powercut')!
    while (w.time < cut.at + 1) w.step(idle())
    const inside = city.places.find((p) => p.sector === cut.sector)!, outside = city.places.find((p) => p.sector !== cut.sector)!
    expect(w.dark(inside)).toBe(true)
    expect(w.dark(outside)).toBe(false)
    const offer = { id: 0, kind: 'plain' as const, from: 0, good: '', fare: 100, tone: 0, until: Infinity }
    const rain = w.raining ? TUNING.pay.rain : 1
    expect(w.payFor({ ...offer, to: inside.id }, 1).pay).toBeCloseTo(200 * rain)
    expect(w.payFor({ ...offer, to: outside.id }, 1).pay).toBeCloseTo(100 * rain)
    expect(cut.sector).toBeLessThan(SECTORS.length)
  })

  it('shut the gates before the train is there, and open them after it', () => {
    const t = { kind: 'train' as const, at: 10, until: 40, dir: 1 as const }, z = 22
    let shutAt = 0, there = 0, opened = 0
    for (let time = 10; time < 45; time += 0.05) {
      const g = gateAt(t, time, z), b = trainBox(t, time), on = b.z0 < z + 7 && b.z1 > z - 7
      if (g === 'shut' && !shutAt) shutAt = time
      if (on && !there) there = time
      if (on) expect(g).toBe('shut')
      if (there && !on && g === 'up' && !opened) opened = time
    }
    expect(shutAt).toBeGreaterThan(0)
    expect(there - shutAt).toBeGreaterThan(1)
    expect(opened - there).toBeLessThan((TRAIN.length + 14) / TRAIN.speed + 1)
  })

  it('walk the wedding along a street that no car drives into', () => {
    for (let i = 0; i < 5; i++) {
      const w = new World(city, `wedding-${i}`), b = w.troubles.find((t) => t.kind === 'baraat')!
      let inside = 0
      while (w.time < Math.min(b.until, TUNING.runLength - 1)) {
        w.step(idle())
        if (w.time < b.at + 12) continue
        const c = baraatAt(b, w.time)
        // Cars that were already beside the crowd when it set off may still be leaving.
        for (const o of w.traffic.cars) if (Math.abs(o.x - c.x) < (b.axis === 'h' ? BARAAT.long : BARAAT.wide) - 3 && Math.abs(o.z - c.z) < (b.axis === 'h' ? BARAAT.wide : BARAAT.long) - 3) inside++
      }
      expect(inside / 60, `seconds of cars in the crowd, seed ${i}`).toBeLessThan(6)
    }
  })

  it('leave the rails clear for the streets that stop at them', () => {
    expect(RAIL.x).toBeGreaterThan(XS[4]); expect(RAIL.x).toBeLessThan(XS[5])
  })
})
