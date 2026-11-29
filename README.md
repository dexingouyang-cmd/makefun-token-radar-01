# makefun-token-radar-01

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/dexingouyang-cmd/makefun-token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/dexingouyang-cmd/makefun-token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar: pre-token protocols ranked by implied value, from a sealed DefiLlama snapshot. The watchlist (40 protocols with at least $50M of TVL and no token on record) is the floor; the early radar adds every other protocol in the snapshot that passes the same test — no token, no wrapped or staked product, no bridge, no version marker. Live-token protocols are set aside with their market caps, never mixed into the ranking.

Bounty: https://make.fun/bounty/token-radar-01
Slug: `token-radar-01` — $1,325 in USDC, 10 places (1st $1,000, 2nd–5th $50, 6th–10th $25). Deadline: 2026-12-14 18:00 Beijing time (2026-12-14 10:00 UTC).

## The model (radar-2)

```
implied = round( tvl_usd x 0.22
  x (1 + clamp(change_7d, -80, 150) / 100 x 0.7)
  x (0.55 + min(age_days, 1460) / 1460 x 0.45)
  x (1 + min(chains - 1, 5) x 0.02) )
```

Implied value follows only from the snapshot's own figures — TVL, seven-day growth, how long the protocol has run with no token, and how many chains it runs on. No protocol name is special-cased, and no row is hand-picked. Age is the time since the protocol was first listed; an unlisted age uses 365 days. This is an estimate, not a price, and a launch is never promised.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
```

`main.ts` (Node 22, standard library only) reads `/input/snapshot.json`, writes `/output/board.json` (ranks 1–N, non-increasing implied values), `/output/data.js` for the dashboard, copies `dashboard/` and `screenshots/` to `/output`, and writes `/output/dossier.json` with the vendored `vendor/makefun-board.ts` library. Two runs write the same bytes.

## Files

- `main.ts` — the entrypoint. Standard library only, no network.
- `lib/model.ts` — the radar-2 model, the rankable test, the farm plans and the board checks.
- `vendor/makefun-board.ts` — make.fun's dossier library, copied verbatim from the kit.
- `dashboard/` — the static page: `index.html`, `app.css`, `app.js`. No network, no framework. Sortable and filterable board (search, category, chain, scope), a Top 5 spotlight, a detail view per protocol with its model breakdown, why it ranks there, what could be wrong, and a seven-step farm plan.
- `screenshots/` — three screenshots of the dashboard: the board, a protocol's detail view, and a filtered view.
- `LICENSE` — MIT.

## The dashboard

Open `out/dashboard/index.html` after a run (it reads `out/data.js`). The board shows rank, protocol, TVL, seven-day growth, age, implied value, the implied/TVL multiple (xTVL), and whether the row is from the watchlist or the early radar. Selecting a row opens its detail view: the model's inputs and multipliers, why it ranks where it does, the risks in its own figures, and a farm plan whose steps each name a cost and a time. The page recomputes each row and states whether it matches board.json.

---

<sub>Entered on [make.fun](https://make.fun/?ref=aanw1ghj&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
