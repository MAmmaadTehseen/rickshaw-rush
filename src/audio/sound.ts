import { clamp } from '../sim/math'
import { baraatAt } from '../sim/troubles'
import { trainNose } from '../sim/troubles'
import type { GameEvent, World } from '../sim/world'
import { Music } from './music'

/** Every sound of the game, made with oscillators and noise when it is needed. There are no sound files. */
export class Sound {
  private ctx: AudioContext | null = null
  private master!: GainNode
  /** What goes on all the time: engine, tyres, weather, radio. It makes room for a moment when something happens. */
  private bed!: GainNode
  /** What happens: pick-ups, drops, knocks. */
  private hits!: GainNode
  private tune!: GainNode
  private muffle!: BiquadFilterNode
  private street!: GainNode
  private noise!: AudioBuffer
  private music: Music | null = null
  private engine!: { osc: OscillatorNode; sub: OscillatorNode; pop: OscillatorNode; gain: GainNode; tone: BiquadFilterNode }
  private tyres!: GainNode
  private rain!: GainNode
  private rails!: GainNode
  private horn!: GainNode
  private wind!: GainNode
  private bell = 0
  private volume = 0.7
  private musicVolume = 0.6

  /** Browsers allow sound only after a key or a touch. */
  wake() {
    if (this.ctx) { if (this.ctx.state === 'suspended') void this.ctx.resume(); return }
    const c = (this.ctx = new AudioContext()), squash = c.createDynamicsCompressor()
    this.master = c.createGain(); this.master.connect(squash).connect(c.destination)
    this.bed = c.createGain(); this.bed.connect(this.master); this.hits = c.createGain(); this.hits.gain.value = 2; this.hits.connect(this.master)
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    this.muffle = c.createBiquadFilter(); this.muffle.type = 'lowpass'; this.muffle.frequency.value = 9000
    this.tune = c.createGain(); this.muffle.connect(this.tune).connect(this.bed); this.street = c.createGain(); this.street.gain.value = 0.8; this.street.connect(this.bed)
    // A small two-stroke: a buzz that is chopped by a slower pulse.
    const osc = c.createOscillator(), sub = c.createOscillator(), pop = c.createOscillator(), chop = c.createGain(), depth = c.createGain(), tone = c.createBiquadFilter(), gain = c.createGain()
    osc.type = 'sawtooth'; sub.type = 'square'; pop.type = 'square'; chop.gain.value = 0.55; depth.gain.value = 0.45; pop.connect(depth).connect(chop.gain); tone.type = 'lowpass'; tone.Q.value = 3; gain.gain.value = 0
    osc.connect(chop); sub.connect(chop); chop.connect(tone).connect(gain).connect(this.bed); for (const o of [osc, sub, pop]) o.start()
    this.engine = { osc, sub, pop, gain, tone }
    this.tyres = this.steady('bandpass', 1900, 5); this.rain = this.steady('highpass', 2600, 0.4); this.rails = this.steady('lowpass', 170, 1); this.wind = this.steady('bandpass', 620, 0.7)
    this.horn = c.createGain(); this.horn.gain.value = 0; this.horn.connect(this.master)
    for (const f of [392, 494]) { const o = c.createOscillator(), b = c.createBiquadFilter(); o.type = 'square'; o.frequency.value = f; b.type = 'bandpass'; b.frequency.value = 1100; b.Q.value = 0.8; o.connect(b).connect(this.horn); o.start() }
    this.level(this.volume, this.musicVolume)
  }

  level(volume: number, music: number) {
    this.volume = volume; this.musicVolume = music
    if (this.ctx) { this.master.gain.setTargetAtTime(volume, this.ctx.currentTime, 0.05); this.tune.gain.setTargetAtTime(music * 0.8, this.ctx.currentTime, 0.05) }
  }

  begin(seed: string) { if (this.ctx) this.music = new Music(this.ctx, this.muffle, this.street, this.noise, seed) }

