import {
  DEFAULT_TAX,
  MAX_ORDER_UNITS,
  hourlyThroughput,
  marginPct,
  orderPrices,
  planFlip,
  profitPerItem,
  roundTick,
} from './flip'

describe('roundTick', () => {
  it('kills float noise', () => {
    expect(roundTick(1279 + 0.1)).toBe(1279.1)
    expect(roundTick(0.30000000000000004)).toBe(0.3)
  })
})

describe('orderPrices', () => {
  it('undercuts both sides by one tick', () => {
    expect(orderPrices(1279, 1418.8)).toEqual({ buyAt: 1279.1, sellAt: 1418.7 })
  })
})

describe('profitPerItem', () => {
  it('takes tax off the sell side only', () => {
    // sell 119.9 * 0.9875 = 118.40125, buy 100.1
    expect(profitPerItem(100, 120)).toBeCloseTo(18.30125, 5)
  })

  it('goes negative when the spread cannot cover tax', () => {
    expect(profitPerItem(100, 100.5)).toBeLessThan(0)
  })

  it('respects a custom tax rate', () => {
    expect(profitPerItem(100, 120, 0)).toBeCloseTo(19.8, 5)
  })

  it('returns 0 for an empty book side', () => {
    expect(profitPerItem(0, 120)).toBe(0)
    expect(profitPerItem(100, 0)).toBe(0)
  })
})

describe('marginPct', () => {
  it('is profit over buy price', () => {
    expect(marginPct(100, 120)).toBeCloseTo(profitPerItem(100, 120) / 100.1, 8)
  })

  it('is 0 with no bid', () => {
    expect(marginPct(0, 50)).toBe(0)
  })
})

describe('hourlyThroughput', () => {
  it('uses the slower side', () => {
    expect(hourlyThroughput(168_000, 336_000)).toBe(1000)
    expect(hourlyThroughput(336_000, 168_000)).toBe(1000)
  })
})

describe('planFlip', () => {
  const base = { bid: 100, ask: 120, throughput: 1000, share: 0.1 }

  it('is capped by volume share', () => {
    const plan = planFlip({ ...base, budget: 1e9 })
    expect(plan.units).toBe(100)
    expect(plan.fillHours).toBeCloseTo(1)
  })

  it('is capped by budget', () => {
    const plan = planFlip({ ...base, budget: 1001 })
    expect(plan.units).toBe(10)
    expect(plan.cost).toBeCloseTo(1001)
  })

  it('never exceeds the bazaar order limit', () => {
    const plan = planFlip({ ...base, budget: 1e12, throughput: 1e9, share: 1 })
    expect(plan.units).toBe(MAX_ORDER_UNITS)
  })

  it('reports infinite fill time with no volume', () => {
    const plan = planFlip({ ...base, budget: 1000, throughput: 0 })
    expect(plan.units).toBe(0)
    expect(plan.fillHours).toBe(Infinity)
  })

  it('profit lines up with per-item profit', () => {
    const plan = planFlip({ ...base, budget: 1e9, tax: DEFAULT_TAX })
    expect(plan.profit).toBeCloseTo(plan.units * profitPerItem(100, 120), 6)
  })
})
