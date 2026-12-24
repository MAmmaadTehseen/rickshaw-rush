import type { Rng } from './rng'

/** What is on the open ground: a field, a fair with a big wheel, or a pond. */
export type GroundKind = 'maidan' | 'mela' | 'talaab'
export type LandmarkKind = 'clock' | 'tank' | 'station' | 'cinema' | 'library' | 'kiln' | 'kite'
/** The colours of the houses, and the time of day at which the run takes place. */
export type Paint = 'sunehri' | 'neeli' | 'gulabi' | 'hari' | 'safed' | 'lal'
export type Day = 'evening' | 'dawn' | 'monsoon' | 'night'

export interface Lane { axis: 'h' | 'v'; at: number; cells: [number, number][] }
/** A place that has work to give; `mark` is the landmark it stands in front of. */
export interface Shop { name: string; goods: string[]; mark?: LandmarkKind }

/**
 * The drawing of one quarter of the city, before anything is built. Streets run along seven lines from north to south
 * and six from west to east; a canal takes the place of one row of blocks and a railway runs through one column.
 */
export interface Plan {
  /** Lines of the streets, in metres. */
  xs: number[]; zs: number[]
  canal: { z0: number; z1: number; row: number; /** The bank with the garden: 1 south, -1 north. */ garden: 1 | -1 }
  rail: { x: number; x0: number; x1: number; col: number; /** Rows with a level crossing. */ rows: number[] }
  /** The open ground: a column of blocks, and the first of the two rows it takes up. */
  ground: { kind: GroundKind; col: number; row: number; /** Where the track over it runs. */ track: number }
  lanes: Lane[]
  /** Sections of street that are not there, or only as a narrow lane: [line, block]. */
  goneCols: [number, number][]; goneRows: [number, number][]; laneCols: [number, number][]
  rowNames: string[]; colNames: string[]; sectors: string[]
  shops: Shop[]
  marks: LandmarkKind[]
  paint: Paint; day: Day
  name: string
}

