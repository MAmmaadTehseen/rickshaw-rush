import type { Device } from '../input/input'
import type { World } from '../sim/world'

interface Lesson { id: string; when(w: World): boolean; done(w: World): boolean; say: Record<Device, string> }
const all = (text: string): Record<Device, string> => ({ keys: text, pad: text, touch: text })

/** One short line at a time, shown while it is useful and never again once the player has done it. */
const LESSONS: Lesson[] = [
  { id: 'drive', when: () => true, done: (w) => w.stats.metres > 14, say: { keys: '[W] to go, [A] [D] to steer', pad: '[RT] to go, left stick to steer', touch: 'Drag on the left to steer' } },
  { id: 'pickup', when: (w) => w.load.length === 0, done: (w) => w.stats.deliveries > 0 || w.load.length > 0, say: all('Drive through the glowing ring to pick up') },
  { id: 'deliver', when: (w) => w.load.length > 0, done: (w) => w.stats.deliveries > 0, say: all('Follow the arrows on the road to drop it off') },
  { id: 'chain', when: (w) => w.chain > 1, done: (w) => w.stats.deliveries > 1, say: all('Deliver again before the bar under your score runs out') },
  { id: 'boost', when: (w) => w.stats.deliveries > 0 && w.player.boost > 0.3, done: (w) => w.player.boosting, say: { keys: 'Hold [Shift] on a straight to boost', pad: 'Hold [LB] on a straight to boost', touch: 'Hold Boost on a straight' } },
  { id: 'stack', when: (w) => w.stats.deliveries > 1 && w.load.length === 1, done: (w) => w.load.length > 1, say: all('Pick up another on the way: more on the roof, more for every drop') },
  { id: 'slide', when: (w) => w.stats.deliveries > 1 && w.player.speed > 9, done: (w) => w.player.slideTime > 0.5, say: { keys: 'Hold [Space] in a bend to slide. Sliding fills the boost', pad: 'Hold [RB] in a bend to slide. Sliding fills the boost', touch: 'Hold Slide in a bend. Sliding fills the boost' } },
  { id: 'switch', when: (w) => w.load.length > 1, done: () => false, say: { keys: '[Q] changes which goal the arrows lead to', pad: '[Y] changes which goal the arrows lead to', touch: 'A full rack pays more for every drop' } },
  { id: 'cricket', when: (w) => !!w.ball && !w.ball.done && w.time < w.ball.lands, done: (w) => w.stats.catches > 0, say: all('Be in the yellow ring when the ball comes down') },
  { id: 'horn', when: (w) => w.stats.deliveries > 2, done: () => false, say: { keys: '[E] blows the horn: cars ahead keep to the side', pad: 'Press the left stick to blow the horn: cars ahead keep to the side', touch: 'The horn makes cars ahead keep to the side' } },
]

/** Seconds that one of the later hints stays up. Those that only inform are done with after that; the others come back in the next run. */
const LONG = 8
const INFORMS = ['switch', 'horn']

export class Coach {
  private readonly shown = new Map<string, number>()
  constructor(private readonly learnt: string[], private readonly save: () => void) {}
  /** A new run: hints that were passed over may be shown again. */
  begin() { this.shown.clear() }

  update(w: World, horn: boolean, dt: number, device: Device): string {
    for (const l of LESSONS) {
      if (this.learnt.includes(l.id)) continue
      const time = this.shown.get(l.id) ?? 0, first = l.id === 'drive' || l.id === 'pickup' || l.id === 'deliver'
      if (l.done(w) || (l.id === 'horn' && horn) || (INFORMS.includes(l.id) && time > LONG)) { this.learnt.push(l.id); this.save(); continue }
      if (l.when(w) && (first || time < LONG)) { this.shown.set(l.id, time + dt); return l.say[device] }
      // The first lessons are in order; the later ones wait for their moment.
      if (first) return ''
    }
    return ''
  }
}
