/** The numbers that decide how a run plays. `npm run bots` measures what a change here does to them. */
export const TUNING = {
  /** Seconds. */
  runLength: 180,
  /** Seconds to bring home what is still on board when the time is up. */
  overtime: 12,
  cars: 36,
  /** How many parcels fit on the rickshaw. */
  room: 3,
  /** Metres from a shop at which things change hands. */
  ring: 5.2,
  wetGrip: 0.6,
  chain: { most: 8, /** Seconds a chain of 2 holds. */ seconds: 27, /** Seconds less for each step above. */ quicker: 1.5, pickup: 0.2 },
  pay: { dark: 2, rain: 1.5, /** For each further parcel on board. */ stack: 0.25, slide: 30 },
  nearMiss: { gap: 0.9, speed: 9, pay: 10, boost: 0.09, meter: 0.04 },
  catch: { pay: 100, meter: 0.4 },
  dance: { seconds: 1.4, pay: 150 },
  crash: { /** m/s */ from: 6.5, care: 0.035, meter: 0.07 },
}
