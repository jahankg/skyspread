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
  it('is at the front while nobody prices better than it', () => {
    // we'd sit at 100.1 and nobody moves
    const s = indexSnapshots(snaps([item(100, 120), item(100, 120), item(100, 120)]))
    expect(restingOrder(s, 0, 'A', 'bid')).toMatchObject({ front: 1, through: false, watched: 40 })
  })

  it('is behind while someone outbids it', () => {
    // someone jumps to 100.3 for one snapshot, then it's gone again
    const s = indexSnapshots(snaps([item(100, 120), item(100.3, 120), item(100, 120)]))
    expect(restingOrder(s, 0, 'A', 'bid')).toMatchObject({ front: 0.5, through: false })
  })

  it('stops once trades eat past the orders that were behind it', () => {
    const s = indexSnapshots(snaps([item(100, 120), item(100.3, 120), item(99.9, 120), item(99.9, 120)]))
    expect(restingOrder(s, 0, 'A', 'bid')).toMatchObject({ through: true, watched: 40, front: 0.5 })
  })

  it('works the same way for sell offers', () => {
    const s = indexSnapshots(snaps([item(100, 120), item(100, 119.5), item(100, 120)]))
    expect(restingOrder(s, 0, 'A', 'ask')).toMatchObject({ front: 0.5 })
  })

  it('only watches for the horizon', () => {
    const s = indexSnapshots(snaps([item(100, 120), item(100, 120), item(100.5, 120), item(100.5, 120)]))
    expect(restingOrder(s, 0, 'A', 'bid', 20)).toMatchObject({ front: 1, watched: 20 })
  })

  it('skips a book where one tick would cross the spread', () => {
    const s = indexSnapshots(snaps([item(100, 100.1), item(100, 100.1)]))
    expect(restingOrder(s, 0, 'A', 'bid')).toBeNull()
  })
})

test('measureBeats counts beats across the recording', () => {
  const log = measureBeats(snaps([item(100, 120), item(100.2, 120)]))
  expect(log.A.bidBeats).toBeCloseTo(1, 1)
})
