# Rickshaw Rush

**Play it:** https://mammaadtehseen.github.io/rickshaw-rush/

Three-minute delivery runs by auto-rickshaw through Pahiyapur, an invented South Asian city where something is always going on.

![A wedding procession crossing a junction in a blue quarter of the city, seen from behind the rickshaw](docs/run.jpg)

Pick parcels up, drop them off, and keep the chain alive: every delivery in a chain pays one times more, up to eight times. The price tag on a shop shows what the drop would pay right now, chain and all. The city gets in the way, and that is where the money is.

| Trouble | What it does | What you can do with it |
| --- | --- | --- |
| Power cut | Kills the signals and the street lights in one part of the city | Drops in the dark pay double |
| Wedding procession | Walks slowly along a road and blocks it | Bring garlands to the groom, or slow down beside it, join the dance and leave with full boost |
| Street cricket | Closes a street to cars | Bring drinks to the players, and be in the ring when the ball lands: 150 times your chain. Three catches and the street opens again |
| Train | Shuts every level crossing | Express parcels wait at the station once it has passed |
| Cloudburst | Makes the roads slippery | Every fare is worth half as much again |

Every seed is another quarter of Pahiyapur, and it is on the map before you start. The seed decides:

- the street plan: where the streets run, which are missing, the lanes, the canal and its bridges, the railway and its crossings
- the open ground: a cricket field, a fair with a big wheel, or a pond
- three landmarks out of six besides the station: clock tower, water tank, cinema, library, brick kiln, kite makers
- six sets of house colours with their own trees, and the hour: afternoon, before sunrise, a grey monsoon evening, or night
- which of the shops are there, the names of streets and districts, and what goes wrong when

There is a new quarter every day, any seed can be replayed, and "Dare a friend" copies a link to the same one with your score to beat. Three scripted drivers play each of them too, so there is always somebody to catch.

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
| Start again (press twice) | R | Back | In the pause menu |
| Pause, sound off | P, M | Start | Pause button |

Sound and music volume, less motion and the rival on the road are settings on the title and pause pages.

## How it is built

