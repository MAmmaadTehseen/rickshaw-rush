export type Challenge = { seed: string; beat: number }

/** Far above what a three-minute run can earn. */
const MOST = 1_000_000

/** A short check number for a city and a score. It stops edits to the address, not somebody who reads this file: there is no server to ask. */
function check(seed: string, beat: number): string {
  let h = 0x811c9dc5
  for (const c of `pahiyapur:${seed}:${beat}`) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193)
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 13
  return (h >>> 0).toString(36)
}

/** The part of the address after the question mark. */
export function dareQuery(seed: string, score: number): string {
  return `?city=${encodeURIComponent(seed)}&beat=${score}&k=${check(seed, score)}`
}

/** Reads a link of the kind ?city=abc&beat=1200&k=x1y2z3. The city always counts; the score only if its check number fits. */
export function readDare(query: string): Challenge | null {
  const q = new URLSearchParams(query), seed = q.get('city')?.slice(0, 24), beat = Number(q.get('beat'))
  if (!seed || !/^[\w-]+$/.test(seed)) return null
  return { seed, beat: Number.isInteger(beat) && beat > 0 && beat <= MOST && q.get('k') === check(seed, beat) ? beat : 0 }
}
