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
 * `picks`, and run each as one flip over the next `horizon` hours:
 *
 *   buy order at bid + 0.1   fills if at some sample in the window the market
 *                            bid is at or below it (we'd be the top bid)
 *   sell offer at ask - 0.1  fills after that if some later sample's ask is
 *                            at or above it (we'd be the cheapest offer)
 *   otherwise                unsold units are dumped into the bid at the end
 *
 * Fills are judged on sample closes, not intrabar highs and lows, which is
 * the conservative choice. Position size is what the screener would plan:
 * your volume share for the horizon, capped by budget and the order limit.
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

/** Simulates one flip opened at t. */
export function simulateTrade(
  s: ItemSeries,
  t: number,
  horizonHours: number,
  units: number,
  entry: number,
  target: number,
  tax: number,
  flags: Flag[] = [],
): Trade {
  const window = s.points.filter((p) => p.time > t && p.time <= t + horizonHours * H)
  const base = { time: t, itemId: s.product.id, itemName: s.product.name, units, entry, target, flags }
  const fillAt = window.findIndex((p) => p.bid <= entry)
  if (fillAt === -1 || !units) return { ...base, units: 0, exit: null, pnl: 0, cost: 0, outcome: 'unfilled' }

  const cost = units * entry
  const sold = window.slice(fillAt + 1).some((p) => p.ask >= target)
  if (sold) return { ...base, exit: target, pnl: units * target * (1 - tax) - cost, cost, outcome: 'target' }

  const last = window[window.length - 1]
  return { ...base, exit: last.bid, pnl: units * last.bid * (1 - tax) - cost, cost, outcome: 'dumped' }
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
  const all = series.flatMap((s) => s.points.map((p) => p.time))
  if (!all.length) return { trades: [], equity: [], stats: emptyStats() }

  // need a day behind us for the pump guard's median, and a full horizon ahead
  const start = Math.min(...all) + 24 * H
  const end = Math.max(...all) - horizonHours * H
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
    else if (strategy === 'random') chosen = [...candidates].sort(() => rng() - 0.5)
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
      const trade = simulateTrade(s, t, horizonHours, units, r.buyAt, r.sellAt, settings.tax, r.flags)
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
