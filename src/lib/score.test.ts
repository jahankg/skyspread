import {
  DEFAULT_FILTERS,
  DEFAULT_SETTINGS as NEVER_RELIST,
  balance,
  competitionFactor,
  crowding,
  estimateBeats,
  liquidityFactor,
  netFillRate,
  scoreProduct,
  screen,
  thinTop,
  timeOnTop,
} from './score'
import { level, product } from '../test/fixtures'
import { correctedRate } from './undercuts'

// most of these tests are about the relisting model; never relisting has its own block below
const DEFAULT_SETTINGS = { ...NEVER_RELIST, relistMinutes: 5 }

describe('crowding', () => {
  it('counts orders near the best price and stops at the first level outside the band', () => {
    const levels = [level(1000, 10, 3), level(1001, 10, 2), level(1100, 10, 9)]
    expect(crowding(levels)).toBe(5)
  })

  it('is 0 for an empty side', () => {
    expect(crowding([])).toBe(0)
  })
})

describe('balance', () => {
  it('is 1 when both sides match', () => {
    expect(balance(500, 500)).toBe(1)
  })

  it('is the smaller side over the larger', () => {
    expect(balance(100, 400)).toBe(0.25)
    expect(balance(400, 100)).toBe(0.25)
  })

  it('is 0 with no volume', () => {
    expect(balance(0, 0)).toBe(0)
  })
})

describe('scoreProduct', () => {
  it('computes coins/hr from profit and capturable volume', () => {
    // throughput 1000/hr, 10% share -> 100 units/hr, budget is not the limit
    const r = scoreProduct(product(), DEFAULT_SETTINGS)
    expect(r.throughput).toBe(1000)
    expect(r.unitsPerHour).toBeCloseTo(100 * r.onTop)
    expect(r.coinsPerHour).toBeCloseTo(r.profit * r.unitsPerHour)
    expect(r.beats.measured).toBe(false)
    expect(r.flags).toEqual([])
  })

  it('uses measured beat rates when it has them', () => {
    const calm = scoreProduct(product(), DEFAULT_SETTINGS, undefined, { bid: 0, ask: 0 })
    const contested = scoreProduct(product(), DEFAULT_SETTINGS, undefined, { bid: 60, ask: 60 })
    expect(calm.beats).toMatchObject({ bid: 0, ask: 0, measured: true })
    expect(calm.onTop).toBe(1)
    expect(contested.onTop).toBeCloseTo(timeOnTop(60))
    expect(contested.score).toBeLessThan(calm.score / 2)
  })

  it('checking less often makes contested items worse', () => {
    const beats = { bid: 60, ask: 60 }
    const active = scoreProduct(product(), { ...DEFAULT_SETTINGS, relistMinutes: 1 }, undefined, beats)
    const afk = scoreProduct(product(), { ...DEFAULT_SETTINGS, relistMinutes: 15 }, undefined, beats)
    expect(afk.onTop).toBeLessThan(active.onTop)
    expect(afk.score).toBeLessThan(active.score)
  })

  it("being beaten doesn't matter when your budget, not the flow, is the limit", () => {
    // 1000/h flow, 10% share, but only budget for 5 units an hour
    const s = { ...DEFAULT_SETTINGS, budget: 500 }
    const calm = scoreProduct(product(), s, undefined, { bid: 0, ask: 0 })
    const contested = scoreProduct(product(), s, undefined, { bid: 30, ask: 30 })
    expect(contested.unitsPerHour).toBe(calm.unitsPerHour)
  })

  it('lets a small budget cap units/hr', () => {
    const r = scoreProduct(product(), { ...DEFAULT_SETTINGS, budget: 1001 })
    expect(r.unitsPerHour).toBeCloseTo(10)
  })

  it('flags an empty book and scores it 0', () => {
    const r = scoreProduct(product({ bid: 0, bids: [] }), DEFAULT_SETTINGS)
    expect(r.flags).toContain('no-book')
    expect(r.score).toBe(0)
  })

  it('flags a spread that does not cover tax', () => {
    const r = scoreProduct(product({ bid: 100, ask: 100.5 }), DEFAULT_SETTINGS)
    expect(r.flags).toContain('negative')
    expect(r.score).toBe(0)
  })

  it('flags thin and lopsided markets', () => {
    const r = scoreProduct(product({ instaBuysWeek: 100, instaSellsWeek: 10_000 }), DEFAULT_SETTINGS)
    expect(r.flags).toEqual(expect.arrayContaining(['thin', 'lopsided']))
  })

  it('cuts the score hard for suspicious margins', () => {
    const normal = scoreProduct(product({ bid: 100, ask: 140 }), DEFAULT_SETTINGS)
    const wide = scoreProduct(product({ bid: 100, ask: 400 }), DEFAULT_SETTINGS)
    expect(wide.flags).toContain('wide')
    // 400 has way more profit per item but should not win by the same factor
    expect(wide.score / normal.score).toBeLessThan(wide.profit / normal.profit)
  })

  it('ranks a crowded book below an otherwise identical quiet one', () => {
    const quiet = scoreProduct(product(), DEFAULT_SETTINGS)
    const crowded = scoreProduct(product({ bids: [level(100, 10, 40)], asks: [level(120, 10, 40)] }), DEFAULT_SETTINGS)
    expect(crowded.score).toBeLessThan(quiet.score)
  })
})

