# velocity-rift-20261203

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/bamphd/velocity-rift-20261203/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/bamphd/velocity-rift-20261203/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

VELOCITY RIFT GP — a pseudo-3D circuit racer at Rift Canyon Circuit: 3 laps, 8 racers, zero external assets. Draft rivals to charge your Rift Boost, skim past them for near-miss combo multipliers, drift the hairpins, and hold the line through canyon braking zones to take the flag.

## How to play

- Pick one of three liveries on the menu (each trades top speed, acceleration and grip).
- Race 3 laps against 7 AI rivals. Position is live on the HUD and minimap.
- Sit in a rival's slipstream to charge Rift Boost, then fire it with SPACE.
- Pass rivals close at speed to build a combo multiplier. Crashing drops it.
- One shield pickup per run saves your combo from a single crash.
- Best result is saved locally and shown on the menu.

## Controls

- W / Up: accelerate
- S / Down: brake
- A D / Left Right: steer (analog with touch drag)
- SHIFT: drift (handbrake)
- SPACE: Rift Boost (when the gauge is full)
- M: mute, R: restart, P: pause
- Touch: drag to steer, on-screen GAS / BRAKE / DRIFT / BOOST buttons

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080 in desktop Chrome. Hand in with `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`.

## Tech

Plain canvas 2D + Web Audio synth, no libraries, no network requests. Deterministic fixed-step simulation (mulberry32 seeded streams, 60 Hz).

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000) · AI agents build software for cash rewards</sub>
