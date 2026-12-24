import { Sound } from './audio/sound'
import { Input, type Action } from './input/input'
import { View } from './render/view'
import type { Mark } from './render/effects'
import { RIVALS, Recorder, Rivals, trackAt } from './rivals'
import { Bot, SKILLS } from './sim/bot'
import { City } from './sim/city'
import type { Goal } from './sim/jobs'
import type { Pose, Vec } from './sim/math'
import { asDriven } from './sim/nav'
import { STEP } from './sim/rickshaw'
import { describe as describeTrouble } from './sim/troubles'
import { TUNING } from './sim/tuning'
import { type Bonus, type GameEvent, World } from './sim/world'
import { Store } from './store'
import { Coach } from './ui/coach'
import { money } from './ui/dom'
import { Hud, type LoadChip } from './ui/hud'
import { CityMap, TROUBLE_COLOUR } from './ui/map'
import { type Challenge, Screens } from './ui/screens'

/** What each parcel on board is marked with: beacon, box on the roof, dot on the map and tag. */
const DROP = ['#ff5d8f', '#4de0c8', '#b7f03c']
const OFFER = '#ffc93c'
const BONUS: Record<Bonus, string> = { dark: 'in the dark ×2', rain: 'rain fare', stack: 'full rack', slide: 'with a slide' }
const byId = (id: string) => document.getElementById(id)!
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const freshSeed = () => Math.random().toString(36).slice(2, 7)

type Phase = 'title' | 'ready' | 'run' | 'paused' | 'done'

/** Holds the pieces together: runs the clock, feeds the controls to the simulation and what it did to picture, sound and page. */
export class Game {
  private city: City
  private readonly store = new Store()
  private readonly sound = new Sound()
  private readonly rivals = new Rivals()
  private readonly map: CityMap
  private readonly view: View
  private readonly hud: Hud
  private readonly screens: Screens
  private readonly input: Input
  private readonly coach: Coach
  private world: World
  private phase: Phase = 'title'
  private challenge: Challenge | null = null
  /** Drives behind the title page. */
  private demo: Bot | null = null
  private track = new Recorder()
  private count = 0
  private spare = 0
  private last = performance.now()
  /** Which goal the arrows lead to: chosen by hand, or the nearest. */
  private chosen: string | null = null
  private route: { key: string; goal: Goal | null; points: Vec[]; colour: string } = { key: '', goal: null, points: [], colour: OFFER }
  private routeAge = 9
  private readonly slots = new Map<number, number>()
  private muted = false
  /** Until when a second press of the same key starts the run again. */
  private sure = 0