const ROADS = ['Qila Road', 'Motia Road', 'Bhatta Road', 'Purani Road', 'Patang Street', 'Halwa Street', 'Workshop Road', 'Sunrise Road', 'Ghanta Ghar Street', 'Champa Road', 'Aam Bagh Road', 'Dhobi Street', 'Lantern Street', 'Neem Road', 'Bulbul Road', 'Postbox Street', 'Chandni Road', 'Tamarind Road', 'Loha Street', 'Kulfi Street', 'Gulmohar Road', 'Mor Road']
const DISTRICTS = ['Purani Basti', 'Motia Bazaar', 'Station Mohalla', 'Nehar Colony', 'Workshop Side', 'Champa Nagar', 'Kite Quarter', 'Aam Bagh', 'Potters Row', 'Lantern Town', 'Neem Chowk', 'Sunrise Side', 'Dhobi Mohalla', 'Loha Market', 'Gulmohar', 'Halwa Gali']
const SHOPS: Shop[] = [
  { name: 'Teen Cup Chai', goods: ['flask of chai', 'tray of samosas'] }, { name: 'Bulbul Tailors', goods: ['school uniforms', 'wedding waistcoat'] },
  { name: 'Purani Book Stall', goods: ['old novels', 'exam papers'] }, { name: 'Dadi Ka Achaar', goods: ['jar of pickle', 'lemon chutney'] },
  { name: 'Motia Flowers', goods: ['jasmine garlands', 'rose petals'] }, { name: 'Halwa House', goods: ['pan of halwa', 'box of sweets'] },
  { name: 'Baraf Khana', goods: ['block of ice', 'kulfi'] }, { name: 'Coolie Canteen', goods: ['tiffin boxes', 'hot parathas'] },
  { name: 'Sunrise School', goods: ['chalk and slates', 'science models'] }, { name: 'Radio Repair', goods: ['mended radio', 'box of valves'] },
  { name: 'Canal View Flats', goods: ['clean laundry', 'house keys'] }, { name: 'Dr Raat Rani Clinic', goods: ['cough syrup', 'new spectacles'] },
  { name: 'Nehar Nursery', goods: ['mango sapling', 'pots of basil'] }, { name: 'Maidan Sports', goods: ['cricket bats', 'tape balls'] },
  { name: 'Gol Gappa Point', goods: ['gol gappay', 'tamarind water'] }, { name: 'Aam Mandi', goods: ['crate of mangoes', 'melons'] },
  { name: 'Pehli Gear Workshop', goods: ['gearbox', 'spare tyre'] }, { name: 'Steel Bartan', goods: ['steel plates', 'pressure cooker'] },
  { name: 'Dhobi Ghat', goods: ['pressed shirts', 'bed sheets'] }, { name: 'Choori Corner', goods: ['glass bangles', 'box of beads'] },
  { name: 'Lassi Junction', goods: ['churn of lassi', 'clay cups'] }, { name: 'Khussa Mahal', goods: ['embroidered shoes', 'shoe polish'] },
  { name: 'Tandoor No 7', goods: ['stack of naan', 'pot of daal'] }, { name: 'Harmonium House', goods: ['harmonium', 'pair of tabla'] },
  { name: 'Umbrella Works', goods: ['big umbrella', 'raincoats'] }, { name: 'Rangrez Dyers', goods: ['dyed dupattas', 'pots of colour'] },
  { name: 'Puppet Theatre', goods: ['string puppets', 'painted scenery'] }, { name: 'Honey Lane Stores', goods: ['jars of honey', 'sack of rice'] },
  { name: 'Ludo Club', goods: ['ludo boards', 'carrom table'] }, { name: 'Printing Press', goods: ['wedding cards', 'stack of posters'] },
]
/** Shops that belong to a landmark come with it. */
const MARKED: Record<LandmarkKind, Shop> = {
  clock: { name: 'Ghanta Ghar Clocks', goods: ['mended clock', 'wall clock'], mark: 'clock' }, cinema: { name: 'Chaandni Cinema', goods: ['film posters', 'reel of film'], mark: 'cinema' },
  tank: { name: 'Tanki Juice Bar', goods: ['sugar cane juice', 'pomegranates'], mark: 'tank' }, library: { name: 'City Library', goods: ['parcel of books', 'old maps'], mark: 'library' },
  kiln: { name: 'Bhatta Potters', goods: ['clay pots', 'garden tiles'], mark: 'kiln' }, kite: { name: 'Patang Corner', goods: ['box of kites', 'reel of string'], mark: 'kite' },
  station: { name: 'Pahiyapur Station', goods: ['express parcel', 'railway post'], mark: 'station' },
}
export const PLACES = 24, SECTORS = 6
const PAINTS: Record<Paint, string> = { sunehri: 'Sunehri', neeli: 'Neela', gulabi: 'Gulabi', hari: 'Hara', safed: 'Safed', lal: 'Lal' }
export const DAYS: Record<Day, string> = { evening: 'golden afternoon', dawn: 'before sunrise', monsoon: 'cloudy evening', night: 'night' }
const GROUNDS: Record<GroundKind, string> = { maidan: 'Maidan', mela: 'Mela', talaab: 'Talaab' }
export const has = (list: [number, number][], a: number, b: number) => list.some(([x, y]) => x === a && y === b)

/** Widths that add up to `total`, the one at `fixed` exactly `wide`. Then the lines between them, round zero. */
function lines(rng: Rng, count: number, total: number, fixed: number, wide: number) {
  const raw = Array.from({ length: count }, () => rng.range(1, 1.3)), sum = raw.reduce((a, b, i) => a + (i === fixed ? 0 : b), 0)
  const out = [-total / 2]
  raw.forEach((r, i) => out.push(Math.round(out[i] + (i === fixed ? wide : (r / sum) * (total - wide)))))
  return out
}

