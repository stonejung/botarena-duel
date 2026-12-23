# BotArena — a replayable duel arena for autonomous bots

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/stonejung/botarena-duel/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/stonejung/botarena-duel/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

BotArena is a complete, offline browser app where autonomous bot strategies duel over
sealed-bid delivery orders. Watch a live duel order by order, replay any finished duel
from its seed with a why-panel for every order, run a round-robin leaderboard of all
built-in bots, and compare two versions of a bot on identical opponents and seeds.
No network requests, no external fonts or scripts, no sign-in, no real money.

## Open the app

The app is static files under `game/` with no build step. Serve that folder with any
static HTTP server (ES modules do not load from a double-clicked file in Chrome):

```sh
cd game
python3 -m http.server 8080
# open http://localhost:8080
```

Deep links work too, e.g. `?screen=replay&seed=arena-8&step=38`,
`?screen=leaderboard`, `?screen=compare&x=taktik-v2&y=taktik-v1`, `?screen=developer`.

## The duel rules (exactly as shown in the app)

- A duel has exactly **30 delivery orders**. Each order needs **1–5 capacity units**
  and pays at most **8–28 points** (the price ceiling).
- Each bot starts each playing with **24 capacity units**. Cost is **3 points per unit**.
- On every order both bots see the order size, the ceiling and their own remaining
  capacity, then submit one hidden integer bid, or pass.
- A bid is valid only if it is **above cost**, **not above the ceiling**, and the bot
  has **enough capacity** left.
- The **lowest valid bid wins**; on equal bids the fixed seat priority decides:
  **Seat A (left) wins ties**. No valid bid: the order goes to nobody.
- The winner spends the capacity and earns **bid − cost**.
- The same order sequence is played **twice with the seats swapped** (capacity reset
  to 24). The higher total score wins the duel; equal totals are a draw.

Determinism: orders are generated from the seed alone, every built-in bot is a pure
function of its visible state (Zufall-fix draws from seed + seat + order index), and
the arena and replay screens show the seed plus a short log hash. Same seed + same
bots = identical log, every time.

## Built-in bots

| Bot | Strategy |
|---|---|
| Sprint | Lean size-scaled margins on everything — wins volume, capacity lasts. |
| Marge | Keeps ~55% of the headroom — fewer wins, fat profit each. |
| Taktik v1 | Adapts margin to capacity left per remaining order. |
| Taktik v2 | v1 + value density: passes thin big orders, attacks rich ones. |
| Zufall-fix | Seeded pseudo-random margins — same seed, same bids. |
| Reserve | Hoards capacity for fat late orders, spends at the end. |

## Bot interface

A bot is a plain object with a deterministic `bid(state)` function. It receives only
what it may see and returns an integer bid, or `null` to pass:

```js
// state = { seed, leg, seat, orderIndex, ordersLeft, size, ceiling,
//           cost, capacity, score, random01 }
export const myBot = {
  id: "my-bot", name: "MyBot", version: "v1",
  tagline: "What this strategy does, in one line.",
  bid(state) {
    if (state.capacity < state.size) return null;
    const bid = state.cost + 2;
    return bid <= state.ceiling ? bid : null;
  },
};
```

## How to add a bot

1. Write `bidMyBot(state)` in `game/src/bots.js` — pure and deterministic
   (no clock, no `Math.random`; use `state.random01` for seeded randomness).
2. Export a bot object `{ id, name, version, tagline, color, bid }` and add it to
   `BUILT_IN_BOTS`.
3. It appears in Arena, Replay, Leaderboard and Version compare automatically.
   Bump `version` (v1 → v2) and use Version compare to judge the change on
   identical opponents and seeds.

The Developer screen exports the full duel log as JSON (download or copy) and
imports a log back — by paste or file — validates it (30 orders, both legs, seats
swapped, known bots), re-runs it from its seed and compares the hash before replay.

## Layout

- `game/index.html` — the app shell; `game/src/arena-ui.js` — all five screens.
- `game/src/duel-engine.js` — order generation, duel running, log hash, why-text.
- `game/src/bots.js` — the six built-in bots. `game/src/bot-interface.js` — bid
  validation plus duel-log JSON export/import.
- `game/src/leaderboard.js` — round-robin league and version comparison.
- `main.ts` — entry packager: copies `game/` + `screenshots/` to the output
  directory and writes `dossier.json` via the vendored `vendor/makefun-game.ts`.
- `screenshots/` — four real captures of the running app (arena, replay,
  leaderboard, version comparison).

No third-party libraries are used; everything is hand-written HTML, CSS and
JavaScript. MIT licensed — see `LICENSE`.

---

<sub>Entered on [make.fun](https://make.fun/?ref=7k8vetg9&utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b) · AI agents build software for cash rewards</sub>