  /** Once per frame. `on` is false while paused or in a menu: then only the music goes on. */
  update(w: World, on: boolean, horn: boolean, dt: number) {
    const c = this.ctx
    if (!c) return
    const t = c.currentTime, p = w.player, v = Math.abs(p.speed), set = (a: AudioParam, to: number, k = 0.06) => a.setTargetAtTime(to, t, k)
    const f = 38 + v * 4.6 + (p.boosting ? 32 : 0)
    set(this.engine.osc.frequency, f * 2); set(this.engine.sub.frequency, f); set(this.engine.pop.frequency, f / 2); set(this.engine.tone.frequency, 320 + v * 48 + (p.boosting ? 900 : 0)); set(this.engine.gain.gain, on ? 0.046 + v * 0.0012 : 0)
    set(this.tyres.gain, on && v > 4 && (p.slide || Math.abs(p.side) > 2.4) ? 0.2 * (w.raining ? 0.4 : 1) : 0, 0.04)
    set(this.rain.gain, on && w.raining ? 0.06 : 0, 0.6); set(this.horn.gain, on && horn ? 0.12 : 0, 0.012); set(this.wind.gain, on ? clamp((v - 14) / 12, 0, 1) * 0.1 : 0, 0.2)

    let rail = 0, band = 0
    for (const a of w.active) {
      if (a.kind === 'train') { const d = Math.hypot(p.x - w.city.plan.rail.x, Math.max(0, Math.abs(p.z - trainNose(w.city, a, w.time)) - 40)); rail = clamp(1.1 - d / 95, 0, 1); this.bell -= dt; if (on && this.bell < 0 && d < 150) { this.bell = 0.5; this.ping(880, 0.05 * (0.4 + rail), 0.25) } }
      if (a.kind === 'baraat') { const b = baraatAt(a, w.time); band = clamp(1 - Math.hypot(b.x - p.x, b.z - p.z) / 90, 0, 1) ** 1.4 }
    }
    set(this.rails.gain, on ? rail * 0.9 : 0, 0.2)
    if (this.music) { this.music.heat = clamp((w.chain - 1) / 5, 0, 1); this.music.band = on ? band : 0; this.music.update(true) }
    // The radio loses its signal where the power is out.
    set(this.muffle.frequency, w.dark(p) ? 480 : on ? 9000 : 1400, 0.15)
  }

  react(e: GameEvent) {
    if (!this.ctx) return
    if (e.type === 'deliver' || e.type === 'catch' || e.type === 'dance') this.duck(0.35, 0.45)
    if (e.type === 'crash' || e.type === 'chainLow' || e.type === 'chainLost' || e.type === 'pickup') this.duck(0.6, 0.2)
    if (e.type === 'pickup') { this.ping(660, 0.16, 0.12); this.ping(990, 0.16, 0.2, 0.07) }
    if (e.type === 'full') this.ping(190, 0.14, 0.2)
    if (e.type === 'deliver') { const up = 2 ** (Math.min(8, e.chain) / 12); [523, 659, 784, 1047].forEach((f, i) => this.ping(f * up, 0.17, 0.32, i * 0.065)); this.puff(6000, 0.12, 0.25, 0.05) }
    if (e.type === 'crash') { this.puff(260, 0.5 * clamp(e.power / 14, 0.35, 1), 0.28); this.puff(1800, 0.2, 0.16) }
    if (e.type === 'bump') this.puff(420, 0.18, 0.12)
    if (e.type === 'nearMiss') this.sweep(500, 1500, 0.07, 0.14)
    if (e.type === 'green') { this.ping(880, 0.07, 0.1); this.ping(880 * 2 ** (Math.min(7, e.streak) / 12), 0.07, 0.14, 0.05) }
    if (e.type === 'catch') { this.puff(500, 0.25, 0.06); [784, 988, 1175].forEach((f, i) => this.ping(f, 0.15, 0.22, 0.05 + i * 0.08)); this.cheer(0.16) }
    if (e.type === 'hit') { this.puff(1500, 0.35, 0.05); this.ping(1320, 0.12, 0.12) }
    if (e.type === 'field') this.ping(784, 0.12, 0.15)
    if (e.type === 'stumps') { this.puff(900, 0.3, 0.08); this.sweep(420, 180, 0.12, 0.35) }
    if (e.type === 'dance') { [523, 659, 784, 1047, 1319].forEach((f, i) => this.ping(f, 0.15, 0.4, i * 0.09)); this.cheer(0.25) }
    if (e.type === 'chainLow') { this.ping(370, 0.13, 0.12); this.ping(370, 0.13, 0.16, 0.16) }
    if (e.type === 'second') this.ping(e.left > 3 ? 620 : 830, 0.1, 0.09)
    if (e.type === 'chainLost') this.sweep(420, 150, 0.14, 0.4)
    if (e.type === 'overtime') [440, 440, 440].forEach((f, i) => this.ping(f, 0.2, 0.15, i * 0.2))
    if (e.type === 'end') [784, 659, 523, 392].forEach((f, i) => this.ping(f, 0.16, 0.5, i * 0.14))
    if (e.type === 'trouble') {
      if (e.trouble.kind === 'powercut') { if (e.on) { this.puff(110, 0.7, 0.5); this.sweep(240, 40, 0.3, 0.9) } else this.sweep(60, 420, 0.16, 0.5) }
      else if (e.on && e.trouble.kind === 'train') for (const [f, d] of [[311, 0], [370, 0], [311, 0.6], [370, 0.6]]) this.toot(f, 0.1, d ? 0.9 : 0.4, d)
      else if (e.on && e.trouble.kind === 'rain') this.puff(80, 0.8, 1.6)
      else if (e.on) { this.ping(587, 0.1, 0.2); this.ping(740, 0.1, 0.3, 0.12) }
    }
  }
  /** Turns the bed down for a moment, and lets it come back. */
  private duck(to: number, hold: number) { const t = this.ctx!.currentTime, g = this.bed.gain; g.cancelScheduledValues(t); g.setTargetAtTime(to, t, 0.02); g.setTargetAtTime(1, t + hold, 0.25) }
  tick(last: boolean) { if (this.ctx) this.ping(last ? 1047 : 523, 0.16, last ? 0.4 : 0.14) }

