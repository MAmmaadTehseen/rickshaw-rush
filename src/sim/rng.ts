/** A small seeded random source (mulberry32). Everything that differs between two runs comes from here. */
export class Rng {
  private s: number

  constructor(seed: string | number) {
    this.s = typeof seed === 'number' ? seed >>> 0 : hash(seed)
  }

  next() {
    let t = (this.s = (this.s + 0x6d2b79f5) >>> 0)
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }

  range(lo: number, hi: number) { return lo + this.next() * (hi - lo) }
  int(lo: number, hi: number) { return Math.floor(this.range(lo, hi + 1)) }
  chance(p: number) { return this.next() < p }
  pick<T>(list: readonly T[]): T { return list[Math.floor(this.next() * list.length)] }

  shuffle<T>(list: readonly T[]): T[] {
    const out = [...list]
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]]
    }
    return out
  }

  /** An independent stream, so that drawing more numbers in one system never changes another. */
  fork(label: string) { return new Rng(hash(label) ^ this.s) }
}

/** FNV-1a. */
export function hash(text: string) {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193)
  return h >>> 0
}
