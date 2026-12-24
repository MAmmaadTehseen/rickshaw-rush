# Rickshaw Rush

Three-minute delivery runs by auto-rickshaw through Pahiyapur, a small invented South Asian city where something is always going on.

![The wedding procession on Motia Road, seen from behind the rickshaw](docs/run.jpg)

Pick parcels up, drop them off, and keep the chain alive: every delivery in a chain pays one times more, up to eight times. The city gets in the way, and that is where the money is.

| Trouble | What it does | What you can do with it |
| --- | --- | --- |
| Power cut | Kills the signals and the street lights in one part of the city | Drops in the dark pay double |
| Wedding procession | Walks slowly along a road and blocks it | Bring garlands to the groom, or slow down beside it, join the dance and leave with full boost |
| Street cricket | Closes a street to cars | Take the empty street and catch the ball |
| Train | Shuts every level crossing | Express parcels wait at the station once it has passed |
| Cloudburst | Makes the roads slippery | Every fare is worth half as much again |

What happens, where and when comes from a seed, and is on the map before you start. There is a new city every day, any seed can be replayed, and "Dare a friend" copies a link to the same city with your score to beat. Three scripted drivers play each city too, so there is always somebody to catch.

## Run it

Needs Node 22 or newer.

```sh
npm install
npm run dev        # http://localhost:5104
```

| Command | |
| --- | --- |
| `npm run build` | Type check and build into `dist/`, a static site that works from any folder |
| `npm run preview` | Serve that build |
| `npm test` | Unit tests |
| `npm run bots -- 20` | Play 20 seeds with each scripted driver and print the balance table |

## Controls

| | Keyboard | Gamepad | Touch |
| --- | --- | --- | --- |
| Drive | WASD or arrows | Triggers, left stick | Goes by itself; drag on the left to steer |
| Slide (fills the boost) | Space | RB | Slide |
| Boost | Shift | LB | Boost |
| Horn (cars keep to the side) | E | Press left stick | Horn |
| Next goal | Q | Y | |
| Start again | R | Back | In the pause menu |
| Pause, sound off | P, M | Start | Pause button |

Sound and music volume, less motion and the rival on the road are settings on the title and pause pages.

## How it is built

```
src/sim/      the game itself: city, driving, traffic, jobs, troubles, scoring, bots. No drawing, no browser.
src/render/   draws a World with three.js and never changes it
src/audio/    engine, effects and music, from oscillators and noise
src/input/    keyboard, gamepad and touch, turned into the same six numbers
src/ui/       score, map, pages, first-run hints
src/game.ts   the clock, and the wiring between the parts above
src/rivals.ts recorded drives; the worker plays the bots on the seed of the day
tools/        the balance report
tests/        rules, determinism, troubles, city plan
```

- **Fixed step, seeded.** `World.step(controls)` advances 1/60 s. The same seed and the same controls always give the same run, which is what makes shared cities, recorded rivals, bots and tests possible. Drawing runs at the screen's own rate and blends between two steps.
- **Events, not calls.** A step returns what happened in it (`pickup`, `deliver`, `nearMiss`, `trouble`...). Picture, sound and page each react to that list, and the simulation knows none of them.
- **Bots use the player's controls.** They fill in the same `Controls` as a keyboard does, so what they find out holds for players.
- **Few draw calls.** The city is built once into merged meshes; cars, people and signals are instanced. Street light, power cuts and the headlight are worked out in one shared shader instead of with many lights.
- **Gives up sharpness before smoothness.** If frames come late for a while, the resolution drops, and then shadows go. Both come back when there is time to spare.

Measured on a laptop with Intel Iris Xe graphics in Chrome, at 1366×768 and full quality, with a bot driving: 16.7 ms a frame (60 a second), 0.6% of 2,321 frames late, about 58 draw calls, and about 250 kB to download compressed. Other heavy work was running on the laptop. When that work was heavier still, the same scene fell to 30 frames a second.

## How AI was used

**Claude Code** (Anthropic) is the only AI tool that was used. Working under the author's direction, it wrote the code, tests and text in this repository, including the code that generates the art, music and sound. It also ran the game in a real browser, looked at screenshots and frame times, and fixed what it found. No image, music, voice or 3D model generator was used.

There is no AI service in the running game. The rival drivers are plain rules and route finding, not a trained model.

### Bots that shaped the balance

The three drivers in `src/sim/bot.ts` (learner, regular, ustad) were used to tune the game, not only to test it:

- **Nothing to do at the end.** Drivers stood still for the last 10 to 20 seconds, because no trip could be finished in time. Trips now get shorter as the clock runs down.
- **Empty streets.** With 36 vehicles there were one or two near misses in a run. There are now 64.
- **A full rack was not worth it.** An extra parcel paid 25% more, and the best bot carried one at a time in the run that was traced. It now pays 50% more for each.
- **The chain timer** was set by trying 27, 24 and 26 seconds and comparing how far each kind of driver got.

`npm run bots -- 20`, with the numbers as they are now:

| Driver | Low score (10th percentile) | Median | High score (90th percentile) | Deliveries | Best chain | Crashes |
| --- | --- | --- | --- | --- | --- | --- |
| Learner | 1,560 | 2,301 | 3,835 | 6.0 | 3.7 | 1.1 |
| Regular | 3,038 | 5,775 | 7,776 | 8.1 | 5.5 | 1.9 |
| Ustad | 5,420 | 11,017 | 24,907 | 9.4 | 6.5 | 4.3 |

None of these 60 runs got stuck, which the tool counts as standing still for more than 8 seconds. Before the changes above, 1 in 36 did.

## What was reused

Driving physics and controls are adapted from my own earlier project. These files contain adapted parts:

- `src/sim/rickshaw.ts`: steering that narrows with speed, a wheel that straightens faster than it turns, and a slide that is started by hand and gives its grip back gradually
- `src/input/input.ts`: the way keyboard, gamepad and touch are turned into one set of controls
- `src/render/camera.ts`: looking into a slide, the shake, and the smoothing

Everything else was written for this game. Libraries and the font are in [CREDITS.md](CREDITS.md).
