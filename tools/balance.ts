/**
 * Plays many seeded runs with the scripted drivers and prints what came of them.
 *   npm run bots -- 40            forty seeds for each driver
 *   npm run bots -- 40 ustad      one driver only
 */
import { SKILLS, Bot, type Skill } from '../src/sim/bot'
import { City } from '../src/sim/city'
import { World } from '../src/sim/world'

const count = Number(process.argv[2] ?? 20), only = process.argv[3]
const city = new City()
const mean = (l: number[]) => l.reduce((a, b) => a + b, 0) / (l.length || 1)
const at = (l: number[], q: number) => [...l].sort((a, b) => a - b)[Math.min(l.length - 1, Math.floor(l.length * q))]
const f = (n: number, d = 0) => n.toFixed(d).padStart(7)

console.log('driver   seeds     p10  median     p90 | drops   chain  crash  near  green catch dance  trouble% stuck  cars-stuck  ms/run')
for (const [key, skill] of Object.entries(SKILLS) as [string, Skill][]) {
  if (only && only !== key) continue
  const score: number[] = [], drops: number[] = [], chain: number[] = [], crash: number[] = [], near: number[] = [], green: number[] = [], caught: number[] = [], dance: number[] = [], share: number[] = [], stuck: string[] = []
  let jammed = 0
  const t0 = performance.now()
  for (let i = 0; i < count; i++) {
    const seed = `balance-${i}`, w = new World(city, seed), bot = new Bot(skill, seed)
    let still = 0, worst = 0, at = ''
    const held = new Map<number, number>()
    while (w.phase !== 'over') {
      w.step(bot.drive(w))
      still = Math.abs(w.player.speed) < 0.8 ? still + 1 : 0
      if (still > worst) { worst = still; at = `${seed}@${w.time.toFixed(0)}s(${w.player.x.toFixed(0)},${w.player.z.toFixed(0)})` }
      for (const c of w.traffic.cars) { const n = c.speed < 0.3 ? (held.get(c.id) ?? 0) + 1 : 0; held.set(c.id, n); if (n === 60 * 25) jammed++ }
    }
    if (worst > 60 * 8) stuck.push(`${at} ${(worst / 60).toFixed(0)}s`)
    const s = w.stats
    score.push(w.score); drops.push(s.deliveries); chain.push(s.bestChain); crash.push(s.crashes); near.push(s.nearMisses); green.push(s.greens); caught.push(s.catches); dance.push(s.dances); share.push(w.score ? s.troublePay / w.score : 0)
  }
  const ms = (performance.now() - t0) / count
  console.log(key.padEnd(8), f(count), f(at(score, 0.1)), f(at(score, 0.5)), f(at(score, 0.9)), '|', f(mean(drops), 1), f(mean(chain), 1), f(mean(crash), 1), f(mean(near), 1), f(mean(green), 1), f(mean(caught), 2), f(mean(dance), 2), f(mean(share) * 100), f(stuck.length), f(jammed), f(ms))
  for (const s of stuck.slice(0, 6)) console.log('   stuck:', s)
}
