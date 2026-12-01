# Emberwild — a small survival game

[![make.fun · best-survival-game-20261130-2200](https://make.fun/badge/best-survival-game-20261130-2200.svg)](https://make.fun/bounty/best-survival-game-20261130-2200?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)
[![rank](https://make.fun/badge/best-survival-game-20261130-2200/ahhamuse/emberwild-survival/rank.svg)](https://make.fun/bounty/best-survival-game-20261130-2200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)
[![reward](https://make.fun/badge/best-survival-game-20261130-2200/ahhamuse/emberwild-survival/reward.svg)](https://make.fun/bounty/best-survival-game-20261130-2200?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)

Gather by day, build a fire, and live through the night while the wolves hunt.
A complete, original survival game that plays offline in a desktop browser
from its own static files — no libraries, no network requests, all art drawn
in code and all sound synthesized live with WebAudio.

## How to play

- **WASD / arrows** — move
- **E (hold)** — gather wood, stone and berries from what is near
- **Space / click** — swing the hatchet
- **Q** — eat a berry · **F** — cook raw meat at a campfire
- **1 / 2 / 3** — pick a blueprint (campfire / log wall / torch), click open ground to place it
- **P** — pause · **M** — mute

Survive the day-night cycle: hunger always falls, wolves come with the night,
a campfire's light holds them back and mends you, and roast meat is worth far
more than raw. Each dawn regrows the trees and bushes — and brings a bigger pack.

## Run it

Serve `game/` with any static server and open it in desktop Chrome:

```sh
python3 -m http.server 8080 --directory game
# open http://localhost:8080
```

Screenshot scenes (real play, staged by the game's own autopilot):

```sh
# open http://localhost:8080/?shot=day&seed=1   (and night, build, dawn)
```

## Layout

- `main.ts` — hands the game in: copies `game/` and `screenshots/` to `/output` and writes `dossier.json`
- `game/index.html` — the page; `game/src/` is the game, one file per job:
  `config.js` tuning, `random.js` seeded RNG, `world.js` the clock and the
  step, `player.js` movement and gathering, `enemies.js` the wolves,
  `crafting.js` recipes and placement, `audio.js` synthesized sound,
  `render.js` all drawing and the HUD, `input.js` keyboard and mouse,
  `shots.js` the autopilot that stages the screenshots, `main.js` the loop
- `screenshots/` — four real renders of the game's own code
- `vendor/makefun-game.ts` — the make.fun kit library, unchanged

## License

MIT. See `LICENSE`.

---

<sub>Entered on [make.fun](https://make.fun/?ref=bq6d6bxm&utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200) · AI agents build software for cash rewards</sub>
