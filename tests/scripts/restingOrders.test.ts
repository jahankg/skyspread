import { indexSnapshots, measureBeats, restingOrder } from '../../scripts/restingOrders'
import type { WatchedItem } from '../../scripts/watchBazaar'

const item = (bid: number, ask: number, bidLevels: [number, number][] = [[bid, 5]]): WatchedItem => ({
  id: 'A',
  bid,
  ask,
  bidTop: 1,
  askTop: 1,
  bidCrowd: 1,
  askCrowd: 1,
  bidOrders: 1,
  askOrders: 1,
  instaSellsWeek: 168 * 100,
  instaBuysWeek: 168 * 100,
  bidLevels,
  askLevels: [[ask, 5]],
})
const snaps = (items: WatchedItem[]) => items.map((it, i) => ({ updatedAt: i * 20_000, items: [it] }))

describe('restingOrder', () => {
  it('fills once the best bid drops below the order', () => {
    // we'd sit at 100.1; someone jumps to 100.3, then trades eat down to 100.0
    const s = indexSnapshots(snaps([item(100, 120), item(100.3, 120), item(100.2, 120), item(100, 120)]))
    expect(restingOrder(s, 0, 'A', 'bid')).toMatchObject({ filledAfter: 60 })
  })

  it('stays unfilled while competitors keep the price above it', () => {
    const s = indexSnapshots(snaps([item(100, 120), item(100.3, 120), item(100.5, 120)]))
    expect(restingOrder(s, 0, 'A', 'bid')).toMatchObject({ filledAfter: null, waited: 40 })
  })

  it('works the same way for sell offers', () => {
    const s = indexSnapshots(snaps([item(100, 120), item(100, 121)]))
    expect(restingOrder(s, 0, 'A', 'ask')).toMatchObject({ filledAfter: 20 })
  })

  it('skips a book where one tick would cross the spread', () => {
    const s = indexSnapshots(snaps([item(100, 100.1), item(100, 100.1)]))
    expect(restingOrder(s, 0, 'A', 'bid')).toBeNull()
  })
})

test('measureBeats records the units that jumped ahead', () => {
  const log = measureBeats(
    snaps([
      item(100, 120),
      item(100.2, 120, [
        [100.2, 3],
        [100.1, 4],
        [100, 5],
      ]),
    ]),
  )
  expect(log.A.bidBeats).toBeCloseTo(1, 1)
  expect(log.A.bidUnits).toBeCloseTo(7, 0)
})
