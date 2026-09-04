import { histogram, simulateFlip, type SimParams } from './montecarlo'
import { profitPerItem } from '../flip'

const base: SimParams = {
  qty: 100,
  bid: 100,
  ask: 120,
  tax: 0.0125,
  sigma: 0,
  buyRate: 10_000,
  sellRate: 10_000,
  horizonHours: 1,
  relist: true,
  paths: 200,
  seed: 1,
}

describe('simulateFlip', () => {
  it('with no volatility and plenty of flow, every path makes the calculator profit', () => {
    const r = simulateFlip(base)
    expect(r.pComplete).toBe(1)
    expect(r.mean).toBeCloseTo(100 * profitPerItem(100, 120), 6)
    expect(r.std).toBeCloseTo(0, 6)
    expect(r.pLoss).toBe(0)
    expect(r.var95).toBe(0)
  })

  it('is reproducible with a seed', () => {
    const p = { ...base, sigma: 0.05, buyRate: 50, sellRate: 50 }
    expect(simulateFlip(p).pnl).toEqual(simulateFlip(p).pnl)
    expect(simulateFlip({ ...p, seed: 2 }).pnl).not.toEqual(simulateFlip(p).pnl)
  })

  it('does nothing when there is no flow', () => {
    const r = simulateFlip({ ...base, buyRate: 0, sellRate: 0 })
    expect(r.mean).toBe(0)
    expect(r.avgBoughtFrac).toBe(0)
  })

  it('more volatility means a wider spread of outcomes', () => {
    const calm = simulateFlip({ ...base, sigma: 0.01, buyRate: 80, sellRate: 80, horizonHours: 4 })
    const wild = simulateFlip({ ...base, sigma: 0.2, buyRate: 80, sellRate: 80, horizonHours: 4 })
    expect(wild.std).toBeGreaterThan(calm.std)
    expect(wild.pLoss).toBeGreaterThanOrEqual(calm.pLoss)
  })

  it('a slow sell side leaves inventory to dump at the end', () => {
    const r = simulateFlip({ ...base, sellRate: 20 })
    expect(r.avgBoughtFrac).toBe(1)
    expect(r.avgSoldFrac).toBeLessThan(0.5)
    expect(r.pComplete).toBe(0)
  })

  it('stats are internally consistent', () => {
    const r = simulateFlip({ ...base, sigma: 0.1, buyRate: 60, sellRate: 60, horizonHours: 3, paths: 500 })
    expect(r.pnl).toHaveLength(500)
    expect(r.p05).toBeLessThanOrEqual(r.median)
    expect(r.median).toBeLessThanOrEqual(r.p95)
    expect(r.cvar95).toBeGreaterThanOrEqual(r.var95)
  })
})

describe('histogram', () => {
  it('bins every value', () => {
    const h = histogram([0, 1, 2, 3, 4, 5, 6, 7, 8, 10], 5)
    expect(h).toHaveLength(5)
    expect(h.reduce((s, b) => s + b.count, 0)).toBe(10)
    expect(h[4].count).toBe(2) // 8 and the max (10) land in the last bin
  })

  it('handles all-equal and empty input', () => {
    expect(histogram([3, 3, 3])).toEqual([{ x0: 3, x1: 3, count: 3 }])
    expect(histogram([])).toEqual([])
  })
})
