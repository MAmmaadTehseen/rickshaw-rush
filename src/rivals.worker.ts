import { Recorder, type Rival, type RivalKey } from './rivals'
import { Bot, SKILLS } from './sim/bot'
import { City } from './sim/city'
import { World } from './sim/world'

self.onmessage = (e: MessageEvent<string>) => {
  const seed = e.data, city = new City(seed)
  for (const key of Object.keys(SKILLS) as RivalKey[]) {
    const w = new World(city, seed), bot = new Bot(SKILLS[key], seed), track = new Recorder()
    while (w.phase !== 'over') { w.step(bot.drive(w)); track.note(w.time, w.player, w.score) }
    const rival: Rival = { key, score: w.score, points: track.points }
    self.postMessage(rival)
  }
}
