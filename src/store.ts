import type { Track } from './rivals'

/** What is kept between visits, in this browser only. */
interface Kept {
  volume: number; music: number; calm: boolean; ghost: boolean
  /** Things the player has already done, so they are not explained again. */
  learnt: string[]
  best: number; runs: number
  /** Best drive in each of the last few cities. */
  cities: Record<string, Track>
}
/** The number goes up when old drives no longer fit the streets. */
const KEY = 'rickshaw-rush-2', CITIES = 6

export class Store {
  readonly now: Kept = { volume: 0.7, music: 0.6, calm: matchMedia('(prefers-reduced-motion: reduce)').matches, ghost: true, learnt: [], best: 0, runs: 0, cities: {} }

  constructor() {
    try { Object.assign(this.now, JSON.parse(localStorage.getItem(KEY) ?? '{}')) } catch { /* A private window, or something else wrote here. */ }
  }
  save() { try { localStorage.setItem(KEY, JSON.stringify(this.now)) } catch { /* Full or not allowed: the game goes on without. */ } }

  /** Notes a finished run. Returns the best score in this city before it. */
  finish(seed: string, run: Track): number {
    const n = this.now, before = n.cities[seed]?.score ?? 0
    n.runs++; n.best = Math.max(n.best, run.score)
    if (run.score > before) { delete n.cities[seed]; n.cities[seed] = run }
    for (const old of Object.keys(n.cities).slice(0, -CITIES)) delete n.cities[old]
    this.save(); return before
  }
}
