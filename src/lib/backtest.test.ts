import { asOf, productAt, runBacktest, simulateTrade, timeSpan, type ItemSeries } from './backtest'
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
  const flow = { buy: 100, sell: 100 } // units/hour

  it('fills both sides in a steady market and books the spread', () => {
    const s = series('A', 10, () => [100, 120])
    const t = simulateTrade(s, 0, 4, 100, 100.1, 119.9, 0, [], flow)
    expect(t.outcome).toBe('target')
    expect(t.units).toBe(100)
    expect(t.pnl).toBeCloseTo(100 * (119.9 - 100.1))
  })

  it('chases a rising market, buying higher than planned', () => {
    const s = series('A', 10, (h) => [100 + h * 10, 130 + h * 10])
    const t = simulateTrade(s, 0, 4, 100, 100.1, 129.9, 0, [], { buy: 50, sell: 0 })
    expect(t.entry).toBeGreaterThan(100.1)
  })

  it('relists under a falling ask, and dumps what is left at the end', () => {
    // price slides after entry; sell side only clears half the stock
    const s = series('A', 10, (h) => (h === 0 ? [100, 120] : [90, 105]))
    const t = simulateTrade(s, 0, 4, 400, 100.1, 119.9, 0, [], { buy: 1000, sell: 50 })
    expect(t.outcome).toBe('dumped')
    expect(t.pnl).toBeLessThan(0)
    expect(t.exit).toBeGreaterThan(90) // part sold at the relisted 104.9, part dumped at 90
  })

  it('size is limited by flow over the horizon', () => {
    const s = series('A', 10, () => [100, 120])
    expect(simulateTrade(s, 0, 4, 1000, 100.1, 119.9, 0, [], { buy: 10, sell: 10 }).units).toBe(40)
  })

  it('nothing happens with no flow', () => {
    const s = series('A', 10, () => [100, 120])
    expect(simulateTrade(s, 0, 4, 10, 100.1, 119.9, 0, [], { buy: 0, sell: 0 }).outcome).toBe('unfilled')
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

  it('random picks every item over enough periods', () => {
    const r = runBacktest([steady, pumped], { settings, horizonHours: 2, picks: 1, strategy: 'random', seed: 3 })
    expect(new Set(r.trades.map((t) => t.itemId))).toEqual(new Set(['STEADY', 'PUMPED']))
  })

  it('handles no data', () => {
    expect(runBacktest([], { settings, horizonHours: 4, picks: 1, strategy: 'screener' }).stats.periods).toBe(0)
  })
})

describe('timeSpan', () => {
  it('spans the earliest and latest sample of any series', () => {
    const a = series('A', 10, () => [1, 2])
    const b = series('B', 30, () => [1, 2])
    b.points = b.points.slice(5)
    expect(timeSpan([b, a])).toEqual({ from: 0, to: 30 * H })
  })

  it('is null without any points', () => {
    expect(timeSpan([])).toBeNull()
    expect(timeSpan([{ ...series('A', 1, () => [1, 2]), points: [] }])).toBeNull()
  })
})
