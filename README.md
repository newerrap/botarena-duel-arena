# botarena-duel-arena

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/newerrap/botarena-duel-arena/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/newerrap/botarena-duel-arena/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

## What it is

BotArena is a replayable duel arena for autonomous bots. Two bots compete over a
deterministic sequence of 30 sealed-bid delivery orders, played twice with seats
swapped so neither bot is advantaged by going first. It is a single static HTML
file — no build step, no server, no network requests — that opens directly from
disk in a desktop browser.

## How to open

Double-click `game/index.html`, or open it directly in Chrome via `file://`.
No server is required. If you prefer serving it, any static file server works
equally well, e.g.:

```sh
npx http-server game
# or
python3 -m http.server --directory game
```

## Duel rules

- A duel consists of **exactly 30 delivery orders**, generated deterministically
  from a seed. Each order needs 1–5 capacity units and has a price ceiling of
  8–28 points.
- Each bot starts **each playing** with **24 capacity units**.
- For every order, both bots see the order's size, ceiling, and their own
  remaining capacity, then submit a hidden integer bid, or pass.
- A bid is **valid** iff: `bid > cost` (cost = `3 × size`), `bid <= ceiling`, and
  the bot's remaining capacity is at least `size`.
- The **lowest valid bid wins**. Equal valid bids are resolved by fixed seat
  priority: **Seat A always wins ties.**
- The winner spends `size` capacity and earns `bid − cost`. If neither bid is
  valid, the order is **unfilled** and nobody scores.
- The **same 30-order sequence is played twice**, with seats swapped (a bot that
  was Seat A in playing 1 is Seat B in playing 2, and vice versa). A bot's duel
  score is the **sum of its score across both playings**. The higher total wins
  the duel; equal totals are a **draw**.
- **Determinism:** the same seed with the same pair of bots always produces an
  identical duel log, byte for byte. Every screen shows the seed and an **FNV-1a
  (8 hex chars)** hash of the duel log so two runs can be verified as identical
  at a glance.

## Bot interface

A bot is a plain JavaScript function: `(state) => integer bid, or null to pass`.

```js
function botExample(state) {
  // state: {seed, orderIndex, ordersTotal, size, ceiling, cost,
  //         capacityLeft, ordersLeft, seat, playing, myScore}
  if (state.capacityLeft < state.size) return null; // cannot fulfil, pass
  const margin = state.ceiling - state.cost;
  if (margin < 2) return null; // too thin, pass
  return state.cost + 1; // bid just above cost
}
```

| field | meaning |
| --- | --- |
| `seed` | the duel's seed (number) |
| `orderIndex` | 0..29, position in the 30-order sequence |
| `ordersTotal` | always 30 |
| `size` | 1..5, capacity units this order needs |
| `ceiling` | 8..28, max price this order pays |
| `cost` | `3 * size`, the break-even bid |
| `capacityLeft` | this bot's own remaining capacity (starts at 24 each playing) |
| `ordersLeft` | orders remaining, including this one |
| `seat` | `'A'` or `'B'` — this bot's seat in this playing |
| `playing` | `1` or `2` — which of the two seat-swapped playings |
| `myScore` | this bot's own cumulative score so far (the opponent's score and capacity are never visible) |

Built-in bots (`game/index.html`, object `BOTS`):

- **Sprint** — bids low (`cost+1`/`cost+2`) to win volume.
- **Marge** — bids for margin (near ceiling), passes thin orders.
- **Taktik v1** / **Taktik v2** — adapt bidding to remaining capacity vs. orders
  left (conserve when capacity is scarce, go aggressive when it's plentiful);
  v1 and v2 use different aggression parameters, for side-by-side comparison.
- **Zufall-fix** — seeded pseudo-random bid in the valid range, deterministic
  from `seed + orderIndex + seat + playing` (no `Math.random`).
- **Waechter** — balanced mid-margin bot, aims for the midpoint between cost
  and ceiling.

## How to add a bot

1. Write a function `(state) => integer | null` following the interface above.
2. Register it in the `BOTS` object in `game/index.html`:
   ```js
   const BOTS = {
     // ...
     "My Bot": myBotFunction,
   };
   ```
3. It immediately becomes selectable in every screen (Arena, Replay,
   Leaderboard, Version Compare).

## Determinism & hash

Every duel log is hashed with **FNV-1a** over a canonical, order-independent
string built from the seed, both bot names, every row of both playings, and
the final totals/result (see `duelLogCanonicalString` / `duelLogHash` in
`game/index.html`). The same seed and bot pair always yields the same 8-character
hex hash — shown prominently on the Arena and Replay screens — so a duel can be
verified as reproduced exactly.

## Export / import format

The Developer screen can export the currently loaded duel as JSON
(`exportDuelLogJSON`), downloaded via a `Blob` URL, and import a duel log back
(`importDuelLogJSON`), which validates its schema and hash before loading it
into the Replay screen. Shape:

```json
{
  "schema": "botarena/duel-log/v1",
  "seed": 424242,
  "nameA": "Sprint",
  "nameB": "Taktik v1",
  "hash": "a1b2c3d4",
  "orders": [ { "size": 3, "ceiling": 19, "cost": 9 }, "... 30 entries" ],
  "playing1": { "rows": [ "... 30 rows ..." ], "scoreA": 0, "scoreB": 0, "wonA": 0, "wonB": 0, "capLeftA": 0, "capLeftB": 0 },
  "playing2": { "rows": [ "... 30 rows ..." ], "scoreA": 0, "scoreB": 0, "wonA": 0, "wonB": 0, "capLeftA": 0, "capLeftB": 0 },
  "totalA": 0,
  "totalB": 0,
  "result": "A"
}
```

Importing re-derives the hash from the content and refuses the file if it does
not match what is recorded, so a tampered or corrupted log is caught immediately.

## Screens

- **Arena** — pick Bot A / Bot B / seed, start a new duel; big seed + hash
  banner; live scoreboards (score, capacity bar, orders won); current-order
  card with both hidden bids revealed; step/play controls; full 60-row order
  table across both playings.
- **Replay** — load any seed/bot pair, step through order by order with a
  slider; large seed + hash banner; a plain-language "why" panel explaining
  each order's outcome (who bid what, why one bid beat the other, tie-break,
  invalid reasons, or unfilled).
- **Leaderboard** — round-robin: every bot pair plays both seat orders across a
  fixed seed set (seeds 1–5 per pairing); ranked by league points (win 3 / draw
  1 / loss 0), then average score.
- **Version Compare** — Taktik v1 vs Taktik v2 against the same three opponents
  and seeds; score/diff/result per matchup, plus every individual order where
  the outcome changed between the two versions.
- **Developer** — the bot interface docs and example above, the state-field
  table, and the JSON export/import tools.

Every screen also supports URL-hash presets for repeatable screenshots, e.g.
`#screen=arena&seed=424242&a=Sprint&b=Taktik%20v1&step=37`.

## Testing

```sh
node test.mjs
```

`test.mjs` extracts the engine code from `game/index.html` and runs it in a
Node `vm` context with no `document`, so only the pure duel engine executes. It
asserts the 30-order structure and value ranges, determinism, that capacity
never goes negative, that winners always earn `bid − cost`, the seat-A tie
rule, the seat-swapped double playing, and leaderboard/comparison consistency.
