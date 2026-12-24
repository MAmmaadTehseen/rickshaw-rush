import { describe, expect, it } from 'vitest'
import { Recorder, TRACK_RATE, trackAt } from '../src/rivals'
import { City } from '../src/sim/city'
import type { Parcel } from '../src/sim/jobs'
import { idle } from '../src/sim/rickshaw'
import { TUNING } from '../src/sim/tuning'
import { World } from '../src/sim/world'

const city = new City()
const parcel = (to: number): Parcel => ({ id: 900, kind: 'plain', from: 0, to, good: 'tea', fare: 100, tone: 0, until: Infinity, care: 1 })

describe('a drive written down', () => {
  it('can be read back at any time, also between two notes', () => {
    const r = new Recorder()
    for (let i = 0; i <= 60; i++) r.note(i / 60, { x: i, z: -i, yaw: 3.1 + i / 600 }, i * 10)
    const at = trackAt(r.points, 1.5 / TRACK_RATE)!
    expect(at.x).toBeCloseTo(18, 0); expect(at.z).toBeCloseTo(-18, 0); expect(at.score).toBe(120)
    expect(trackAt(r.points, 99)).toBeNull()
  })
})

describe('the chain', () => {
  const drop = (w: World, to: number) => { const p = city.places[to]; w.load.splice(0, w.load.length, parcel(to)); Object.assign(w.player, { x: p.x - p.nx * 3, z: p.z - p.nz * 3, vx: 0, vz: 0 }); w.step(idle()) }

  it('grows by one with each delivery, up to its limit', () => {
    const w = new World(city, 'grow')
    for (let i = 0; i < 10; i++) { drop(w, i % 4); expect(w.chain).toBe(Math.min(TUNING.chain.most, i + 2)) }
  })

  it('is on the price tags: a drop pays what its tag said', () => {
    const w = new World(city, 'tags')
    for (let i = 0; i < 4; i++) drop(w, i % 4)
    const p = city.places[5], q = parcel(5); w.load.push(q, { ...parcel(6), id: 901 })
    const said = Math.round(w.worth(q)), more = { ...parcel(7), id: 902 }
    expect(w.worth(more)).toBeGreaterThan(w.worth(q))
    Object.assign(w.player, { x: p.x - p.nx * 3, z: p.z - p.nz * 3, vx: 0, vz: 0 }); w.step(idle())
    expect(w.events.flatMap((e) => (e.type === 'deliver' ? [e.pay] : []))).toEqual([said])
  })

  it('warns once before it runs out, and the meter counts its last ten seconds', () => {
    const w = new World(city, 'warn'), seen: string[] = []
    drop(w, 0); w.jobs.offers.length = 0
    for (let i = 0; i < 60 * 30; i++) { w.step(idle()); for (const e of w.events) if (e.type === 'chainLow' || e.type === 'chainLost') seen.push(e.type) }
    expect(seen).toEqual(['chainLow', 'chainLost']); expect(w.stats.chainsLost).toBe(1)
    const last: number[] = []; w.time = TUNING.runLength - 12
    for (let i = 0; i < 60 * 13; i++) { w.step(idle()); for (const e of w.events) if (e.type === 'second') last.push(e.left) }
    expect(last).toEqual([10, 9, 8, 7, 6, 5, 4, 3, 2, 1])
  })

  it('falls to half, not to nothing, when it runs out', () => {
    const w = new World(city, 'fall')
    for (let i = 0; i < 5; i++) drop(w, i % 4)
    const before = w.chain, lost: number[] = []
    for (let i = 0; i < 60 * 25 && !lost.length; i++) { w.step(idle()); for (const e of w.events) if (e.type === 'chainLost') lost.push(e.chain) }
    expect(before).toBe(6); expect(lost).toEqual([3])
  })
})
