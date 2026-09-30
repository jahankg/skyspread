import { MAX_ORDER_UNITS } from './flip'
import type { HistoryPoint } from './history'
import { fairValue } from './historyCache'
import { mulberry32 } from './quant/stats'
import { SERIOUS, scoreProduct, type Flag, type ScoreSettings } from './score'
import type { Product } from './types'

/**
 * Walk-forward backtest of the screener.
 *
 * Every `horizon` hours we stand at time t with only the data known at t,
 * score every item the way the screener does (weekly volume and bid/ask as
 * of t, the pump guard's 24h median from the day before t), take the top
 * `picks`, and replay each as one flip over the next `horizon` hours along
 * the item's real price path (see simulateTrade). Position size is what the
 * screener would plan: your volume share for the horizon, capped by budget
 * and the order limit.
 *
 * What it can't see: order book depth (no history of it), so crowding and
 * the thin-top check are off; and how much of the flow you'd really get.
 */

export interface ItemSeries {
  product: Product
  points: HistoryPoint[]
}

export type Strategy = 'screener' | 'no-guard' | 'top-margin' | 'random'

export const STRATEGIES: { id: Strategy; name: string; note: string }[] = [
  { id: 'screener', name: 'Screener', note: 'Current scoring with the pump guard' },
  { id: 'no-guard', name: 'Screener, no pump guard', note: 'Same scoring without the 24h median check' },
  { id: 'top-margin', name: 'Biggest margin', note: 'Naive flipper: whatever has the widest spread' },
  { id: 'random', name: 'Random', note: 'Random items with a positive spread, as a baseline' },
]

export interface BacktestConfig {
  settings: ScoreSettings
  horizonHours: number
  picks: number
  strategy: Strategy
  seed?: number
}

export interface Trade {
  time: number
  itemId: string
  itemName: string
  units: number
  entry: number
  target: number
  exit: number | null
  pnl: number
  cost: number
  outcome: 'target' | 'dumped' | 'unfilled'
  flags: Flag[]
}

export interface BacktestResult {
  trades: Trade[]
  /** cumulative P&L after each rebalance, unix seconds */
  equity: { time: number; value: number }[]
  stats: {
    totalPnl: number
    filled: number
    winRate: number
    /** average P&L over cost per filled trade */
    avgReturn: number
    hitTarget: number
    maxDrawdown: number
    periods: number
  }
}

const H = 3600

/** Last point at or before t (unix seconds), by binary search. */
export function asOf(points: HistoryPoint[], t: number): HistoryPoint | null {
  let lo = 0
  let hi = points.length - 1
  let found: HistoryPoint | null = null
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (points[mid].time <= t) {
      found = points[mid]
      lo = mid + 1
    } else hi = mid - 1
  }
  return found
}

/** The item as the screener would have seen it at t. Book depth isn't in the history, so it's left empty. */
export function productAt(s: ItemSeries, t: number): Product | null {
  const pt = asOf(s.points, t)
  // a stale point (no sample for 6h) means we don't really know the price at t
  if (!pt || t - pt.time > 6 * H) return null
  return {
    ...s.product,
    bid: pt.bid,
    ask: pt.ask,
    bids: [],
    asks: [],
    instaBuysWeek: pt.buysWeek ?? s.product.instaBuysWeek,
    instaSellsWeek: pt.sellsWeek ?? s.product.instaSellsWeek,
  }
}

/**
 * Replays one flip opened at t against the item's real samples, the way
 * people actually flip:
 *
 *  - buy order at bid + 0.1. Between samples it fills at your share of the
 *    insta-sell flow while it's still the top bid. If the market bid moves
 *    above it, you relist one tick above the new bid.
 *  - bought units go up as a sell offer at ask - 0.1 and fill at your share
 *    of the insta-buy flow while it's the cheapest offer. If someone lists
 *    below you, you relist one tick under them. That's how a falling price
 *    eats into the profit.
 *  - at the end, unfilled buys are cancelled and anything still held is
 *    dumped into the bid.
 *
 * Judged on sample closes (2-hour bars on Coflnet's week view), so it can't
 * see moves inside a bar.
 */
