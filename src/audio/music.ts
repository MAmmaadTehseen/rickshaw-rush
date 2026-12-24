import { Rng } from '../sim/rng'

/**
 * The tune on the rickshaw's radio, made up as it goes from the seed of the city: a plucked string over hand drums,
 * eight beats to the bar. It has more going on the longer the chain is.
 */
export class Music {
  /** 0 to 1: how full it plays. */
  heat = 0
  /** How close the wedding band is, 0 to 1. */
  band = 0
  private readonly rng: Rng
  private step = 0
  private next = 0
  private phrase: number[] = []
  private degree = 4

  constructor(private readonly ctx: AudioContext, private readonly radio: AudioNode, private readonly street: AudioNode, private readonly noise: AudioBuffer, seed: string) {
    this.rng = new Rng(`music ${seed}`); this.next = ctx.currentTime + 0.1
  }

  /** Called every frame; plans the next moment ahead. */
  update(playing: boolean) {
    const now = this.ctx.currentTime
    if (this.next < now - 0.5) this.next = now
    const sixteenth = 60 / (104 + this.heat * 16) / 4
    while (this.next < now + 0.12) { if (playing) this.play(this.step, this.next, sixteenth); this.step++; this.next += sixteenth }
  }

  private play(step: number, t: number, len: number) {
    const s = step % 16, bar = Math.floor(step / 16)
    if (s === 0 && bar % 2 === 0) this.compose(bar)
    const note = this.phrase[step % 32]
    if (note > -99) this.pluck(t, note, s % 8 === 0 ? 0.2 : 0.14)
    if (s === 0) this.pluck(t, bar % 4 === 3 ? -5 : -12, 0.2)
    // Low hand and high hand.
    if ([0, 6, 10].includes(s) || (this.heat > 0.5 && s === 14)) this.drum(this.radio, t, s === 0 ? 92 : 78, 0.42)
    if ([4, 12].includes(s) || (this.heat > 0.25 && [3, 7, 11, 15].includes(s))) this.slap(this.radio, t, s % 4 === 0 ? 0.2 : 0.09)
    if (this.heat > 0.45 && s % 2 === 0) this.shake(t, len, s % 4 === 2 ? 0.05 : 0.025)
    // The wedding band is out in the street, with a big drum and a brass call of its own.
    if (this.band > 0.03) {
      if ([0, 3, 6, 8, 11, 14].includes(s)) this.drum(this.street, t, s % 8 === 0 ? 70 : 100, 0.75 * this.band)
      if (s % 2 === 1 || s === 4) this.slap(this.street, t, 0.25 * this.band)
      const call = [7, 7, 9, 7, 5, 4, 5, 2, 4, 4, 5, 4, 2, 0, 2, 0][Math.floor(step / 2) % 16]; if (s % 2 === 0) this.brass(t, call, len * 1.8, 0.1 * this.band)
    }
  }

  /** Two bars: a walk over the scale that comes home at the end. */
  private compose(bar: number) {
    const scale = [0, 2, 4, 5, 7, 9, 10], r = this.rng
    this.phrase = Array.from({ length: 32 }, (_, i) => {
      if (i % 2 && !r.chance(0.18 + this.heat * 0.2)) return -99
      if (!r.chance(i % 4 === 0 ? 0.92 : 0.55)) return -99
      this.degree = i >= 28 ? (bar % 8 === 6 ? 0 : 4) : Math.max(-2, Math.min(9, this.degree + r.pick([-2, -1, -1, 1, 1, 2, 0])))
      const d = this.degree, o = Math.floor(d / 7)
      return scale[((d % 7) + 7) % 7] + o * 12
    })
  }

  private env(to: AudioNode, t: number, peak: number, fall: number) {
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + fall); g.connect(to); return g
  }
  private pluck(t: number, note: number, loud: number) {
    const f = 220 * 2 ** (note / 12), g = this.env(this.radio, t, loud, 0.42), b = this.ctx.createBiquadFilter()
    b.type = 'lowpass'; b.Q.value = 4; b.frequency.setValueAtTime(f * 9, t); b.frequency.exponentialRampToValueAtTime(f * 1.6, t + 0.2); b.connect(g)
    for (const [type, k] of [['sawtooth', 1], ['square', 1.004]] as const) { const o = this.ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f * k * 1.015, t); o.frequency.exponentialRampToValueAtTime(f * k, t + 0.03); o.connect(b); o.start(t); o.stop(t + 0.45) }
  }
  private brass(t: number, note: number, len: number, loud: number) {
    const o = this.ctx.createOscillator(), b = this.ctx.createBiquadFilter(), g = this.ctx.createGain(); o.type = 'sawtooth'; o.frequency.value = 440 * 2 ** (note / 12); b.type = 'bandpass'; b.frequency.value = 1300; b.Q.value = 1.4
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + 0.03); g.gain.setValueAtTime(loud, t + len * 0.7); g.gain.linearRampToValueAtTime(0, t + len); o.connect(b).connect(g).connect(this.street); o.start(t); o.stop(t + len)
  }
  private drum(to: AudioNode, t: number, f: number, loud: number) {
    const o = this.ctx.createOscillator(); o.frequency.setValueAtTime(f * 1.7, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.07); o.connect(this.env(to, t, loud, 0.26)); o.start(t); o.stop(t + 0.28)
  }
  private hiss(to: AudioNode, t: number, f: number, loud: number, fall: number) {
    const s = this.ctx.createBufferSource(), b = this.ctx.createBiquadFilter(); s.buffer = this.noise; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = 2.2; s.connect(b).connect(this.env(to, t, loud, fall)); s.start(t, Math.random()); s.stop(t + fall)
  }
  private slap(to: AudioNode, t: number, loud: number) { this.hiss(to, t, 1500, loud * 2.4, 0.07); const o = this.ctx.createOscillator(); o.type = 'triangle'; o.frequency.setValueAtTime(420, t); o.frequency.exponentialRampToValueAtTime(330, t + 0.05); o.connect(this.env(to, t, loud, 0.09)); o.start(t); o.stop(t + 0.1) }
  private shake(t: number, len: number, loud: number) { this.hiss(this.radio, t, 7000, loud * 2, len * 0.8) }
}