describe('getting beaten', () => {
  it('time on top falls as beats get more frequent', () => {
    expect(timeOnTop(0)).toBe(1)
    // beaten 12 times an hour, noticed 2.5 minutes later on average: on top 2/3 of the time
    expect(timeOnTop(12, 5)).toBeCloseTo(2 / 3)
    expect(timeOnTop(12, 1)).toBeGreaterThan(timeOnTop(12, 5))
  })

  it('a flip runs at the harmonic mean of both sides', () => {
    expect(competitionFactor({ bid: 0, ask: 0 })).toBe(1)
    const one = timeOnTop(24)
    expect(competitionFactor({ bid: 24, ask: 0 })).toBeCloseTo(2 / (1 / one + 1))
    // one badly contested side drags the whole flip down
    expect(competitionFactor({ bid: 120, ask: 0 })).toBeLessThan(0.5)
  })

  it('estimates more beats for a more crowded top of book', () => {
    expect(estimateBeats(0)).toBeGreaterThanOrEqual(0)
    expect(estimateBeats(30)).toBeGreaterThan(estimateBeats(3))
  })
})

describe('screen', () => {
  const items = [
    product({ id: 'A', name: 'Apple', bid: 100, ask: 130 }),
    product({ id: 'B', name: 'Banana', bid: 100, ask: 110 }),
    product({ id: 'C', name: 'Cactus', bid: 0, bids: [] }),
  ]

  it('sorts by score and hides broken books by default', () => {
    const rows = screen(items, DEFAULT_SETTINGS, DEFAULT_FILTERS)
    expect(rows.map((r) => r.product.id)).toEqual(['A', 'B'])
  })

  it('applies live beat rates and can sort least beaten first', () => {
    const watched = {
      A: { bidBeats: 30, askBeats: 30, bidUnits: 0, askUnits: 0, seconds: 3600 },
      B: { bidBeats: 0, askBeats: 0, bidUnits: 0, askUnits: 0, seconds: 3600 },
    }
    const rows = screen(items, DEFAULT_SETTINGS, DEFAULT_FILTERS, 'beaten', new Map(), watched)
    expect(rows.map((r) => r.product.id)).toEqual(['B', 'A'])
    expect(rows[1].beats).toMatchObject({ bid: correctedRate(30, 3600), ask: correctedRate(30, 3600), measured: true })
  })

  it('can show flagged rows', () => {
    const rows = screen(items, DEFAULT_SETTINGS, { ...DEFAULT_FILTERS, hideFlagged: false })
    expect(rows).toHaveLength(3)
  })

  it('searches by name or id', () => {
    expect(screen(items, DEFAULT_SETTINGS, { ...DEFAULT_FILTERS, query: 'ban' })).toHaveLength(1)
    expect(screen(items, DEFAULT_SETTINGS, { ...DEFAULT_FILTERS, query: 'a' })).toHaveLength(2)
  })

  it('filters by max price and min throughput', () => {
    expect(screen(items, DEFAULT_SETTINGS, { ...DEFAULT_FILTERS, maxPrice: 50 })).toHaveLength(0)
    expect(screen(items, DEFAULT_SETTINGS, { ...DEFAULT_FILTERS, minThroughput: 5000 })).toHaveLength(0)
  })

  it('sorts by name alphabetically', () => {
    const rows = screen(items, DEFAULT_SETTINGS, { ...DEFAULT_FILTERS, hideFlagged: false }, 'name')
    expect(rows.map((r) => r.product.name)).toEqual(['Apple', 'Banana', 'Cactus'])
  })
})