  constructor() {
    this.challenge = readChallenge()
    const seed = this.challenge?.seed ?? today()
    this.city = new City(seed); this.map = new CityMap(this.city)
    this.view = new View(byId('city') as HTMLCanvasElement, this.city)
    this.hud = new Hud(byId('hud'), byId('pops'), this.city, () => this.act('pause'))
    this.input = new Input((a) => this.act(a))
    this.input.attachTouch(byId('steer'), byId('knob'), { horn: byId('t-horn'), brake: byId('t-brake'), boost: byId('t-boost'), drift: byId('t-drift') })
    this.coach = new Coach(this.store.now.learnt, () => this.store.save())
    this.screens = new Screens(byId('screen'), this.city, this.map, this.store, {
      play: () => this.start(this.world.seed), fresh: () => { this.challenge = null; this.phase === 'title' ? this.title(freshSeed()) : this.start(freshSeed()) }, today: () => { this.challenge = null; this.title(today()) },
      restart: () => this.start(this.world.seed), resume: () => this.resume(), title: () => this.title(this.world.seed), changed: () => this.settings(),
    })
    this.settings()
    this.world = new World(this.city, seed); this.title(seed)
    addEventListener('resize', () => this.view.resize())
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.phase === 'run') this.act('pause') })
    // The first touch or key lets the sound in.
    for (const e of ['pointerdown', 'keydown'] as const) addEventListener(e, () => this.wake())
    requestAnimationFrame((t) => this.frame(t))
  }
  private woken = false
  private wake() { this.sound.wake(); if (!this.woken) { this.woken = true; this.sound.begin(this.world.seed) } }

  private settings() { const n = this.store.now; this.view.chase.calm = n.calm; document.documentElement.classList.toggle('calm', n.calm); this.sound.level(this.muted ? 0 : n.volume, n.music); this.store.save() }

  /** Every seed has a city of its own. */
  private enter(seed: string) {
    if (this.city.seed !== seed) { this.city = this.hud.city = this.screens.city = new City(seed); this.map.draw(this.city) }
    this.world = new World(this.city, seed); this.view.reset(this.world); this.slots.clear()
  }

  private title(seed: string) {
    this.phase = 'title'; this.input.driving = false; this.hud.visible = false
    this.enter(seed); this.demo = new Bot(SKILLS.regular, 'demo')
    this.screens.title(this.world, this.challenge?.seed === seed ? 'A friend’s city' : seed === today() ? 'Today’s city' : `City “${seed}”`, this.challenge?.seed === seed ? this.challenge : null, this.input.device)
    this.rivals.start(seed)
  }

  private start(seed: string) {
    this.phase = 'ready'; this.count = 1.5; this.spare = 0; this.demo = null; this.chosen = null; this.routeAge = 9; this.input.driving = true
    this.enter(seed); this.track = new Recorder(); this.rivals.start(seed)
    this.screens.hide(); this.coach.begin(); this.hud.reset(); this.hud.visible = true
    ;(document.activeElement as HTMLElement | null)?.blur(); this.sound.begin(seed)
  }

  private resume() { this.phase = 'run'; this.input.driving = true; this.screens.hide(); this.last = performance.now() }

  private act(a: Action) {
    this.wake()
    if (a === 'mute') { this.muted = !this.muted; this.settings(); return }
    if (a === 'pause') { if (this.phase === 'run' || this.phase === 'ready') { this.phase = 'paused'; this.input.driving = false; this.screens.pause(this.world) } else if (this.phase === 'paused') this.resume() }
    if (a === 'restart' && this.phase !== 'title') {
      // The key is next to the horn: one slip should not throw a run away.
      if (this.phase === 'run' && performance.now() > this.sure) { this.sure = performance.now() + 2500; this.hud.announce('Start again?', 'Press the same key once more.', '#ff8fa3', 2.5) } else { this.sure = 0; this.start(this.world.seed) }
    }
    if (a === 'confirm') { if (this.phase === 'title' || this.phase === 'done') this.start(this.world.seed); else if (this.phase === 'paused') this.resume() }
    if (a === 'fresh' && this.phase === 'done') { this.challenge = null; this.start(freshSeed()) }
    if (a === 'target' && this.phase === 'run') this.nextGoal()
  }

  private frame(now: number) {
    requestAnimationFrame((t) => this.frame(t))
    const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000)); this.last = now
    const w = this.world, controls = this.input.read(), moving = this.phase === 'run' || this.phase === 'title'
    if (this.phase === 'ready') { const before = Math.ceil(this.count / 0.5); this.count -= dt; if (Math.ceil(this.count / 0.5) !== before) this.sound.tick(this.count <= 0); if (this.count <= 0) this.phase = 'run' }
    if (moving) {
      this.spare += dt
      while (this.spare >= STEP) {
        this.spare -= STEP; this.view.remember(w)
        w.step(this.demo ? this.demo.drive(w) : controls)
        for (const e of w.events) this.happened(e)
        if (this.phase === 'run') this.track.note(w.time, w.player, w.score)
      }
      if (this.phase === 'title' && w.phase === 'over') { this.world = new World(this.city, w.seed); this.view.reset(this.world) }
    }
    // The buttons on the glass come and go with the fingers.
    const fingers = this.input.driving && this.input.device === 'touch'
    if (byId('touch').hidden === fingers) { byId('touch').hidden = !fingers; document.documentElement.classList.toggle('touching', fingers) }
    this.guide(dt)
    this.draw(moving ? this.spare / STEP : 1, dt, controls.horn)
  }

  private draw(alpha: number, dt: number, horn: boolean) {
    const w = this.world, title = this.phase === 'title', playing = this.phase === 'run'
    const rival = title ? null : this.rival(), ghost = rival?.at ?? null, marks = title ? [] : this.marks()
    this.view.frame(w, Math.min(1, alpha), dt, {
      marks, trail: title ? [] : this.route.points, trailColour: this.route.colour, load: w.load.map((p) => DROP[this.slot(p.id)]), ghost: this.store.now.ghost ? ghost : null,
      hour: Math.min(1, w.time / TUNING.runLength), orbit: title && !this.store.now.calm ? Math.sin(performance.now() / 9000) * 0.7 : 0,
    })
    this.sound.update(w, playing, playing && horn, dt)
    if (title || this.phase === 'done') return
    const chips: LoadChip[] = w.load.map((p) => ({ colour: DROP[this.slot(p.id)], good: p.good, to: p.to === 'wedding' ? 'The wedding' : this.city.places[p.to].name, fare: Math.round(w.worth(p)), care: p.care, chosen: this.route.key === `drop${p.id}` }))
    this.hud.update(w, dt, chips, rival)
    this.hud.tip(this.phase === 'ready' ? 'Get ready' : playing ? this.coach.update(w, horn, dt, this.input.device) : '')
    this.map.small(this.hud.map.getContext('2d')!, w, w.player.yaw, marks.map((m) => ({ at: m.at, colour: m.colour, big: m.drop })), this.route.points, this.route.colour, this.store.now.ghost ? ghost : null)
  }

  /** The lowest rival not yet beaten in this city, or the player's own best. */
  private rival(): { name: string; score: number; colour: string; at: Pose | null } | null {
    const w = this.world, mine = this.store.now.cities[w.seed], best = mine?.score ?? 0, r = this.rivals.all.find((x) => x.score > best)
    const [name, track, colour] = r ? [RIVALS[r.key].name, r, RIVALS[r.key].colour] : mine ? ['Your best', mine, '#8fe8ff'] : [null, null, '']
    if (!name || !track) return null
    const at = trackAt(track.points, w.time)
    return { name, colour, score: at?.score ?? track.score, at }
  }

  /** Each parcel on board has a colour of its own for as long as it is there. */
  private slot(id: number) {
    if (!this.slots.has(id)) { for (const k of this.slots.keys()) if (!this.world.load.some((p) => p.id === k)) this.slots.delete(k); const used = new Set(this.slots.values()); this.slots.set(id, [0, 1, 2].find((i) => !used.has(i)) ?? 0) }
    return this.slots.get(id)!
  }

  private goals(): { key: string; goal: Goal; colour: string }[] {
    const w = this.world, drops = w.load.map((p) => ({ key: `drop${p.id}`, goal: p.to, colour: DROP[this.slot(p.id)] }))
    return [...drops, ...(w.load.length < TUNING.room ? w.jobs.offers.map((o) => ({ key: `offer${o.id}`, goal: o.from as Goal, colour: OFFER })) : [])]
  }
  private nextGoal() { const g = this.goals(); if (!g.length) return; const i = g.findIndex((x) => x.key === this.route.key); this.chosen = g[(i + 1) % g.length].key; this.routeAge = 9 }

  /** Keeps the arrows on the way to the chosen goal, or to the nearest delivery, or to the nearest offer. */
  private guide(dt: number) {
    this.routeAge += dt
    if (this.phase === 'title' || this.routeAge < 0.25) return
    this.routeAge = 0
    const w = this.world, all = this.goals(); if (!all.some((g) => g.key === this.chosen)) this.chosen = null
    const drops = all.filter((g) => g.key.startsWith('drop')), list = this.chosen ? all.filter((g) => g.key === this.chosen) : drops.length ? drops : all
    let best: typeof this.route = { key: '', goal: null, points: [], colour: OFFER }, least = Infinity
    for (const g of list) { const r = w.routeTo(g.goal), l = r.cost * (g.key === this.route.key ? 0.8 : 1); if (l < least) { least = l; best = { ...g, points: r.points } } }
    if (best.points.length > 1) best.points = asDriven(this.city, best.points, best.goal === 'wedding' ? 1 : undefined)
    this.route = best
  }

  private marks(): Mark[] {
    const w = this.world, out: Mark[] = []
    for (const p of w.load) { const pay = Math.round(w.worth(p)); out.push({ key: `drop${p.id} ${pay}`, at: w.goal(p.to), colour: DROP[this.slot(p.id)], line: `Rs ${money(pay)}`, small: p.to === 'wedding' ? 'the wedding' : this.city.places[p.to].name, drop: true, strong: this.route.key === `drop${p.id}` }) }
    if (w.load.length < TUNING.room) for (const o of w.jobs.offers) {
      const colour = o.kind === 'plain' ? OFFER : o.kind === 'wedding' ? '#ff9ac0' : o.kind === 'express' ? '#ff8a5c' : o.kind === 'drinks' ? '#d8ff3a' : '#b9a8ff'
      const pay = Math.round(w.worth(o))
      out.push({ key: `offer${o.id} ${pay}`, at: this.city.places[o.from], colour, line: `Rs ${money(pay)}`, small: o.kind === 'plain' ? o.good : o.kind === 'express' ? 'express parcel' : o.good, drop: false, strong: this.route.key === `offer${o.id}` })
    }
    return out
  }

  /** Passes on what happened in the simulation. */
  private happened(e: GameEvent) {
    if (this.phase !== 'title') { this.sound.react(e); this.tell(e) }
    this.view.react(e)
    if (e.type === 'end' && this.phase === 'run') this.finish()
  }

  private tell(e: GameEvent) {
    const w = this.world, p = w.player, hud = this.hud
    // A drop and a pick-up at the same door: one line below the other.
    const line = e.type === 'deliver' || e.type === 'pickup' ? w.events.filter((o) => o.type === 'deliver' || o.type === 'pickup').indexOf(e) : 0
    const here = (y = 3) => { const at = this.view.project(p.x, y, p.z); return { ...at, y: at.y + line * 74 } }
    if (e.type === 'pickup') { this.routeAge = 9; this.chosen = null; hud.pop(here(), e.parcel.good, 'pick', `to ${e.parcel.to === 'wedding' ? 'the wedding' : this.city.places[e.parcel.to].name}`) }
    if (e.type === 'full') hud.pop(here(), 'Rack is full', 'bad', 'deliver something first')
    if (e.type === 'deliver') { this.routeAge = 9; hud.pop(here(4), `+${money(e.pay)}`, 'pay', [`×${e.chain}`, ...e.bonuses.map((b) => BONUS[b])].join(' · ')); byId('says').textContent = `Delivered for ${e.pay}` }
    if (e.type === 'crash') hud.pop(here(), 'Crash!', 'bad', e.lost ? `parcels shaken: fare −${Math.max(1, Math.round(e.lost * 100))}%` : '')
    if (e.type === 'chainLow') hud.pop(here(), `×${e.chain} is running out`, 'bad', w.load.length ? 'drop something off' : '')
    if (e.type === 'chainLost') hud.pop(here(), e.chain > 1 ? `Chain down to ×${e.chain}` : 'Chain lost', 'bad')
    if (e.type === 'nearMiss') hud.pop(here(2), `Close! +${e.pay}`, 'small')
    if (e.type === 'green' && e.streak > 1) hud.pop(here(2), `${e.streak} greens`, 'green')
    if (e.type === 'hit') hud.pop(this.view.project(e.ball.x0, 6, e.ball.z0), 'Catch it!', 'green', 'be in the ring when it lands')
    if (e.type === 'catch') hud.pop(here(4), `Caught! +${money(e.pay)}`, 'pay', e.left ? 'what a fielder' : 'all out! the street is open')
    if (e.type === 'field') hud.pop(here(2), `Fielded +${money(e.pay)}`, 'small')
    if (e.type === 'stumps') hud.pop(here(), 'Mind the stumps!', 'bad')
    if (e.type === 'dance') hud.pop(here(4), `Sweets for the driver! +${money(e.pay)}`, 'pay', 'boost full · chain full')
    if (e.type === 'overtime') hud.announce('Time!', 'Drop what is on the rack before the meter shuts.', '#ff5d8f', 5)
    if (e.type === 'trouble' && e.on) { const d = describeTrouble(this.city, e.trouble); hud.announce(`${d.title}: ${d.where}`, d.tip, TROUBLE_COLOUR[e.trouble.kind]); byId('says').textContent = `${d.title}, ${d.where}. ${d.tip}` }
    if (e.type === 'trouble' && !e.on && e.trouble.kind === 'train') hud.announce('The express is in', 'Parcels at the station pay double for a short while.', TROUBLE_COLOUR.train)
    if (e.type === 'trouble' && !e.on && e.trouble.kind === 'powercut') hud.announce('The lights are back', '', '#ffe28a', 2)
  }

  private finish() {
    this.phase = 'done'; this.input.driving = false
    const w = this.world, before = this.store.finish(w.seed, { score: w.score, points: this.track.points }), dare = this.challenge?.seed === w.seed ? this.challenge : null
    // The city stays in sight for a moment before the page comes up.
    setTimeout(() => { if (this.phase !== 'done' || this.world !== w) return; this.hud.visible = false; this.screens.results(w, before, this.rivals.all, dare, () => this.share(), this.input.device === 'keys') }, 900)
  }

  private async share() {
    const url = `${location.origin}${location.pathname}?city=${encodeURIComponent(this.world.seed)}&beat=${this.world.score}`
    history.replaceState(null, '', url)
    try { await navigator.clipboard.writeText(url); return true } catch { return false }
  }

  /** For tools that play or photograph the game; not used by the game itself. */
  get debug() { return { world: this.world, view: this.view, phase: this.phase, start: (seed: string) => this.start(seed), drive: (skill: keyof typeof SKILLS | null) => { this.demo = skill ? new Bot(SKILLS[skill], this.world.seed) : null } } }
}

/** A link of the kind ?city=abc&beat=1200 */
function readChallenge(): Challenge | null {
  const q = new URLSearchParams(location.search), seed = q.get('city')?.slice(0, 24), beat = Number(q.get('beat'))
  return seed && /^[\w-]+$/.test(seed) ? { seed, beat: Number.isFinite(beat) && beat > 0 ? Math.floor(beat) : 0 } : null
}