/** Draws a quarter. Not every drawing can be driven: City looks it over and asks for another one if it has to. */
export function draft(rng: Rng): Plan {
  const railCol = rng.int(1, 4), canalRow = rng.int(1, 3)
  const xs = lines(rng, 6, 380, railCol, 68), zs = lines(rng, 5, 294, canalRow, 70), z0 = zs[canalRow] + 28, x = xs[railCol] + 34
  const canal = { z0, z1: z0 + 14, row: canalRow, garden: (rng.chance(0.5) ? 1 : -1) as 1 | -1 }

  // The open ground takes two blocks on one side of the canal, away from the railway and the edge.
  const south = canalRow === 1 || (canalRow === 2 && rng.chance(0.5)), row = south ? rng.int(canalRow + 1, 3) : rng.int(0, canalRow - 2)
  const col = rng.pick([1, 2, 3, 4].filter((c) => c !== railCol)), track = Math.round(xs[col] + (xs[col + 1] - xs[col]) * 0.62)
  const ground = { kind: rng.pick(['maidan', 'mela', 'talaab'] as const), col, row, track }

  // Level crossings on four rows out of six, bridges on four lines out of seven, one of them of wood.
  const shut = rng.shuffle([1, 2, 3, 4]).slice(0, 2), rows = [0, 1, 2, 3, 4, 5].filter((r) => !shut.includes(r))
  const bridges = rng.shuffle([0, 1, 2, 3, 4, 5, 6]).slice(0, 4)
  const goneCols = [0, 1, 2, 3, 4, 5, 6].filter((c) => !bridges.includes(c)).map((c): [number, number] => [c, canalRow])
  const goneRows: [number, number][] = [...shut.map((r): [number, number] => [r, railCol]), [row + 1, col]]
  const isGround = (c: number, r: number) => c === col && (r === row || r === row + 1)
  const laneCols: [number, number][] = [[bridges[3], canalRow]], side = rng.int(1, 5), block = rng.pick([0, 1, 2, 3, 4].filter((r) => r !== canalRow))
  if (!isGround(side, block) && !isGround(side - 1, block)) laneCols.push([side, block])

  // Lanes through blocks of houses, some of them through two in a row.
  const lanes: Lane[] = [], used = new Set<string>(), free = (c: number, r: number) => c >= 0 && c < 6 && r >= 0 && r < 5 && c !== railCol && r !== canalRow && !isGround(c, r) && !used.has(`${c},${r}`)
  for (let i = 0; i < 8; i++) {
    const c = rng.int(0, 5), r = rng.int(0, 4), axis = rng.chance(0.5) ? 'h' : 'v', part = rng.pick([0.36, 0.5, 0.64]), on = rng.chance(0.4)
    if (!free(c, r)) continue
    const cells: [number, number][] = [[c, r]], next: [number, number] = axis === 'h' ? [c + 1, r] : [c, r + 1]
    if (on && free(...next)) cells.push(next)
    for (const [a, b] of cells) used.add(`${a},${b}`)
    lanes.push({ axis, at: Math.round(axis === 'h' ? zs[r] + (zs[r + 1] - zs[r]) * part : xs[c] + (xs[c + 1] - xs[c]) * part), cells })
  }
  lanes.push({ axis: 'v', at: track, cells: [[col, row], [col, row + 1]] })

  const names = rng.shuffle(ROADS), rowNames = zs.map(() => names.pop()!), colNames = xs.map(() => names.pop()!)
  rowNames[canalRow] = 'North Nehar Road'; rowNames[canalRow + 1] = 'South Nehar Road'; colNames[railCol] = 'Station Road'; colNames[ground.col] = `${GROUNDS[ground.kind]} Road`
  const marks: LandmarkKind[] = ['station', ...rng.shuffle(['clock', 'tank', 'cinema', 'library', 'kiln', 'kite'] as const).slice(0, 3)]
  const shops = [...marks.map((k) => MARKED[k]), ...rng.shuffle(SHOPS).slice(0, PLACES - marks.length)]
  const paint = rng.pick(Object.keys(PAINTS) as Paint[]), day = rng.pick(['evening', 'evening', 'dawn', 'monsoon', 'night'] as const)
  return { xs, zs, canal, rail: { x, x0: x - 5, x1: x + 5, col: railCol, rows }, ground, lanes, goneCols, goneRows, laneCols, rowNames, colNames, sectors: rng.shuffle(DISTRICTS).slice(0, SECTORS), shops, marks, paint, day, name: `${PAINTS[paint]} Pahiyapur` }
}
