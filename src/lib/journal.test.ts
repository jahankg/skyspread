import {
  byItem,
  capitalInUse,
  closeFlip,
  equityCurve,
  markBought,
  mergeJournals,
  openFlip,
  parseJournal,
  realizedProfit,
  relist,
  summarize,
  toCSV,
  unrealizedProfit,
  type Flip,
} from './journal'
import { product } from '../test/fixtures'

const H = 3_600_000

function flip(over: Partial<Flip> = {}): Flip {
  return { ...openFlip({ itemId: 'A', itemName: 'Apple', qty: 10, buyPrice: 100, tax: 0 }, 0, 'f1'), ...over }
}

describe('lifecycle', () => {
  it('opens in the buying phase', () => {
    const f = openFlip({ itemId: 'A', itemName: 'Apple', qty: 5, buyPrice: 10 }, 123, 'x')
    expect(f).toMatchObject({ id: 'x', phase: 'buying', openedAt: 123, sellPrice: null, tax: 0.0125 })
  })

  it('keeps an optional note', () => {
    expect(openFlip({ itemId: 'A', itemName: 'Apple', qty: 1, buyPrice: 1, note: 'for Spooky' }, 0, 'x').note).toBe(
      'for Spooky',
    )
    expect('note' in openFlip({ itemId: 'A', itemName: 'Apple', qty: 1, buyPrice: 1 }, 0, 'x')).toBe(false)
  })

  it('buying -> selling -> closed', () => {
    let f = flip()
    f = markBought(f, 120, 1000)
    expect(f).toMatchObject({ phase: 'selling', sellPrice: 120, boughtAt: 1000 })
    f = closeFlip(f, 118, 2000)
    expect(f).toMatchObject({ phase: 'closed', sellPrice: 118, closedAt: 2000, boughtAt: 1000 })
  })

  it('ignores transitions that make no sense', () => {
    const closed = closeFlip(flip(), 110, 5)
    expect(markBought(closed, 1)).toBe(closed)
    expect(closeFlip(closed, 1)).toBe(closed)
    expect(relist(closed, 1)).toBe(closed)
  })

  it('closing straight from buying fills in boughtAt', () => {
    expect(closeFlip(flip(), 110, 50).boughtAt).toBe(50)
  })

  it('relist moves the live price for the current phase', () => {
    expect(relist(flip(), 101).buyPrice).toBe(101)
    expect(relist(markBought(flip(), 120), 119).sellPrice).toBe(119)
  })
})

describe('profit', () => {
  it('realized profit takes tax off the sale', () => {
    const f = closeFlip(flip({ tax: 0.0125 }), 120)
    expect(realizedProfit(f)).toBeCloseTo(10 * (120 * 0.9875 - 100))
  })

  it('open flips have no realized profit', () => {
    expect(realizedProfit(flip())).toBe(0)
  })

  it('unrealized marks selling flips at the current bid', () => {
    const f = markBought(flip(), 130)
    expect(unrealizedProfit(f, product({ bid: 105 }))).toBe(50)
    expect(unrealizedProfit(f, product({ bid: 90 }))).toBe(-100)
  })

  it('unrealized is 0 while buying or with no market', () => {
    expect(unrealizedProfit(flip(), product())).toBe(0)
    expect(unrealizedProfit(markBought(flip(), 130), undefined)).toBe(0)
  })

  it('capital in use counts open flips at cost', () => {
    const flips = [flip(), markBought(flip({ id: 'b' }), 1), closeFlip(flip({ id: 'c' }), 1)]
    expect(capitalInUse(flips)).toBe(2000)
  })
})

describe('summarize', () => {
  const flips = [
    closeFlip(flip({ id: 'a', openedAt: 0 }), 110, 2 * H), // +100
    closeFlip(flip({ id: 'b', openedAt: H }), 95, 4 * H), // -50
    flip({ id: 'c' }),
  ]

  it('adds up closed flips', () => {
    const s = summarize(flips)
    expect(s).toMatchObject({ realized: 50, closed: 2, open: 1, wins: 1, winRate: 0.5 })
    expect(s.roi).toBeCloseTo(50 / 2000)
    expect(s.perHour).toBeCloseTo(50 / 4)
    expect(s.spanHours).toBe(4)
    expect(s.avgHoldHours).toBeCloseTo(2.5)
  })

  it('is all zeros for an empty journal', () => {
    expect(summarize([])).toEqual({
      realized: 0,
      closed: 0,
      open: 0,
      wins: 0,
      winRate: 0,
      roi: 0,
      perHour: 0,
      spanHours: 0,
      avgHoldHours: 0,
    })
  })
})

describe('equityCurve', () => {
  it('is cumulative and sorted by close time', () => {
    const flips = [closeFlip(flip({ id: 'b' }), 95, 9000), closeFlip(flip({ id: 'a' }), 110, 5000)]
    expect(equityCurve(flips)).toEqual([
      { time: 0, value: 0 },
      { time: 5, value: 100 },
      { time: 9, value: 50 },
    ])
  })

  it('merges closes in the same second', () => {
    const flips = [closeFlip(flip({ id: 'a' }), 110, 5000), closeFlip(flip({ id: 'b' }), 110, 5500)]
    expect(equityCurve(flips)).toEqual([
      { time: 0, value: 0 },
      { time: 5, value: 200 },
    ])
  })

  it('is empty with nothing closed', () => {
    expect(equityCurve([flip()])).toEqual([])
  })
})

describe('byItem', () => {
  it('groups closed flips and sorts by profit', () => {
    const flips = [
      closeFlip(flip({ id: 'a' }), 110),
      closeFlip(flip({ id: 'b' }), 120),
      closeFlip(flip({ id: 'c', itemId: 'B', itemName: 'Banana' }), 90),
      flip({ id: 'd', itemId: 'C' }),
    ]
    const rows = byItem(flips)
    expect(rows.map((r) => r.itemId)).toEqual(['A', 'B'])
    expect(rows[0]).toMatchObject({ flips: 2, profit: 300 })
    expect(rows[0].roi).toBeCloseTo(300 / 2000)
  })
})

describe('toCSV', () => {
  it('has a header, a row per flip and quotes awkward names', () => {
    const csv = toCSV([closeFlip(flip({ itemName: 'Apple, "Red"' }), 110, 0)])
    const [header, row] = csv.split('\n')
    expect(header.endsWith(',profit')).toBe(true)
    expect(row).toContain('"Apple, ""Red"""')
    expect(row.endsWith(',100.0')).toBe(true)
  })
})

describe('parseJournal / mergeJournals', () => {
  it('round-trips an export', () => {
    const flips = [flip(), closeFlip(flip({ id: 'b' }), 110)]
    expect(parseJournal(JSON.stringify(flips))).toEqual(flips)
  })

  it.each([
    ['not json', /valid JSON/],
    ['{"a":1}', /list of flips/],
    ['[{"id":"x"}]', /Flip #1/],
  ])('rejects %s', (input, msg) => {
    expect(() => parseJournal(input)).toThrow(msg)
  })

  it('rejects a closed flip without a close time', () => {
    const { closedAt: _, ...broken } = closeFlip(flip(), 110)
    expect(() => parseJournal(JSON.stringify([broken]))).toThrow(/Flip #1/)
  })

  it('merges by id with the import winning', () => {
    const merged = mergeJournals([flip({ id: 'a', qty: 1 }), flip({ id: 'b' })], [flip({ id: 'a', qty: 99 })])
    expect(merged).toHaveLength(2)
    expect(merged.find((f) => f.id === 'a')!.qty).toBe(99)
  })
})
