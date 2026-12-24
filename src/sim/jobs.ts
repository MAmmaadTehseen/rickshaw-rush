import { type City, type Place } from './city'
import { type Vec, dist } from './math'
import { findRoute } from './nav'
import type { Rng } from './rng'
import { TUNING as T } from './tuning'

/** Where something goes: a place in the city, or the wedding procession wherever it is. */
export type Goal = number | 'wedding'
export type OfferKind = 'plain' | 'express' | 'candles' | 'wedding' | 'drinks'
export interface Offer { id: number; kind: OfferKind; from: number; to: Goal; good: string; fare: number; /** Colour, 0 to 1. */ tone: number; /** Withdrawn at this time. */ until: number }
export interface Parcel extends Offer { /** 1 as new; knocks take it down. */ care: number }

const PAY: Record<OfferKind, number> = { plain: 1, express: 2, candles: 1, wedding: 2.5, drinks: 1.5 }

/** Keeps the city supplied with things to carry. */
export class Jobs {
  readonly offers: Offer[] = []
  private nextId = 1
  private wait = 0

  constructor(private readonly city: City, private readonly rng: Rng) {}

  place(id: number): Place { return this.city.places[id] }

  /** The first offer of a run: right ahead, and a short trip. */
  first(from: number) { this.add('plain', from, (d) => d > 70 && d < 150) }

  step(dt: number, time: number, player: Vec, carried: readonly Parcel[]) {
    for (let i = this.offers.length - 1; i >= 0; i--) if (time > this.offers[i].until) this.offers.splice(i, 1)
    this.wait -= dt
    if (this.wait > 0 || this.offers.filter((o) => o.kind === 'plain').length >= T.offers) return
    this.wait = 0.8
    const busy = new Set([...this.offers.map((o) => o.from), ...carried.map((p) => p.to)])
    const free = this.city.places.filter((p) => !busy.has(p.id) && dist(p, player) > 35)
    // Towards the end the trips get shorter, so that there is always one more that can be made.
    const near = 75 + Math.max(0, T.runLength - time - 25) * 2
    if (free.length) this.add('plain', this.rng.pick(free).id, (d) => d > T.trip.from && d < Math.min(T.trip.to, near))
  }

  add(kind: OfferKind, from: number, far: (d: number) => boolean, options: { to?: number; sector?: number; good?: string; until?: number } = {}) {
    const a = this.place(from), inReach = this.city.places.filter((p) => p.id !== from && p.edge !== a.edge && (options.sector === undefined || p.sector === options.sector))
    const fits = inReach.filter((p) => far(dist(p, a)))
    const to = kind === 'wedding' ? 'wedding' : options.to ?? this.rng.pick(fits.length ? fits : inReach).id
    const length = to === 'wedding' ? 170 : findRoute(this.city, a, this.place(to)).length
    const fare = Math.round(((50 + length * 0.7) * PAY[kind]) / 5) * 5
    const offer: Offer = { id: this.nextId++, kind, from, to, fare, good: options.good ?? this.rng.pick(a.goods), tone: this.rng.next(), until: options.until ?? Infinity }
    this.offers.push(offer)
    return offer
  }

  take(o: Offer): Parcel { this.offers.splice(this.offers.indexOf(o), 1); this.wait = 1.5; return { ...o, care: 1 } }
}
