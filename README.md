# Harbor Run — Sky Courier

[![make.fun · best-flight-game-20261126-0057](https://make.fun/badge/best-flight-game-20261126-0057.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![rank](https://make.fun/badge/best-flight-game-20261126-0057/labixiaoge/harbor-run-sky-courier/rank.svg)](https://make.fun/bounty/best-flight-game-20261126-0057/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![reward](https://make.fun/badge/best-flight-game-20261126-0057/labixiaoge/harbor-run-sky-courier/reward.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![license: MIT](https://img.shields.io/badge/license-MIT-green.svg)](./LICENSE)

An original flight game for the [make.fun "Make the best flight game" bounty](https://make.fun/bounty/best-flight-game-20261126-0057) ($500 prize pool, top 50 share it).

## About

You are the sky courier of a small coastal valley. Take off from the
runway, thread all eight glowing rings over the river, the town and the
fields, and land back on the runway before your five minutes of fuel run
out. The valley is a seeded height field — the same seed always builds
the same hills, river and town — and the plane flies real arcade physics:
throttle, lift, stall, banking turns and a flare on landing.

Everything is drawn on canvas and every sound is synthesized with
WebAudio: no image, audio or font files, no network requests, no
libraries.

## How to play

- **↑ / ↓** pitch (climb / descend) · **← / →** bank and turn
- **W / S** throttle up / down · **SPACE** airbrake
- **Mouse:** move it to steer — left / right banks, up / down pitches
- **P** pause · **M** mute · **R** fly again after landing or crashing

Fly through a ring to score 100 points. Land on the runway after all
eight rings for a 250-point delivery bonus, plus what is left of your
time and fuel. Come down too hard, or into a hillside or the river, and
the run is over.

## Run it

```sh
node serve.ts        # serves game/ at http://localhost:8080
```

Open `game/index.html` in desktop Chrome, or serve `game/` with any static
server. The hand-in program is `main.ts` (Node 22, standard library only):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Screenshots are staged from the game itself: `shots.json` lists the four
scenes (`?shot=start|play|approach|end&seed=1`), each flown forward from a
fresh world by the autopilot in `game/src/shots.js`, so every screenshot
is a real render of the game's own code.
