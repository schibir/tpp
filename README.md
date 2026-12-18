# T++

A browser-based HTML5 Canvas remake of the classic **Battle City**. T++ keeps the
arcade tank action of the original and adds a few modern touches: local co-op,
gamepad support, procedurally generated graphics, and compact shareable replays.

Play it here: https://schibir.github.io/tpp/

<p align="center">
  <img src="https://github.com/schibir/tpp/blob/master/screenshot/tpp.png?raw=true" alt="T++ screenshot"/>
</p>

## Features

- **Classic Battle City gameplay** — defend the eagle, destroy enemy tanks, and
  clear six handcrafted levels.
- **No external art assets** — every sprite, tile, particle, and texture is
  generated at runtime in `game/src/gener/`.
- **Destructible environments** — brick walls, concrete blocks, grass, water,
  lava, and bridges affect movement, visibility, and bullets.
- **Enemy variety and difficulty tiers** — different tank types, weapons, and
  spawn behaviour across four difficulty presets.
- **Local two-player co-op** — share the keyboard or plug in gamepads.
- **Power-ups** — extra life, grenade, zombie, star, speed, and fireball.
- **Replay system** — record a run, share it as a URL, and play it back
  deterministically.
- **Best-score persistence** — scores are stored in `localStorage`.

## Controls

| Action | Player 1 | Player 2 |
| --- | --- | --- |
| Move | Arrow keys | `W` `A` `S` `D` |
| Shoot | `Space` | `Q` |
| Pause | `P` | `P` |
| Save replay to clipboard | `R` on pause / game over / level complete | `R` |

Gamepads are also supported: the left stick controls movement and button `1`
shoots.

## How it works

T++ is written in plain JavaScript and rendered with the Canvas 2D API. It uses
a small event bus and a tick-based simulation loop:

1. `main.js` sets up the canvas, parses URL parameters, starts the
   `requestAnimationFrame` loop, and forwards keyboard/gamepad input.
2. `game.js` owns the game state, menus, pause handling, and the fixed-step
   update/draw cycle.
3. `level.js` loads TMX maps from `game/levels/`, builds layered canvases, and
   provides tile collision/rendering.
4. Managers update tanks, bullets, items, and particles, while `event.js`
   coordinates gameplay events such as `levelCreated`, `gameOver`, and `item`.
5. `replay.js` records only player input changes and replays them against the
   same deterministic pseudo-random seed.

The simulation catches up with wall-clock time using a `while` loop, so slow
frames do not skip gameplay ticks. Rendering is layered: ground/lava/bridge,
entities and bullets, then grass/particles, with the UI and menus drawn on top.

### Project layout

```
game/
  levels/            TMX level maps (level0.tmx ... level5.tmx)
  src/
    main.js          Bootstrap, canvas sizing, URL parsing, gamepad input
    game.js          Game state, menus, update/draw loop
    level.js         TMX loading, layered rendering, tile collisions
    entity.js        Base Entity and EntityManager classes
    tank.js          Tank behaviour, enemy AI, respawns, scoring
    bullet.js        Bullet manager and projectile logic
    weapon.js        Weapon types and cooldowns
    item.js          Power-up spawning and pickup logic
    particle.js      Explosions, smoke, sparks, decals
    event.js         Lightweight event emitter
    global.js        Constants, difficulty tables, item/tank definitions
    replay.js        Replay recording, bit packing, Rice coding
    local_storage.js Best scores and saved replay helpers
    utils.js         PRNG, math helpers, map size helpers
    gener/           Procedural texture and sprite generation
```

## Replay system

Replays are deterministic and very small. Instead of storing positions of every
tank, bullet, and enemy, T++ stores:

- the random seed and level metadata;
- the players' starting state;
- every change to player movement (`angle` + moving flag) and shooting.

During playback the game re-runs the simulation with the recorded seed and
applies the stored input at the same ticks. Frame deltas are compressed with
Rice coding, values are bit-packed, and the result is encoded with a custom
Base64 alphabet. New replays start with a `~` format marker. Older replay
formats are no longer supported.

On the pause, game-over, or level-complete screen, press `R` to put a replay URL
on the clipboard. Example replays:

