/**
 * Price history comes from Coflnet since Hypixel only gives the current
 * snapshot. Coflnet doesn't send CORS headers, so the browser goes through
 * our own /api/history proxy (a Cloudflare Pages Function in prod, the Vite
 * proxy in dev).
 */

/** month only comes from our own archive, Coflnet doesn't serve it */
export type HistoryRange = 'hour' | 'day' | 'week' | 'month'

/**
 * One Coflnet sample. "buy" is the insta-buy price (our ask), "sell" is
 * insta-sell (our bid). The min/max fields only exist on the aggregated
 * ranges (day, week), the raw hourly samples don't have them.
 */
export interface RawHistoryPoint {
  timestamp: string
  buy: number
  sell: number
  maxBuy?: number
  minBuy?: number
  maxSell?: number
  minSell?: number
  buyVolume?: number
  sellVolume?: number
  buyMovingWeek?: number
  sellMovingWeek?: number
}

/** Coflnet sometimes sends 0 for a missing min, so treat 0/undefined as "use the close". */
function orClose(v: number | undefined, close: number): number {
  return v && Number.isFinite(v) ? v : close
}

export interface HistoryPoint {
  /** unix seconds */
  time: number
  bid: number
  ask: number
  bidHigh: number
  bidLow: number
  askHigh: number
  askLow: number
  /** rolling 7-day insta-buys / insta-sells at this point, when the source has them */
  buysWeek?: number
  sellsWeek?: number
}

export interface Candle {
  time: number
  open: number
  high: number
  low: number
  close: number
}

export interface SpreadBar {
  time: number
  /** (ask - bid) / bid at the close of the bucket */
  value: number
}

export type PriceSide = 'bid' | 'ask' | 'mid'

/** Timeframe buttons. Each maps to a Coflnet range plus a candle size that gives ~60-100 candles. */
export const TIMEFRAMES = [
  { label: '1H', range: 'hour', interval: 60 },
  { label: '1D', range: 'day', interval: 15 * 60 },
  { label: '1W', range: 'week', interval: 2 * 60 * 60 },
  { label: '1M', range: 'month', interval: 8 * 60 * 60 },
] as const satisfies readonly { label: string; range: HistoryRange; interval: number }[]

export type Timeframe = (typeof TIMEFRAMES)[number]

/** Coflnet timestamps are UTC but come without a Z, so Date would read them as local time. */
export function parseTimestamp(ts: string): number {
  const iso = /[zZ]|[+-]\d\d:?\d\d$/.test(ts) ? ts : `${ts}Z`
  return Math.floor(Date.parse(iso) / 1000)
}

/** Converts Coflnet samples and sorts them oldest first. Drops anything with a broken price. */
export function normalizeHistory(raw: RawHistoryPoint[]): HistoryPoint[] {
  return raw
    .map((r) => ({
      time: parseTimestamp(r.timestamp),
      bid: r.sell,
      ask: r.buy,
      bidHigh: Math.max(orClose(r.maxSell, r.sell), r.sell),
      bidLow: Math.min(orClose(r.minSell, r.sell), r.sell),
      askHigh: Math.max(orClose(r.maxBuy, r.buy), r.buy),
      askLow: Math.min(orClose(r.minBuy, r.buy), r.buy),
      ...(r.buyMovingWeek !== undefined ? { buysWeek: r.buyMovingWeek } : {}),
      ...(r.sellMovingWeek !== undefined ? { sellsWeek: r.sellMovingWeek } : {}),
    }))
    .filter((p) => Number.isFinite(p.time) && p.bid > 0 && p.ask > 0 && Number.isFinite(p.bidHigh + p.askHigh))
    .sort((a, b) => a.time - b.time)
}

/** Where the history came from: our own D1 recorder or the Coflnet fallback. */
export type HistorySource = 'recorder' | 'archive' | 'coflnet'

export async function fetchHistory(
  id: string,
  range: HistoryRange,
  fetchFn: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<{ points: HistoryPoint[]; source: HistorySource }> {
  const res = await fetchFn(`/api/history/${encodeURIComponent(id)}/${range}`, { signal })
  if (!res.ok) throw new Error(`history request failed (${res.status})`)
  // the vite dev proxy goes straight to coflnet and doesn't set the header
  const header = res.headers.get('x-history-source')
  const source: HistorySource = header === 'recorder' || header === 'archive' ? header : 'coflnet'
  return { points: normalizeHistory(await res.json()), source }
}

function sideValues(p: HistoryPoint, side: PriceSide): { close: number; high: number; low: number } {
  if (side === 'bid') return { close: p.bid, high: p.bidHigh, low: p.bidLow }
  if (side === 'ask') return { close: p.ask, high: p.askHigh, low: p.askLow }
  return { close: (p.bid + p.ask) / 2, high: (p.bidHigh + p.askHigh) / 2, low: (p.bidLow + p.askLow) / 2 }
}

/**
 * Buckets samples into OHLC candles of `interval` seconds. Open is the
 * previous candle's close when there is one, so the chart doesn't show fake
 * gaps between candles.
 */
export function toCandles(points: HistoryPoint[], side: PriceSide, interval: number): Candle[] {
  const candles: Candle[] = []
  let cur: Candle | null = null

  for (const p of points) {
    const t = Math.floor(p.time / interval) * interval
    const v = sideValues(p, side)
    if (!cur || cur.time !== t) {
      const open: number = cur ? cur.close : v.close
      cur = { time: t, open, high: Math.max(open, v.high), low: Math.min(open, v.low), close: v.close }
      candles.push(cur)
    } else {
      cur.high = Math.max(cur.high, v.high)
      cur.low = Math.min(cur.low, v.low)
      cur.close = v.close
    }
  }
  return candles
}

/** Spread at the end of each bucket, as a fraction of the bid. */
export function toSpreadBars(points: HistoryPoint[], interval: number): SpreadBar[] {
  const bars: SpreadBar[] = []
  for (const p of points) {
    const t = Math.floor(p.time / interval) * interval
    const value = (p.ask - p.bid) / p.bid
    if (bars.length && bars[bars.length - 1].time === t) bars[bars.length - 1].value = value
    else bars.push({ time: t, value })
  }
  return bars
}
