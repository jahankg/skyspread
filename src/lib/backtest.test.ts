import { asOf, productAt, runBacktest, simulateTrade, type ItemSeries } from './backtest'
import type { HistoryPoint } from './history'
import { DEFAULT_SETTINGS } from './score'
import { product } from '../test/fixtures'

const H = 3600
const pt = (time: number, bid: number, ask: number, vol = 168_000): HistoryPoint => ({
  time,
  bid,
  ask,
  bidHigh: bid,
  bidLow: bid,
  askHigh: ask,
  askLow: ask,
  buysWeek: vol,
  sellsWeek: vol,
})

/** 2-hourly bars for `hours`, with prices from fn(hour). */
function series(id: string, hours: number, fn: (h: number) => [number, number]): ItemSeries {
  const points: HistoryPoint[] = []
  for (let h = 0; h <= hours; h += 2) points.push(pt(h * H, ...fn(h)))
  return { product: product({ id, name: id }), points }
}

const settings = { ...DEFAULT_SETTINGS, tax: 0, budget: 1e9 }

describe('asOf / productAt', () => {
  const s = series('A', 10, () => [100, 120])
  it('takes the last point at or before t', () => {
    expect(asOf(s.points, 3 * H)!.time).toBe(2 * H)
    expect(asOf(s.points, -1)).toBeNull()
  })

  it('uses history for price and volume, and leaves the book empty', () => {
    const p = productAt(s, 4 * H)!
    expect(p).toMatchObject({ bid: 100, ask: 120, bids: [], instaBuysWeek: 168_000 })
  })

  it('refuses stale data', () => {
    expect(productAt(s, 20 * H)).toBeNull()
  })
})

describe('simulateTrade', () => {
  it('fills both sides in a steady market', () => {
    const s = series('A', 10, () => [100, 120])
    const t = simulateTrade(s, 0, 4, 10, 100.1, 119.9, 0)
    expect(t.outcome).toBe('target')
    expect(t.pnl).toBeCloseTo(10 * (119.9 - 100.1))
  })

  it('never fills the buy if the market runs away above it', () => {
    const s = series('A', 10, (h) => [100 + h * 10, 130 + h * 10])
    expect(simulateTrade(s, 0, 4, 10, 100.1, 129.9, 0).outcome).toBe('unfilled')
  })

  it('dumps at the bid when the sell side never gets there', () => {
    const s = series('A', 10, (h) => (h === 0 ? [100, 120] : [80, 90]))
    const t = simulateTrade(s, 0, 4, 10, 100.1, 119.9, 0)
    expect(t.outcome).toBe('dumped')
    expect(t.pnl).toBeCloseTo(10 * (80 - 100.1))
  })
})

describe('runBacktest', () => {
  // steady item: always 100/120. pumped item: normally 100/110, spikes to 160/200 at hour 30 then collapses
  const steady = series('STEADY', 72, () => [100, 120])
  const pumped = series('PUMPED', 72, (h) => (h === 30 ? [160, 200] : [100, 110]))

  it('the pump guard skips the pump, the unguarded screener eats it', () => {
    const smart = runBacktest([steady, pumped], { settings, horizonHours: 2, picks: 2, strategy: 'screener' })
    const naive = runBacktest([steady, pumped], { settings, horizonHours: 2, picks: 2, strategy: 'no-guard' })
    expect(smart.trades.some((t) => t.itemId === 'PUMPED' && t.time === 30 * H)).toBe(false)
    expect(naive.trades.some((t) => t.itemId === 'PUMPED' && t.time === 30 * H && t.pnl < 0)).toBe(true)
    expect(smart.stats.totalPnl).toBeGreaterThan(naive.stats.totalPnl)
  })

  it('starts a day in and stops a horizon before the end', () => {
    const r = runBacktest([steady], { settings, horizonHours: 4, picks: 1, strategy: 'screener' })
    expect(r.equity[0].time).toBe(24 * H)
    expect(r.equity.at(-1)!.time).toBeLessThanOrEqual(68 * H)
  })

  it('stats add up', () => {
    const r = runBacktest([steady, pumped], { settings, horizonHours: 4, picks: 2, strategy: 'no-guard' })
    expect(r.stats.totalPnl).toBeCloseTo(r.trades.reduce((a, t) => a + t.pnl, 0))
    expect(r.stats.winRate).toBeGreaterThan(0)
    expect(r.stats.winRate).toBeLessThanOrEqual(1)
    expect(r.equity.at(-1)!.value).toBeCloseTo(r.stats.totalPnl)
  })

  it('random is reproducible with a seed', () => {
    const a = runBacktest([steady, pumped], { settings, horizonHours: 4, picks: 1, strategy: 'random', seed: 3 })
    const b = runBacktest([steady, pumped], { settings, horizonHours: 4, picks: 1, strategy: 'random', seed: 3 })
    expect(a.trades.map((t) => t.itemId)).toEqual(b.trades.map((t) => t.itemId))
  })

  it('handles no data', () => {
    expect(runBacktest([], { settings, horizonHours: 4, picks: 1, strategy: 'screener' }).stats.periods).toBe(0)
  })
})