describe('thinTop', () => {
  it('spots a token order far above the real bids (the Wither Catalyst pattern)', () => {
    expect(thinTop([level(3_500_000, 2), level(3_010_000.7, 12), level(3_010_000.5, 63), level(3_010_000.3, 13)])).toBe(
      true,
    )
  })

  it('treats a cluster of small orders at the top as one island', () => {
    expect(
      thinTop([
        level(3_500_000.1, 10),
        level(3_500_000, 1),
        level(3_011_000, 13),
        level(3_010_000.5, 63),
        level(3_010_000.2, 8),
      ]),
    ).toBe(true)
  })

  it('a whole book within 0.5% is never thin', () => {
    expect(thinTop([level(100, 1), level(99.9, 1)])).toBe(false)
  })

  it('ignores a normal book', () => {
    expect(thinTop([level(100, 50), level(99.9, 40), level(99.8, 30)])).toBe(false)
  })

  it('ignores a big order with a gap behind it', () => {
    expect(thinTop([level(100, 500), level(90, 40), level(89, 30)])).toBe(false)
  })

  it('needs two levels', () => {
    expect(thinTop([level(100, 1)])).toBe(false)
  })
})

describe('pump guard', () => {
  const p = product({ bid: 100, ask: 120 }) // mid 110

  it('has no opinion without history', () => {
    expect(scoreProduct(p, DEFAULT_SETTINGS).deviation).toBeNull()
  })

  it('flags a mid far above its recent median and buries the score', () => {
    const normal = scoreProduct(p, DEFAULT_SETTINGS, 100)
    const pumped = scoreProduct(p, DEFAULT_SETTINGS, 70)
    expect(normal.flags).not.toContain('pumped')
    expect(pumped.flags).toContain('pumped')
    expect(pumped.deviation).toBeCloseTo(110 / 70 - 1)
    expect(pumped.score).toBeLessThan(normal.score * 0.1)
  })

  it('flags buying above the normal price even when the mid looks only mildly high', () => {
    // the Wither Catalyst case: bid 3.5M, ask 4.0M, 24h median 3.14M
    const wither = product({ bid: 3_500_000.1, ask: 3_999_997.8 })
    const r = scoreProduct(wither, DEFAULT_SETTINGS, 3_138_978)
    expect(r.deviation).toBeLessThan(0.2)
    expect(r.flags).toContain('pumped')
  })

  it('a normal spread around the median is fine', () => {
    expect(scoreProduct(product({ bid: 95, ask: 105 }), DEFAULT_SETTINGS, 100).flags).not.toContain('pumped')
  })

  it('flags a dump the other way', () => {
    expect(scoreProduct(p, DEFAULT_SETTINGS, 200).flags).toContain('dumped')
  })

  it('screen hides pumped items by default using the fair map', () => {
    const items = [product({ id: 'PUMP', name: 'Pumped', bid: 100, ask: 130 }), product({ id: 'OK', name: 'Fine' })]
    const rows = screen(items, DEFAULT_SETTINGS, DEFAULT_FILTERS, 'score', new Map([['PUMP', 60]]))
    expect(rows.map((r) => r.product.id)).toEqual(['OK'])
  })

  it('scores a thin-top book lower', () => {
    const fake = product({ bids: [level(100, 1), level(90, 50), level(89.9, 50)] })
    expect(scoreProduct(fake, DEFAULT_SETTINGS).flags).toContain('thin-top')
    expect(scoreProduct(fake, DEFAULT_SETTINGS).score).toBeLessThan(scoreProduct(product(), DEFAULT_SETTINGS).score)
  })
})