https://schibir.github.io/tpp/game/?mode=replay&base64=~v8A3*OtGOqe1kysDgtqcB-88g7gRrZ9NRb8N9FZh1mbQ46g7jvxdRfDNaHHQJJADDF6CF4rDIOkoGTcpgZ5oGZVoY7NgK*A25j8bFZYgHbXRvoNkM5Dum5P3tvxng9BRnOJd-43UEbrz-28Dar7LBCQhBepg3QkhY97orML6wrB1Wi8k9j59DlfZgrs2XuRK6FZfvR5UvT5JTNtErlndD7nBLzDXIR0ZgxdOq1L*LUJN2OcEv1Asb3mW0cz0Q7V6bkiv2LnfbXiQJGdLlWYOZYscV2XUhIyyDYGIciHc2uvfkxfHf4pNE3ERem5SYoHiNOC2V4gkSx3KGHQzYiSY2tD0eKA6gPS856Wp2Rkg4NFd-6Wi0Z33MFVyOkgvn68uB5MvdZ4ksaYikU7MT2tdZne8iV*3AhwU*-YB-i*-A-r*NDbEVIhLzzHxJSlH1z-Z-bf5--hbMBQ9-YBHvh*6RnacTjDTnpui3mHlKSlIxpAQ-hMaSxHEntuzBj6-CEzCSlBlHLOl-wyz*45BlGcl8VxsyPS5hNlSxJA*WU3q8S2YOts-io2nKSXPQHvQHSup-vWIxXe*4B-YRGfd

https://schibir.github.io/tpp/game/?mode=replay&base64=~jLhR5pytkMetfuKJ3rqZA-5r6p0Rxe5IxO-Y1zuKkHZG9D8GeEzSKwk4zgJ4MF1AFQ0rdz45nHTObx4-P0myQvmvHEvE5L4fFS4Z4lE8z50KLYB-q7V---Hu*Opd890Gid5cK7LwhELP3PW-ISY8n0QQsgCJEOjDmSDiEdk5-a8tJ9si0NkJd*spe0ucRgZ1UafyDHXrp*kZozYNvT3*Lin4Hs9VS-3DlbbjyLFhJmiCY5c8WQ22McfkoNNblt3QvzXXR1qLmfobY8EFCIZa8gDo963okKNnMJsh6lNTokUMgdMwOkoEg6RD0A0yyuoSo05ILxJepXsP-V07rFCymMKaFoL2XFm3Szk2MDVLM4hGfAe1m81PuCh4XNdJvrKsWLLXxkq1-YP1lS50xJSQHvK2QZvs2QWgNQHxK2*-PZlJ1*2jHceZYe2DTWWkk0hAaSxJ9eZ0xaysr*Sva2lZxJSQHxayzZxaDNWVnsyz2io2lJ2QHvs2aZxscOS5ZZYH22UIN7p5uLL43xPZvp2lHCsAQHwxaSQ6*ja0cx7CUlSvpRaDaZ-Yq2lZlavQSxsSlZ34ToSlZ0ruDHhwzBYmGSaZNIxdfclZxH9sAlJ98ZxavlHb9-hsyKhkQS14SmHvp2eH-Pv0HlsfelIwZdqq

## URL parameters

| Parameter | Values | Description |
| --- | --- | --- |
| `mode` | `level`, `replay`, `bench` | Game mode. `bench` is a stress/benchmark mode. |
| `difficulty` | `0`–`15` | Difficulty value. The menu presets map to 0, 3, 7, and 10. |
| `twoplayers` | `true`, `false` | Enable local two-player mode. |
| `base64` | replay string | Replay data for `mode=replay`. |

## Setup

```bash
npm install
npm run build
npm run start
```

Then open http://localhost:8000 and choose a difficulty and player count.

Available scripts:

- `npm run lint` — run ESLint over `game/src`.
- `npm run babel` — transpile sources into `game/dist`.
- `npm run browserify` — bundle the game.
- `npm run build` — transpile, bundle, and minify.
- `npm run build-lint` — run lint before the production build.
- `npm run start` — serve the project locally on port 8000.

## License

MIT. See [LICENSE](LICENSE).
