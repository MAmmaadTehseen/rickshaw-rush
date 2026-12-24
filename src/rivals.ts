import type { SKILLS } from './sim/bot'
import { type Pose, wrap } from './sim/math'

export type RivalKey = keyof typeof SKILLS
/** Times a second that a drive is written down. */
export const TRACK_RATE = 5

/** A drive written down: x, z (decimetres), yaw (hundredths of a radian) and score, one after the other. */
export interface Track { points: number[]; score: number }
export interface Rival extends Track { key: RivalKey }
export const RIVALS: Record<RivalKey, { name: string; title: string; colour: string }> = {
  learner: { name: 'Chunnu', title: 'Learner', colour: '#d08a4e' },
  regular: { name: 'Rani', title: 'Regular', colour: '#c9d3dc' },
  ustad: { name: 'Ustad Bulbul', title: 'Ustad', colour: '#ffc93c' },
}

export class Recorder {
  readonly points: number[] = []
  private next = 0
  note(time: number, p: Pose, score: number) {
    if (time < this.next) return
    this.next += 1 / TRACK_RATE
    this.points.push(Math.round(p.x * 10), Math.round(p.z * 10), Math.round(p.yaw * 100), score)
  }
}

/** Where a written down drive was at a time, or null after its end. */
export function trackAt(points: number[], time: number): (Pose & { score: number }) | null {
  const s = Math.max(0, time * TRACK_RATE), i = Math.floor(s) * 4, k = s % 1
  if (i + 7 >= points.length) return null
  const mix = (o: number) => points[i + o] + (points[i + 4 + o] - points[i + o]) * k, yaw = points[i + 2] / 100
  return { x: mix(0) / 10, z: mix(1) / 10, yaw: yaw + wrap(points[i + 6] / 100 - yaw) * k, score: points[i + 3] }
}

/** Lets the three scripted drivers play this very seed in the background, so that every city has fair scores to beat. */
export class Rivals {
  private worker: Worker | null = null
  readonly found = new Map<RivalKey, Rival>()
  private seed = ''

  start(seed: string) {
    if (seed === this.seed) return
    this.worker?.terminate(); this.found.clear(); this.seed = seed
    this.worker = new Worker(new URL('./rivals.worker.ts', import.meta.url), { type: 'module' })
    this.worker.onmessage = (e: MessageEvent<Rival>) => { this.found.set(e.data.key, e.data) }
    this.worker.postMessage(seed)
  }

  /** In the order they are to be beaten. */
  get all(): Rival[] { return (Object.keys(RIVALS) as RivalKey[]).flatMap((k) => this.found.get(k) ?? []).sort((a, b) => a.score - b.score) }
}
