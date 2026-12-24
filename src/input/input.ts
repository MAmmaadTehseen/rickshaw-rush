import { type Controls, idle } from '../sim/rickshaw'
import { clamp } from '../sim/math'

export type Action = 'pause' | 'restart' | 'target' | 'mute' | 'confirm' | 'fresh'
export type Device = 'keys' | 'pad' | 'touch'
const KEYS: Record<string, Action> = { KeyP: 'pause', Escape: 'pause', KeyR: 'restart', KeyQ: 'target', KeyM: 'mute', Enter: 'confirm', NumpadEnter: 'confirm', KeyN: 'fresh' }
/** Standard gamepad buttons. */
const PAD: [number, Action][] = [[9, 'pause'], [8, 'restart'], [3, 'target'], [0, 'confirm']]

/** Keyboard, gamepad and touch, all turned into the same few numbers. The shape of this is adapted from the author's own earlier project. */
export class Input {
  readonly state: Controls = idle()
  /** What the player used last, so that hints name the right buttons. */
  device: Device = matchMedia('(pointer: coarse)').matches ? 'touch' : 'keys'
  /** A run is going on: keys belong to the game and not to the page. */
  driving = false
  private readonly keys = new Set<string>()
  private pads: boolean[] = []
  private readonly touch = { steer: 0, brake: false, drift: false, boost: false, horn: false }
  private stick: { id: number; x: number } | null = null

  constructor(private readonly act: (a: Action) => void) {
    addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (this.driving && /^(Arrow|Space|Tab)/.test(e.code)) e.preventDefault()
      // Somebody still holding the slide when the results come up has not pressed the button there.
      if (e.repeat && !this.driving && e.code === 'Space') { e.preventDefault(); return }
      this.device = 'keys'; this.keys.add(e.code)
      // Enter on a button is that button's own.
      if (e.repeat || !KEYS[e.code] || (e.code.endsWith('Enter') && e.target instanceof HTMLElement && e.target.closest('button, a, input'))) return
      this.act(KEYS[e.code])
    })
    addEventListener('keyup', (e) => this.keys.delete(e.code))
    addEventListener('blur', () => this.keys.clear())
  }

  /** The left half steers by dragging, the buttons on the right do the rest. Gas is always on. */
  attachTouch(pad: HTMLElement, knob: HTMLElement, buttons: Record<'brake' | 'drift' | 'boost' | 'horn', HTMLElement>) {
    pad.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') return; this.device = 'touch'; this.stick = { id: e.pointerId, x: e.clientX }; pad.setPointerCapture(e.pointerId); knob.style.left = `${e.clientX}px`; knob.style.top = `${e.clientY}px`; knob.hidden = false })
    pad.addEventListener('pointermove', (e) => { if (this.stick?.id !== e.pointerId) return; const d = clamp((e.clientX - this.stick.x) / 58, -1, 1); this.touch.steer = -Math.sign(d) * Math.abs(d) ** 1.3; knob.style.setProperty('--x', `${d * 34}px`) })
    for (const k of ['pointerup', 'pointercancel'] as const) pad.addEventListener(k, (e) => { if (this.stick?.id === e.pointerId) { this.stick = null; this.touch.steer = 0; knob.style.setProperty('--x', '0px'); knob.hidden = true } })
    for (const [name, b] of Object.entries(buttons) as ['brake', HTMLElement][]) {
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); this.device = 'touch'; this.touch[name] = true; b.setPointerCapture(e.pointerId) })
      for (const k of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) b.addEventListener(k, () => { this.touch[name] = false })
    }
  }

  /** Read once per frame. */
  read(): Controls {
    const on = (...codes: string[]) => codes.some((c) => this.keys.has(c)), s = this.state, t = this.touch
    s.gas = on('KeyW', 'ArrowUp') ? 1 : 0; s.brake = on('KeyS', 'ArrowDown') || t.brake ? 1 : 0
    s.steer = (on('KeyA', 'ArrowLeft') ? 1 : 0) - (on('KeyD', 'ArrowRight') ? 1 : 0) || t.steer
    s.drift = on('Space') || t.drift; s.boost = on('ShiftLeft', 'ShiftRight') || t.boost; s.horn = on('KeyE', 'KeyH') || t.horn
    if (this.device === 'touch' && !s.brake) s.gas = 1
    this.readPad(s)
    return s
  }

  private readPad(s: Controls) {
    const g = navigator.getGamepads?.().find((p) => p?.connected)
    if (!g) return
    const b = (i: number) => g.buttons[i]?.pressed ?? false, x = g.axes[0] ?? 0, dead = Math.abs(x) < 0.14 ? 0 : (x - Math.sign(x) * 0.14) / 0.86
    if (dead || g.buttons.some((k) => k.pressed)) this.device = 'pad'
    s.steer ||= -dead || (b(14) ? 1 : 0) - (b(15) ? 1 : 0)
    s.gas = Math.max(s.gas, g.buttons[7]?.value ?? 0, this.driving && b(0) ? 1 : 0); s.brake = Math.max(s.brake, g.buttons[6]?.value ?? 0)
    s.drift ||= b(5) || b(1); s.boost ||= b(4) || b(2); s.horn ||= b(10) || b(12)
    for (const [i, a] of PAD) if (b(i) && !this.pads[i] && !(this.driving && a === 'confirm')) this.act(a)
    this.pads = g.buttons.map((k) => k.pressed)
  }
}
