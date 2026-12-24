/** The numbers that decide how a run plays. `npm run bots` measures what a change here does to them. */
export const TUNING = {
  /** Seconds. */
  runLength: 180,
  /** Seconds to bring home what is still on board when the time is up. */
  overtime: 12,
  cars: 64,
  /** Ordinary offers open about the city at any time, and how far they go in a straight line, in metres. */
  offers: 9,
  trip: { from: 50, to: 145 },
  /** How many parcels fit on the rickshaw. */
  room: 3,
  /** Metres from a shop at which things change hands. */
  ring: 6.2,
  wetGrip: 0.6,
  chain: { most: 8, /** Seconds a chain of 2 holds. */ seconds: 26, /** Seconds less for each step above. */ quicker: 1.5, pickup: 0.2 },
  pay: { dark: 2, rain: 1.5, /** For each further parcel on board. */ stack: 0.5, slide: 30 },
  nearMiss: { gap: 0.9, speed: 9, pay: 10, boost: 0.09, meter: 0.04 },
  /** Seconds in the air, how close is close enough, and catches until the street game is over. */
  catch: { pay: 150, field: 30, meter: 0.5, flight: 2.4, reach: 2.4, wickets: 3 },
  dance: { seconds: 1.4, pay: 150 },
  crash: { /** m/s, straight into something and by one's own doing */ from: 8, care: 0.035, meter: 0.07, /** Seconds in which more knocks belong to the same accident. */ rest: 2, /** Seconds after a hand-over in which knocks are forgiven: the eyes are on the new goal. */ grace: 0.8 },
}
