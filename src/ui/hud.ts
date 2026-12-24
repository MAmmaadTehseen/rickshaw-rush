import { describe as describeTrouble } from '../sim/troubles'
import type { City } from '../sim/city'
import { TUNING } from '../sim/tuning'
import type { World } from '../sim/world'
import { TROUBLE_COLOUR } from './map'
import { clock, el, money, say } from './dom'

export interface LoadChip { colour: string; good: string; to: string; fare: number; chosen: boolean; care: number }

/** Everything on top of the city during a run. */
export class Hud {
  readonly map = el('canvas', { class: 'map', width: 380, height: 380 })
  private readonly score = el('b', { class: 'score' }, '0')
  private readonly times = el('span', { class: 'times' }, '×1')
  private readonly hold = el('i')
  private readonly chain = el('div', { class: 'chain' }, this.times, el('div', { class: 'bar' }, this.hold))
  private readonly time = el('b', {}, '3:00')
  private readonly meter = el('div', { class: 'meter' }, el('small', {}, 'METER'), this.time)
  private readonly rival = el('div', { class: 'rival' })
  private readonly boost = el('i')
  private readonly boostBar = el('div', { class: 'boost' }, el('span', {}, 'BOOST'), el('div', { class: 'bar' }, this.boost))
  private readonly load = el('div', { class: 'load' })
  private readonly troubles = el('div', { class: 'troubles' })
  private readonly banner = el('div', { class: 'banner' })
  private readonly hint = el('div', { class: 'hint' })
  private loadKey = ''
  private troubleKey = ''
  private bannerLeft = 0
  private shown = 0

  constructor(private readonly root: HTMLElement, private readonly pops: HTMLElement, public city: City, onPause: () => void) {
    root.append(
      el('div', { class: 'tl' }, this.score, this.chain), el('div', { class: 'tc' }, this.meter, this.banner), el('div', { class: 'tr' }, el('button', { class: 'halt', 'aria-label': 'Pause', onclick: onPause }, el('i'), el('i')), this.rival, this.troubles),
      el('div', { class: 'bl' }, this.map), el('div', { class: 'bc' }, this.hint, this.load), el('div', { class: 'br' }, this.boostBar),
    )
  }

  set visible(on: boolean) { this.root.hidden = !on; if (!on) this.pops.replaceChildren() }
  reset() { this.shown = 0; this.bannerLeft = 0; this.banner.className = 'banner'; this.loadKey = this.troubleKey = '-'; this.tip('') }

  update(w: World, dt: number, chips: LoadChip[], rival: { name: string; score: number; colour: string } | null) {
    this.shown += (w.score - this.shown) * Math.min(1, dt * 9); if (Math.abs(w.score - this.shown) < 1) this.shown = w.score
    say(this.score, money(this.shown)); say(this.times, `×${w.chain}`)
    this.chain.classList.toggle('on', w.chain > 1); this.chain.classList.toggle('low', w.chain > 1 && w.meter < 0.3); this.hold.style.transform = `scaleX(${w.chain > 1 ? w.meter : 0})`
    const over = w.phase === 'overtime'
    say(this.time, over ? `+${Math.ceil(w.overtimeLeft)}` : clock(w.left)); this.meter.classList.toggle('late', over || w.left < 15); say(this.meter.firstElementChild as HTMLElement, over ? 'LAST DROPS' : 'METER')
    this.boost.style.transform = `scaleX(${w.player.boost})`; this.boostBar.classList.toggle('full', w.player.boost > 0.97)
    if (rival) { this.rival.hidden = false; const ahead = w.score - rival.score; say(this.rival, `${rival.name} ${money(rival.score)}`); this.rival.style.setProperty('--c', rival.colour); this.rival.classList.toggle('ahead', ahead >= 0) } else this.rival.hidden = true

    const key = chips.map((c) => `${c.colour}${c.to}${c.chosen}${c.fare}${Math.round(c.care * 10)}`).join()
    if (key !== this.loadKey) {
      this.loadKey = key
      this.load.replaceChildren(...chips.map((c) => el('div', { class: `chip${c.chosen ? ' chosen' : ''}`, style: `--c:${c.colour}` }, el('b', {}, c.to), el('span', {}, `Rs ${money(c.fare)}${c.care < 0.95 ? ` (${Math.round(50 + c.care * 50)}%)` : ''} · ${c.good}`))),
        ...Array.from({ length: Math.max(0, TUNING.room - chips.length) }, () => el('div', { class: 'chip empty' })))
    }
    const active = w.active, tkey = active.map((t) => t.kind + Math.ceil(t.until - w.time)).join()
    if (tkey !== this.troubleKey) { this.troubleKey = tkey; this.troubles.replaceChildren(...active.map((t) => { const d = describeTrouble(this.city, t); return el('div', { class: 'trouble', style: `--c:${TROUBLE_COLOUR[t.kind]}` }, el('b', {}, d.title), el('span', {}, `${t.kind === 'rain' || t.kind === 'train' ? '' : `${d.where} · `}${Math.ceil(t.until - w.time)}s`)) })) }
    if (this.bannerLeft > 0 && (this.bannerLeft -= dt) <= 0) this.banner.className = 'banner'
  }

  announce(title: string, text: string, colour: string, seconds = 4.2) {
    this.banner.replaceChildren(el('b', {}, title), el('span', {}, text)); this.banner.style.setProperty('--c', colour); this.banner.className = 'banner on'; this.bannerLeft = seconds
  }
  tip(text: string) { if (this.hint.dataset.text === text) return; this.hint.dataset.text = text; this.hint.replaceChildren(...text.split(/(\[[^\]]+\])/).map((t) => (t.startsWith('[') ? el('kbd', {}, t.slice(1, -1)) : t))); this.hint.classList.toggle('on', !!text) }

  /** A few words that rise from where something happened. */
  pop(p: { x: number; y: number }, text: string, kind: string, small = '') {
    if (this.pops.childElementCount > 9) this.pops.firstElementChild?.remove()
    const e = el('div', { class: `pop ${kind}`, style: `left:${p.x}px;top:${p.y}px` }, text, small && el('small', {}, small)); e.addEventListener('animationend', () => e.remove()); this.pops.append(e)
  }
}
