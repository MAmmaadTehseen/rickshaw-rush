import type { City } from '../sim/city'
import { DAYS } from '../sim/plan'
import { describe as describeTrouble } from '../sim/troubles'
import type { World } from '../sim/world'
import { RIVALS, type Rival } from '../rivals'
import type { Store } from '../store'
import { clock, el, money } from './dom'
import { type CityMap, TROUBLE_COLOUR } from './map'

export interface Challenge { seed: string; beat: number }
export interface Actions { play(): void; fresh(): void; today(): void; restart(): void; resume(): void; title(): void; changed(): void }

/** A picture of the sign over the title: the game's own lettering, painted like a shop board. */
const board = () => el('h1', { class: 'board' }, el('span', { class: 'r1' }, 'Rickshaw'), el('span', { class: 'r2' }, 'Rush'))

/** Runs the money up from nothing, as a meter would. */
function countUp(e: HTMLElement, to: number) {
  const from = performance.now(), tick = (now: number) => { const k = Math.min(1, Math.max(0, now - from) / 700); e.textContent = `Rs ${money(to * (1 - (1 - k) ** 3))}`; if (k < 1 && e.isConnected) requestAnimationFrame(tick) }
  requestAnimationFrame(tick)
}

/** The pages before, between and after runs. */
export class Screens {
  constructor(private readonly root: HTMLElement, public city: City, private readonly map: CityMap, private readonly store: Store, private readonly on: Actions) {}

  hide() { this.root.replaceChildren(); this.root.className = '' }
  private show(kind: string, ...kids: Node[]) { this.root.className = `on ${kind}`; this.root.replaceChildren(...kids); this.root.querySelector<HTMLElement>('[data-first]')?.focus({ preventScroll: true }) }

  /** What will go on in this city, so that a run can be planned. */
  private bulletin(w: World) {
    const picture = el('canvas', { width: 640, height: 516, class: 'whole', 'aria-hidden': 'true' }); this.map.whole(picture.getContext('2d')!, w.troubles)
    return el('section', { class: 'bulletin' }, el('h2', {}, 'What is going on today'), picture,
      el('ol', {}, ...w.troubles.map((t) => { const d = describeTrouble(this.city, t); return el('li', { style: `--c:${TROUBLE_COLOUR[t.kind]}` }, el('time', {}, clock(t.at)), el('div', {}, el('b', {}, d.title), el('span', {}, ` ${d.where}`), el('small', {}, d.tip))) })))
  }

  /** "Gulabi Pahiyapur before sunrise, with a mela", drawn from the plan. */
  private quarter(w: World) { const p = w.city.plan; return `${p.name} · ${DAYS[p.day]}` }

  title(w: World, label: string, challenge: Challenge | null) {
    const best = this.store.now.cities[w.seed]?.score
    this.show('title', el('div', { class: 'panel intro' }, board(),
      el('p', { class: 'lead' }, 'Three minutes on the meter, room for three parcels on the roof, and a city that will not sit still.'),
      challenge?.beat ? el('p', { class: 'dare' }, 'Somebody dares you: beat ', el('b', {}, money(challenge.beat)), ' in this very city.') : null as never,
      el('button', { class: 'go', 'data-first': '', onclick: this.on.play }, 'Start the meter'),
      el('div', { class: 'row' }, el('button', { onclick: this.on.fresh }, 'Another city'), challenge || label !== 'Today’s city' ? el('button', { onclick: this.on.today }, 'Today’s city') : el('span')),
      el('p', { class: 'fine' }, `${label} · ${this.quarter(w)}${best ? ` · your best here ${money(best)}` : ''}`), this.settings(), this.keys()), this.bulletin(w))
  }

  pause(w: World) {
    this.show('pause', el('div', { class: 'panel' }, el('h2', {}, 'Tea break'), el('button', { class: 'go', 'data-first': '', onclick: this.on.resume }, 'Carry on'), el('div', { class: 'row' }, el('button', { onclick: this.on.restart }, 'Start again'), el('button', { onclick: this.on.title }, 'Leave this run')), this.settings(), this.keys()), this.bulletin(w))
  }