describe('liquidityFactor', () => {
  it('is half credit at the half point and approaches 1 for liquid items', () => {
    expect(liquidityFactor(300, 300)).toBe(0.5)
    expect(liquidityFactor(80, 300)).toBeCloseTo(0.21, 2)
    expect(liquidityFactor(5000, 300)).toBeGreaterThan(0.94)
  })

  it('off means no adjustment, no volume means no credit', () => {
    expect(liquidityFactor(5, 0)).toBe(1)
    expect(liquidityFactor(0, 300)).toBe(0)
  })

  it('lets a liquid item outrank a thin one with more coins/hour', () => {
    // thin: 80/h of an expensive item; liquid: 5,000/h of a cheap one
    const thin = product({ bid: 1_000_000, ask: 1_300_000, instaBuysWeek: 80 * 168, instaSellsWeek: 80 * 168 })
    const liquid = product({ bid: 10_000, ask: 11_000, instaBuysWeek: 5000 * 168, instaSellsWeek: 5000 * 168 })
    const settings = { ...DEFAULT_SETTINGS, budget: 300_000_000 }
    const off = { ...settings, liquidity: 0 }
    expect(scoreProduct(thin, off).score).toBeGreaterThan(scoreProduct(liquid, off).score)
    expect(scoreProduct(liquid, { ...settings, liquidity: 1500 }).score).toBeGreaterThan(
      scoreProduct(thin, { ...settings, liquidity: 1500 }).score,
    )
  })
})

describe('never relisting', () => {
  // 1000/h trade on each side
  const busy = product({ instaBuysWeek: 1000 * 168, instaSellsWeek: 1000 * 168 })

  it('net fill is the flow minus what competitors put ahead of you', () => {
    expect(netFillRate(1000, 300)).toBe(700)
    expect(netFillRate(20, 22)).toBe(0)
  })

  it('fills at the rate left over after competitors, buying then selling', () => {
    const r = scoreProduct(busy, { ...NEVER_RELIST, budget: 1e12 }, undefined, {
      bid: 10,
      ask: 10,
      bidJump: 500,
      askJump: 0,
    })
    expect(r.netFill).toEqual({ bid: 500, ask: 1000 })
    // a 500/h buy phase then a 1000/h sell phase: 333 units an hour through the whole flip
    expect(r.unitsPerHour).toBeCloseTo(1000 / 3)
    expect(r.flags).not.toContain('buried')
  })

  it('flags an item where competitors outpace the trades as buried and scores it 0', () => {
    const r = scoreProduct(busy, NEVER_RELIST, undefined, { bid: 50, ask: 1, bidJump: 2000, askJump: 1 })
    expect(r.flags).toContain('buried')
    expect(r.score).toBe(0)
  })

  it('ignores how often you are beaten when the beats are tiny', () => {
    // beaten constantly, but by 1-unit orders: barely slows you down
    const r = scoreProduct(busy, { ...NEVER_RELIST, budget: 1e12 }, undefined, {
      bid: 100,
      ask: 100,
      bidJump: 100,
      askJump: 100,
    })
    expect(r.onTop).toBeCloseTo(0.9)
  })

  it('guesses the jump from typical order sizes before an item is measured', () => {
    const r = scoreProduct(busy, NEVER_RELIST)
    expect(r.beats.measured).toBe(false)
    expect(r.beats.bidJump).toBeGreaterThanOrEqual(0)
    expect(r.netFill).not.toBeNull()
  })
})
