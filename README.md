# SkySpread

A market-making terminal for the Hypixel SkyBlock bazaar.

SkySpread scores every bazaar product on how profitable it is to flip right now and ranks them in a screener. Pick an item to get a candlestick chart, the live order book and calculators. A journal tracks your flips with P&L and outbid/undercut alerts. Everything runs in the browser on public data. Orders are still placed by hand in-game.

## Features

- **Screener** that ranks all ~2,000 products by expected coins per hour, with filters for volume, price and risk, plus a starred watchlist. It measures how often each item's best price gets beaten and favors items where your orders stay on top.
- **Candlestick chart** (1H / 1D / 1W / 1M) of the bid, ask or mid price, with a spread pane, live bid/ask lines and SkyBlock calendar events shaded behind the candles.
- **Order book** ladder with cumulative depth bars.
- **Flip calculator** that sizes a flip from your budget and how fast you want it filled. Click an order price to copy it, ready to type in-game.
- **Buyout calculator** for buying up the cheap end of the sell side and relisting higher: cost, breakeven price, time to sell and what a bailout would cost.
- **Quant tab** with volatility estimates, a mean-reversion (Ornstein–Uhlenbeck) fit, a Poisson fill-time model, Avellaneda–Stoikov quotes and a Monte Carlo simulation of the flip.
- **Backtest tab** that replays the screener over past data and compares it with simpler strategies.
- **Calendar tab** with the in-game clock, countdowns to every SkyBlock event, the items each event moves and how much they moved last time.
- **Flip journal** with realized and unrealized P&L, ROI, win rate, an equity curve, a per-item breakdown and CSV/JSON export. It can fill itself in from Minecraft's chat log.
- **Alerts** when one of your orders is outbid or undercut, or a watchlist item's margin crosses a threshold. Shown in the app, with optional desktop notifications.
- **Price history** from your own collectors: every item every ~5 minutes in Cloudflare R2, and minute-by-minute for the top items in D1. [Coflnet](https://sky.coflnet.com/) is the fallback, so neither is required.

## Requirements

- Node.js 22.5 or newer (the tests use the built-in `node:sqlite`)
- npm
- Optional: a Cloudflare account for deploying the site, the price recorder (D1) and the archive (R2)

## Getting started

```bash
git clone https://github.com/jahankg/skyspread.git
cd skyspread
npm install
npm run dev
```

Open http://localhost:5173. In development Vite proxies `/api/history` straight to Coflnet, so charts work without any Cloudflare setup.

## Commands

| Command                   | What it does                                                                      |
| ------------------------- | --------------------------------------------------------------------------------- |
| `npm run dev`             | Start the dev server                                                              |
| `npm run build`           | Typecheck and build the site into `dist/`                                         |
| `npm run preview`         | Serve the production build locally                                                |
| `npm test`                | Run the test suite once (`npm run test:watch` to keep it running)                 |
| `npm run typecheck`       | Typecheck everything without building                                             |
| `npm run format`          | Format with Prettier (`npm run format:check` only checks)                         |
| `npm run recorder:dev`    | Run the recorder Worker locally; trigger a run at `/__scheduled`                  |
| `npm run recorder:deploy` | Deploy the recorder Worker                                                        |
| `npm run collect`         | Snapshot every item into the archive                                              |
| `npm run compact`         | Roll a day of archive snapshots into per-item history                             |
| `npm run watch-bazaar`    | Record live order books to `.data/` (`npm run watch-bazaar -- 20` for 20 minutes) |
| `npm run beat-study`      | Study what predicts getting outbid or undercut in a recording                     |
| `npm run resting-orders`  | Replay set-and-forget orders over a recording                                     |

To try the archive without R2, point it at a local folder:

```bash
ARCHIVE_DIR=.data npm run collect   # run a few times, a few minutes apart
ARCHIVE_DIR=.data npm run dev       # /api/history now reads from .data
```

## How items are scored

Hypixel names the order book from the insta-buyer's side (`sell_summary` holds the buy orders). [`src/lib/bazaar.ts`](src/lib/bazaar.ts) translates that once. Everything after it uses market-maker terms: the **bid** is the best buy order and the **ask** is the best sell offer.

| Step          | Formula                                                                                                                                   |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Order prices  | buy at `bid + 0.1`, sell at `ask - 0.1`, so you're first in line                                                                          |
| Profit / item | `sellAt × (1 - tax) - buyAt`                                                                                                              |
| Throughput    | `min(insta-buys, insta-sells) / 168` units per hour; your orders fill from the other side's insta trades, so the slower side is the limit |
| Coins / hour  | `profit × min(throughput × share × time on top, budget / buyAt)`                                                                          |

The score starts at coins per hour and is then adjusted:

- **Volume:** multiplied by `throughput / (throughput + h)`, where `h` is the _Favor volume_ setting. Thin markets can't promise you your share of the flow.
- **Balance:** one-sided volume can leave you stuck with stock you can't sell, so the score is scaled by `0.5 + 0.5 × (smaller side / larger side)`.
- **Too good to be true:** a margin over 50% usually means a dead or manipulated item.
- **Thin top:** a token order far from the rest of the book makes the spread look better than it is.
- **Pump guard:** the top items are checked against their median price over the last day. If the price is well above it, or your buy order would be, the item is flagged as pumped and hidden by default. A market maker should buy below an item's normal price, not above it.

**Getting beaten.** Hypixel publishes a new order book every 20 seconds. A higher best bid or a lower best ask between two snapshots means someone placed a better order, because fills and cancels only move prices the other way. The app counts these for every item while it's open, corrects for several beats landing in one snapshot, and keeps a rolling rate over about the last hour. That rate gives the share of time your order is on top. It depends on the _Check every_ setting. _Never_ assumes you leave orders alone and get back to the front once the order ahead of you clears; [`scripts/restingOrders.ts`](scripts/restingOrders.ts) measured how long that takes on recorded data.

The full logic is in [`src/lib/score.ts`](src/lib/score.ts) and [`src/lib/undercuts.ts`](src/lib/undercuts.ts).

## Price history

The chart's history comes from the first source that covers enough of the range. The legend says which one it used.

1. **Recorder (D1):** a Cloudflare Cron Worker in `worker/` that saves minute-by-minute prices for the top 30 items, kept for 7 days. Thirty items fit D1's free tier of 100k row writes a day.
2. **Archive (R2):** `collector/` snapshots all ~1,800 active items every 5 minutes from a [GitHub Actions workflow](.github/workflows/collector.yml). Items are spread over 64 shard files by a hash of their id, which keeps the writes inside R2's free tier. A daily job rolls them into 30-minute bars kept for 31 days. 1M charts only exist here.
3. **Coflnet:** proxied by the Pages Function in [`functions/api/history`](functions/api/history/[item]/[range].ts), since Coflnet doesn't send CORS headers.

## Deploying

The site is built for Cloudflare Pages. Connect the repository in the Cloudflare dashboard with build command `npm run build` and output directory `dist`, or deploy from the CLI with `npx wrangler pages deploy dist`. The `functions/` folder is picked up automatically.

**Recorder (optional):**

```bash
npx wrangler d1 create skyspread    # paste the id into worker/wrangler.toml and wrangler.toml
npx wrangler d1 migrations apply skyspread --remote -c worker/wrangler.toml
npm run recorder:deploy
```

Then uncomment the `d1_databases` block in the root `wrangler.toml` so the site can read it.

**Archive (optional):**

1. Create an R2 bucket (for example `skyspread-archive`). Add a lifecycle rule that deletes objects under `shards/` after 14 days.
2. Create an R2 API token with read and write access to the bucket.
3. Add the repository secrets `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` and `R2_BUCKET`. The workflow starts collecting on its next run, and does nothing until they exist.
4. Uncomment the `r2_buckets` block in the root `wrangler.toml`.

## Project structure

```
src/
  components/      terminal panels, quant, calendar, backtest and journal pages
  hooks/           bazaar polling, history, journal, alerts, beat log, chat log
  lib/             API client, flip math, scoring, history, journal, alerts, backtest
  lib/quant/       stats, volatility, fills, Avellaneda–Stoikov, OU, Monte Carlo
  lib/calendar/    SkyBlock time, event schedule, event study, chart event bands
functions/         Cloudflare Pages Function for /api/history
server/            recorder, D1 and archive reads shared by the function and the Worker
worker/            the recorder Cron Worker
collector/         the all-items archive collector, compaction and storage adapters
migrations/        D1 schema
scripts/           tools for recording the live bazaar and studying it offline
tests/             tests for functions/, server/, worker/, collector/ and scripts/
```

Modules under `src/` have their tests next to them as `*.test.ts(x)`. D1 queries are tested against a real in-memory SQLite.

## Tips

- **Set your tax.** The bazaar charges 1.25% on sell offers, 1.125% or 1% with the Bazaar Flipper upgrades. Margins near the line flip from profit to loss on this.
- **Leave the app open.** Beat rates are estimated from the order book until an item has been watched for 10 minutes; a `~` in the _Beaten/h_ column marks an estimate.
- **Read the flags.** Hover an item's flags to see why it was marked down. Pumped items are hidden by default for a reason.
- **Back up the journal.** It lives in your browser's localStorage. Use _Export JSON_ every so often.
- **Auto-log your flips.** Point the journal at Minecraft's `logs/latest.log`. Chrome and Edge re-read it every couple of seconds; other browsers import it once. Importing the same log twice is harmless.
- **Treat the backtest as a comparison.** The absolute coins are optimistic; the gap between strategies is the signal.

## Credits

Live data comes from the [Hypixel API](https://api.hypixel.net/). Charts use [TradingView Lightweight Charts](https://www.tradingview.com/lightweight-charts/) (see [NOTICE](NOTICE)); the in-app credit is in the ⓘ menu in the header. Chat message formats follow the patterns in [SkyHanni](https://github.com/hannibal002/SkyHanni).

## License

[MIT](LICENSE)
