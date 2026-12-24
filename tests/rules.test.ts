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

  it('falls to half, not to nothing, when it runs out', () => {
    const w = new World(city, 'fall')
    for (let i = 0; i < 5; i++) drop(w, i % 4)
    const before = w.chain, lost: number[] = []
    for (let i = 0; i < 60 * 25 && !lost.length; i++) { w.step(idle()); for (const e of w.events) if (e.type === 'chainLost') lost.push(e.chain) }
    expect(before).toBe(6); expect(lost).toEqual([3])
  })
})
