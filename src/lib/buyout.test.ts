import { buyThrough, dumpValue, hoursToSell, levelsWithin, relistProfit, suggestedRelist } from './buyout'

const lv = (pricePerUnit: number, amount: number) => ({ pricePerUnit, amount, orders: 1 })
// a thin stack of cheap offers, then a jump to 150
const asks = [lv(100, 2), lv(101, 3), lv(102, 5), lv(150, 10)]
const bids = [lv(95, 4), lv(90, 6), lv(80, 100)]
const TAX = 0.0125

describe('buyThrough', () => {
  it('adds up the cheapest levels and finds the new lowest offer', () => {
    const p = buyThrough(asks, 3, TAX)
    expect(p.units).toBe(10)
    expect(p.cost).toBe(200 + 303 + 510)
    expect(p.avgCost).toBeCloseTo(101.3)
    expect(p.topPrice).toBe(102)
    expect(p.nextAsk).toBe(150)
    expect(p.breakeven).toBeCloseTo(101.3 / (1 - TAX))
  })

  it('has no next offer after buying every visible level', () => {
    expect(buyThrough(asks, 10, TAX)).toMatchObject({ levels: 4, nextAsk: null })
  })

  it('buying nothing costs nothing', () => {
    expect(buyThrough(asks, 0, TAX)).toMatchObject({ units: 0, cost: 0, avgCost: 0 })
  })
})

test('levelsWithin stops before the level that would go over budget', () => {
  expect(levelsWithin(asks, 503)).toBe(2)
  expect(levelsWithin(asks, 502.9)).toBe(1)
  expect(levelsWithin(asks, 1e9)).toBe(4)
})

describe('suggestedRelist', () => {
  it('sits one tick under the next offer', () => {
    expect(suggestedRelist(asks, buyThrough(asks, 3, TAX))).toBe(149.9)
  })

  it('without a next offer, steps up by the gap the book had', () => {
    expect(suggestedRelist(asks, buyThrough(asks, 4, TAX))).toBe(151)
  })
})

test('relistProfit is proceeds after tax minus cost', () => {
  const p = buyThrough(asks, 3, TAX)
  const r = relistProfit(p, 149.9, TAX)
  expect(r.proceeds).toBeCloseTo(10 * 149.9 * (1 - TAX))
  expect(r.profit).toBeCloseTo(r.proceeds - 1013)
  expect(r.margin).toBeCloseTo(r.profit / 1013)
})

describe('dumpValue', () => {
  it('sells into the best bids first, after tax', () => {
    const d = dumpValue(bids, 10, TAX)
    expect(d.value).toBeCloseTo((4 * 95 + 6 * 90) * (1 - TAX))
    expect(d.unsold).toBe(0)
  })

  it('says how much the visible bids can not absorb', () => {
    expect(dumpValue([lv(95, 4)], 10, TAX).unsold).toBe(6)
  })
})

describe('hoursToSell', () => {
  it('is units over the demand left after competitors', () => {
    expect(hoursToSell(100, 50)).toBe(2)
    expect(hoursToSell(100, 50, 30)).toBe(5)
  })

  it('is null when competitors list faster than people buy', () => {
    expect(hoursToSell(100, 50, 60)).toBeNull()
  })
})