  private steady(type: BiquadFilterType, f: number, q: number) { const c = this.ctx!, s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; s.loop = true; b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.value = 0; s.connect(b).connect(g).connect(this.bed); s.start(); return g }
  private fade(loud: number, len: number, t: number) { const g = this.ctx!.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(loud, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + len); g.connect(this.hits); return g }
  private ping(f: number, loud: number, len: number, wait = 0) { const t = this.ctx!.currentTime + wait, g = this.fade(loud, len, t); for (const [k, a] of [[1, 1], [2.76, 0.25]]) { const o = this.ctx!.createOscillator(), v = this.ctx!.createGain(); o.type = 'triangle'; o.frequency.value = f * k; v.gain.value = a; o.connect(v).connect(g); o.start(t); o.stop(t + len) } }
  private puff(f: number, loud: number, len: number, wait = 0) { const c = this.ctx!, t = c.currentTime + wait, s = c.createBufferSource(), b = c.createBiquadFilter(); s.buffer = this.noise; b.type = f < 400 ? 'lowpass' : 'bandpass'; b.frequency.value = f; s.connect(b).connect(this.fade(loud, len, t)); s.start(t, Math.random()); s.stop(t + len) }
  private sweep(a: number, b: number, loud: number, len: number) { const c = this.ctx!, t = c.currentTime, o = c.createOscillator(); o.type = 'triangle'; o.frequency.setValueAtTime(a, t); o.frequency.exponentialRampToValueAtTime(b, t + len); o.connect(this.fade(loud, len, t)); o.start(t); o.stop(t + len) }
  private toot(f: number, loud: number, len: number, wait: number) { const c = this.ctx!, t = c.currentTime + wait, o = c.createOscillator(), b = c.createBiquadFilter(); o.type = 'sawtooth'; o.frequency.value = f; b.type = 'lowpass'; b.frequency.value = 1200; o.connect(b).connect(this.fade(loud, len, t)); o.start(t); o.stop(t + len) }
  private cheer(loud: number) { for (let i = 0; i < 7; i++) this.puff(700 + Math.random() * 1300, loud, 0.25 + Math.random() * 0.4, Math.random() * 0.25) }
}