  results(w: World, before: number, rivals: Rival[], dare: Challenge | null, share: () => Promise<boolean>, keys: boolean) {
    const challenge = dare?.beat ? dare : null
    const s = w.stats, score = w.score, ahead = rivals.filter((r) => r.score > score), next = ahead[0], beaten = rivals.filter((r) => r.score <= score)
    const line = challenge && score > challenge.beat ? `Dare won, by ${money(score - challenge.beat)}.` : challenge ? `${money(challenge.beat - score)} short of the dare.`
      : next ? `${money(next.score - score)} more and you pass ${RIVALS[next.key].name}.` : rivals.length === 3 ? 'You beat everybody in this city. Send it to somebody.' : 'The others are still on the road.'
    const row = (name: string, points: number, colour: string, me = false) => el('li', { class: me ? 'me' : '', style: `--c:${colour}` }, el('i'), el('span', {}, name), el('b', {}, money(points)))
    const table = [...rivals.map((r) => ({ name: `${RIVALS[r.key].name} (bot, ${RIVALS[r.key].title.toLowerCase()})`, score: r.score, colour: RIVALS[r.key].colour, me: false })), { name: 'You', score, colour: '#ff5d8f', me: true }, ...(before > 0 ? [{ name: 'Your best before', score: before, colour: '#8fe8ff', me: false }] : [])].sort((a, b) => b.score - a.score)
    const link = el('button', { onclick: async () => { link.textContent = (await share()) ? 'Link copied' : 'Copy the address above' } }, 'Dare a friend')
    const stat = (n: string | number, text: string) => el('div', {}, el('b', {}, String(n)), el('span', {}, text))
    const total = el('div', { class: 'total' }, `Rs ${money(score)}`)
    if (!this.store.now.calm && score) countUp(total, score)
    this.show('results', el('div', { class: 'panel' }, el('h2', {}, before > 0 && score > before ? 'New best here' : beaten.length === 3 ? 'Ustad of Pahiyapur' : 'Meter up'), total, el('p', { class: 'lead' }, line),
      el('button', { class: 'go', 'data-first': '', onclick: this.on.restart }, 'Go again'), el('div', { class: 'row' }, el('button', { onclick: this.on.fresh }, 'Another city'), link, el('button', { onclick: this.on.title }, 'Title')),
      keys ? el('p', { class: 'fine' }, el('kbd', {}, 'Enter'), ' again, ', el('kbd', {}, 'N'), ' another city') : null as never),
    el('div', { class: 'panel side' }, el('ol', { class: 'table' }, ...table.map((r) => row(r.name, r.score, r.colour, r.me))),
      el('div', { class: 'stats' }, stat(s.deliveries, 'deliveries'), stat(`×${s.bestChain}`, 'best chain'), stat(money(s.bestDrop), 'best single drop'), stat(`${score ? Math.round((s.troublePay / score) * 100) : 0}%`, 'earned from trouble'), stat(s.nearMisses, 'near misses'), stat(s.catches, 'balls caught'), stat(s.greens, 'greens'), stat(`${(s.metres / 1000).toFixed(1)} km`, 'driven'))))
  }

  private settings() {
    const n = this.store.now, slide = (label: string, key: 'volume' | 'music') => el('label', {}, label, el('input', { type: 'range', min: '0', max: '1', step: '0.05', value: String(n[key]), oninput: (e: Event) => { n[key] = Number((e.target as HTMLInputElement).value); this.on.changed() } }))
    const tick = (label: string, key: 'calm' | 'ghost') => el('label', { class: 'tick' }, el('input', { type: 'checkbox', checked: n[key], onchange: (e: Event) => { n[key] = (e.target as HTMLInputElement).checked; this.on.changed() } }), label)
    return el('div', { class: 'settings' }, slide('Sound', 'volume'), slide('Music', 'music'), tick('Less motion', 'calm'), tick('Show the rival on the road', 'ghost'))
  }

  private keys() {
    const k = (...list: string[]) => list.map((t) => el('kbd', {}, t))
    return el('details', { class: 'keys' }, el('summary', {}, 'Controls'), el('dl', {}, ...([['Drive', ['W', 'A', 'S', 'D']], ['Slide', ['Space']], ['Boost', ['Shift']], ['Horn', ['E']], ['Next goal', ['Q']], ['Start again', ['R']], ['Pause', ['P']], ['Sound off', ['M']]] as [string, string[]][]).flatMap(([a, b]) => [el('dt', {}, a), el('dd', {}, ...k(...b))])), el('p', { class: 'fine' }, 'Gamepad: triggers and left stick, RB slide, LB boost, Y next goal. Touch: drag on the left, buttons on the right.'))
  }
}
