import { correlations, measure, persistence } from '../../scripts/beatStudy'
import type { WatchFile, WatchedItem } from '../../scripts/watchBazaar'

const item = (id: string, bid: number, ask: number, over: Partial<WatchedItem> = {}): WatchedItem => ({
  id,
  bid,
  ask,
  bidTop: 1,
  askTop: 1,
  bidCrowd: 1,
  askCrowd: 1,
  bidOrders: 10,
  askOrders: 10,
  instaSellsWeek: 168 * 100,
  instaBuysWeek: 168 * 200,
  ...over,
})

/** BUSY's bid goes up every snapshot and its ask down; CALM never moves. */
function recording(n: number): WatchFile {
  return {
    snapshots: Array.from({ length: n }, (_, i) => ({
      updatedAt: i * 20_000,
      items: [item('BUSY', 100 + i * 0.1, 200 - i * 0.1, { bidCrowd: 20, askCrowd: 30 }), item('CALM', 100, 200)],
    })),
  }
}

describe('measure', () => {
  it('counts beats per side and averages features', () => {
    const rows = measure(recording(4))
    const busyBid = rows.find((r) => r.id === 'BUSY' && r.side === 'bid')!
    expect(busyBid.beats).toBe(3)
    expect(busyBid.seconds).toBe(60)
    expect(busyBid.beatsPerHour).toBe(180)
    expect(busyBid.flow).toBe(100)
    expect(busyBid.crowd).toBe(20)
    expect(rows.find((r) => r.id === 'CALM' && r.side === 'ask')!.beats).toBe(0)
    expect(rows.find((r) => r.id === 'BUSY' && r.side === 'ask')!.flow).toBe(200)
  })

  it('skips gaps and empty books', () => {
    const file = recording(3)
    file.snapshots[2].updatedAt = 10 * 60_000
    file.snapshots[1].items[1] = item('CALM', 0, 200)
    const rows = measure(file)
    expect(rows.find((r) => r.id === 'BUSY')!.seconds).toBe(20)
    expect(rows.find((r) => r.id === 'CALM')).toBeUndefined()
  })
})

test('crowding correlates with beats in the fixture', () => {
  const rows = measure(recording(5)).filter((r) => r.side === 'bid')
  expect(correlations(rows).crowd).toBeCloseTo(1)
})

test('beat rates persist from the first half to the second', () => {
  const p = persistence(recording(10), 0)
  expect(p.bid).toBeCloseTo(1)
  expect(p.n).toBe(2)
})
