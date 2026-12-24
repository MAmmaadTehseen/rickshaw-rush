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
  { id: 'slide', when: (w) => w.stats.deliveries > 1 && w.player.speed > 9, done: (w) => w.player.slideTime > 0.5, say: { keys: 'Hold [Space] in a bend to slide. Sliding fills the boost', pad: 'Hold [RB] in a bend to slide. Sliding fills the boost', touch: 'Hold Slide in a bend. Sliding fills the boost' } },
  { id: 'boost', when: (w) => w.stats.deliveries > 1 && w.player.boost > 0.5, done: (w) => w.player.boosting, say: { keys: '[Shift] to boost', pad: '[LB] to boost', touch: 'Tap and hold Boost' } },
  { id: 'horn', when: (w) => w.stats.deliveries > 2, done: () => false, say: { keys: '[E] blows the horn: cars ahead keep to the side', pad: 'Press the left stick to blow the horn: cars ahead keep to the side', touch: 'The horn makes cars ahead keep to the side' } },
]

export class Coach {
  private horned = 0
  constructor(private readonly learnt: string[], private readonly save: () => void) {}
  update(w: World, horn: boolean, dt: number, device: Device): string {
    for (const l of LESSONS) {
      if (this.learnt.includes(l.id)) continue
      if (l.id === 'horn' && l.when(w)) this.horned += dt
      if (l.done(w) || (l.id === 'horn' && (horn || this.horned > 6))) { this.learnt.push(l.id); this.save(); continue }
      if (l.when(w)) return l.say[device]
      // The first lessons are in order; the later ones wait for their moment.
      if (l.id === 'drive' || l.id === 'pickup') return ''
    }
    return ''
  }
}