```
src/sim/      the game itself: plan and city, driving, traffic, jobs, troubles, scoring, bots. No drawing, no browser.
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
- **A city from a seed.** `plan.ts` draws a street plan and `city.ts` checks it before building: every street can be reached by car, there are no dead ends, there is room for a wedding walk, and all 24 shops find a front. A plan that fails is drawn again, in the same order every time, so a seed always gives the same city.
- **Events, not calls.** A step returns what happened in it (`pickup`, `deliver`, `nearMiss`, `trouble`...). Picture, sound and page each react to that list, and the simulation knows none of them.
- **Bots use the player's controls.** They fill in the same `Controls` as a keyboard does, so what they find out holds for players.
- **Few draw calls.** The city is built once into merged meshes; cars, people and signals are instanced. Street light, power cuts and the headlight are worked out in one shared shader instead of with many lights.
- **Gives up sharpness before smoothness.** If frames come late for a while, the resolution drops, and then shadows go. Both come back when there is time to spare.

The final build, measured in Chrome on a laptop with Intel Iris Xe graphics, at full quality, for one minute with a bot driving. The laptop was very busy with other work, so the load average is given:

| Window | Median frame | 95th percentile | Frames later than 20 ms | Draw calls | Load average |
| --- | --- | --- | --- | --- | --- |
| 1366×768 | 17.4 ms | 30.9 ms | 29.9% of 3,162 | 68 | 52 to 57 |
| 1920×1080 | 21.2 ms | 39.1 ms | 56.8% of 2,600 | 71 | 57 to 59 |

In a shorter check with less going on (30 seconds at 1366×768, load average about 6, the build before the last change to the sound), the median was 16.7 ms, the 95th percentile 18.8 ms, and 2.5% of 1,794 frames were late. It has not been measured on an idle machine. The game is a download of about 283 kB, compressed.

## How AI was used

**Claude Code** (Anthropic) is the only AI tool that was used. Working under the author's direction, it wrote the code, tests and text in this repository, including the code that generates the art, music and sound. It also ran the game in a real browser, looked at screenshots and frame times, and fixed what it found. No image, music, voice or 3D model generator was used.

There is no AI service in the running game. The rival drivers are plain rules and route finding, not a trained model.

### Bots that shaped the balance

The three drivers in `src/sim/bot.ts` (learner, regular, ustad) were used to tune the game, not only to test it:

- **Nothing to do at the end.** Drivers stood still for the last 10 to 20 seconds, because no trip could be finished in time. Trips now get shorter as the clock runs down.
- **Empty streets.** With 36 vehicles there were one or two near misses in a run. There are now 64.
- **A full rack was not worth it.** An extra parcel paid 25% more, and the best bot carried one at a time in the run that was traced. It now pays 50% more for each.
- **The chain timer** was set by trying 27, 24 and 26 seconds and comparing how far each kind of driver got.
- **The ball was almost never caught.** It flew at random, and the best bot caught one in five runs. The batter now hits to where the player can just reach it, and an order of cold drinks leads into that street.

`npm run bots -- 40`, with the numbers as they are now:

| Driver | Low score (10th percentile) | Median | High score (90th percentile) | Deliveries | Best chain | Crashes | Catches |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Learner | 1,993 | 3,608 | 7,402 | 6.8 | 4.5 | 0.1 | 0.28 |
| Regular | 4,613 | 7,981 | 13,363 | 8.9 | 6.0 | 0.4 | 0.53 |
| Ustad | 7,858 | 13,871 | 23,333 | 10.3 | 6.9 | 1.3 | 0.82 |

None of these 120 runs, in 40 different cities, got stuck, which the tool counts as standing still for more than 8 seconds. An earlier batch had found one: a ledge between a house and the canal, just wide enough to get wedged in. It is closed now.

### Crashes that were the game's fault

A script that only follows the arrows on the road was used to find out why drivers hit so much. Average crashes in a run, over 6 runs:

| Script | Before | Now |
| --- | --- | --- |
| Never brakes for a car | 23.3 | 10.2 |
| Eases off for bends and cars | 13.5 | 6.5 |

The city plan changed in between, so these are not the same streets. What was unfair, and is changed:

- scraping along a wall counted as a crash, and one accident could count twice
- the arrows ran down the middle of the road and turned at right angles; they now keep left and go round the corner
- cars did not see somebody about to cross; they now brake or move to the kerb
- a car that drove into the player cost the player money

The camera was mostly not to blame. In three runs in the browser, the 22 cars that were hit had been in sight for 0.7 to 6.3 seconds before, 2.3 in the middle.

### What a first run did not explain

So far I am the only person who has played the game. To see it as a new player would, a script sent key presses to the page, knew only the arrows and the cars ahead, and reacted late, as hands do. Claude Code then looked at screenshots of whole runs, from the title page to the results. Changed after that:

- The title page did not say what to do. It now says it, and names the keys.
- A tag said Rs 130 and the drop paid Rs 260, because the chain was not on it. Tags now show what will be paid.
- The tag of the goal was often cut off at the top of the picture. It stays in sight now.
- A crash cost money and did not say so. The chain ran out without a warning. Both are written next to the rickshaw now, and the last ten seconds can be heard.
- Nobody was told that a second parcel makes every drop pay more. There is a hint for it, and the results page names one thing to do better next time.
- Holding the slide key when the time ran out pressed "Go again" and skipped the results. One slip onto R, next to the horn, threw the run away. Both are fixed.
- In a recording of the game's sound, a drop was no louder than the engine. The engine is quieter now, and engine and music step back for a moment when something is earned.

These changes do not touch the rules: the 40-seed table above came out the same before and after.

## What was reused

Driving physics and controls are adapted from my own earlier project. These files contain adapted parts:

- `src/sim/rickshaw.ts`: steering that narrows with speed, a wheel that straightens faster than it turns, and a slide that is started by hand and gives its grip back gradually
- `src/input/input.ts`: the way keyboard, gamepad and touch are turned into one set of controls
- `src/render/camera.ts`: looking into a slide, the shake, and the smoothing

Everything else was written for this game. Libraries and the font are in [CREDITS.md](CREDITS.md).

## Licence

[MIT](LICENSE).