export function simulateTrade(
  s: ItemSeries,
  t: number,
  horizonHours: number,
  units: number,
  entry: number,
  target: number,
  tax: number,
  flags: Flag[] = [],
  rates: { buy: number; sell: number } = { buy: Infinity, sell: Infinity },
): Trade {
  const window = s.points.filter((p) => p.time > t && p.time <= t + horizonHours * H)
  const base = { time: t, itemId: s.product.id, itemName: s.product.name, units, entry, target, flags }
  if (!units || !window.length) return { ...base, units: 0, exit: null, pnl: 0, cost: 0, outcome: 'unfilled' }

  let buyAt = entry
  let sellAt = target
  let toBuy = units
  let held = 0
  let cost = 0
  let proceeds = 0
  let sold = 0
  let prev = t

  for (const p of window) {
    const dt = (p.time - prev) / H
    prev = p.time
    // the book moved since our last look: chase it, like you would in-game
    if (toBuy > 0 && p.bid > buyAt) buyAt = round(p.bid + 0.1)
    if (p.ask < sellAt) sellAt = round(p.ask - 0.1)

    const bought = Math.min(toBuy, Math.floor(rates.buy * dt))
    toBuy -= bought
    held += bought
    cost += bought * buyAt

    const n = Math.min(held, Math.floor(rates.sell * dt))
    held -= n
    sold += n
    proceeds += n * sellAt * (1 - tax)
  }

  const filledUnits = units - toBuy
  if (!filledUnits) return { ...base, units: 0, exit: null, pnl: 0, cost: 0, outcome: 'unfilled' }
  const last = window[window.length - 1]
  const dumped = held * last.bid * (1 - tax)
  const pnl = proceeds + dumped - cost
  return {
    ...base,
    units: filledUnits,
    entry: cost / filledUnits,
    // average price we got out at, before tax
    exit: (proceeds / (1 - tax) + held * last.bid) / filledUnits,
    pnl,
    cost,
    outcome: held > 0 ? 'dumped' : 'target',
  }
}

const round = (x: number) => Math.round(x * 10) / 10

/**
 * First and last sample time across every series. A month of 30-minute bars
 * for 80 items is ~100k points, too many to spread into Math.min.
 */
export function timeSpan(series: ItemSeries[]): { from: number; to: number } | null {
  let from = Infinity
  let to = -Infinity
  for (const s of series) {
    if (!s.points.length) continue
    // points come sorted oldest first
    from = Math.min(from, s.points[0].time)
    to = Math.max(to, s.points[s.points.length - 1].time)
  }
  return from <= to ? { from, to } : null
}

/** Fisher-Yates on a copy. Sorting with a random comparator isn't a fair shuffle. */
function shuffle<T>(items: T[], rng: () => number): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

function maxDrawdown(equity: number[]): number {
  let peak = 0
  let worst = 0
  for (const v of equity) {
    peak = Math.max(peak, v)
    worst = Math.max(worst, peak - v)
  }
  return worst
}

export function runBacktest(series: ItemSeries[], cfg: BacktestConfig): BacktestResult {
  const { settings, horizonHours, picks, strategy } = cfg
  const rng = mulberry32(cfg.seed ?? 7)
  const span = timeSpan(series)
  if (!span) return { trades: [], equity: [], stats: emptyStats() }

  // need a day behind us for the pump guard's median, and a full horizon ahead
  const start = span.from + 24 * H
  const end = span.to - horizonHours * H
  const trades: Trade[] = []
  const equity: { time: number; value: number }[] = []
  let total = 0

  for (let t = Math.ceil(start / H) * H; t <= end; t += horizonHours * H) {
    const candidates = series
      .map((s) => {
        const p = productAt(s, t)
        if (!p) return null
        const fair = strategy === 'screener' ? (fairValue(s.points, t * 1000) ?? undefined) : undefined
        return { s, r: scoreProduct(p, settings, fair) }
      })
      .filter((x): x is NonNullable<typeof x> => x !== null && x.r.profit > 0)

    let chosen: typeof candidates
    if (strategy === 'top-margin') chosen = [...candidates].sort((a, b) => b.r.margin - a.r.margin)
    else if (strategy === 'random') chosen = shuffle(candidates, rng)
    else
      chosen = candidates
        .filter((c) => !c.r.flags.some((f) => SERIOUS.includes(f)))
        .sort((a, b) => b.r.score - a.r.score)

    for (const { s, r } of chosen.slice(0, picks)) {
      const units = Math.max(
        0,
        Math.min(
          Math.floor(r.throughput * settings.share * horizonHours),
          Math.floor(settings.budget / r.buyAt),
          MAX_ORDER_UNITS,
        ),
      )
      const p = productAt(s, t)!
      const trade = simulateTrade(s, t, horizonHours, units, r.buyAt, r.sellAt, settings.tax, r.flags, {
        buy: (p.instaSellsWeek / 168) * settings.share,
        sell: (p.instaBuysWeek / 168) * settings.share,
      })
      trades.push(trade)
      total += trade.pnl
    }
    equity.push({ time: t, value: total })
  }

  const filled = trades.filter((x) => x.outcome !== 'unfilled')
  const cost = filled.reduce((a, x) => a + x.cost, 0)
  return {
    trades,
    equity,
    stats: {
      totalPnl: total,
      filled: filled.length,
      winRate: filled.length ? filled.filter((x) => x.pnl > 0).length / filled.length : 0,
      avgReturn: cost > 0 ? filled.reduce((a, x) => a + x.pnl, 0) / cost : 0,
      hitTarget: filled.length ? filled.filter((x) => x.outcome === 'target').length / filled.length : 0,
      maxDrawdown: maxDrawdown(equity.map((e) => e.value)),
      periods: equity.length,
    },
  }
}

function emptyStats(): BacktestResult['stats'] {
  return { totalPnl: 0, filled: 0, winRate: 0, avgReturn: 0, hitTarget: 0, maxDrawdown: 0, periods: 0 }
}
