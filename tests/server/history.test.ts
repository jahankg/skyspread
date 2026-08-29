// @vitest-environment node
import { readHistory } from '../../server/history'
import { writeTicks, type TickRow } from '../../server/recorder'
import { normalizeHistory } from '../../src/lib/history'
import { sqliteD1 } from '../support/sqliteD1'

const NOW = 1_800_000_000 // seconds, divisible by 3600

function minutes(from: number, to: number, bid: (i: number) => number): TickRow[] {
  const rows: TickRow[] = []
  for (let t = from; t <= to; t += 60) rows.push(['A', t, bid(t), bid(t) + 10, 1000, 2000])
  return rows
}

it('returns null when there is not enough history yet', async () => {
  const db = sqliteD1()
  await writeTicks(
    db,
    minutes(NOW - 600, NOW, () => 100),
  ) // 10 min of a 1h range
  expect(await readHistory(db, 'A', 'hour', NOW * 1000)).toBeNull()
  expect(await readHistory(db, 'B', 'hour', NOW * 1000)).toBeNull()
})

it('returns raw minutes for the hour range in coflnet shape', async () => {
  const db = sqliteD1()
  await writeTicks(
    db,
    minutes(NOW - 3600, NOW, (t) => (t % 120 === 0 ? 100 : 101)),
  )
  const out = (await readHistory(db, 'A', 'hour', NOW * 1000))!
  expect(out).toHaveLength(61)
  expect(out[0]).toMatchObject({ sell: 100, buy: 110, sellMovingWeek: 2000, buyMovingWeek: 1000 })
  expect(out[0].timestamp).toBe(new Date((NOW - 3600) * 1000).toISOString())
})

it('aggregates the day range into 5 minute buckets with correct high/low/close', async () => {
  const db = sqliteD1()
  // price ramps up within each 5 minute bucket: 100, 101, ... 104
  await writeTicks(
    db,
    minutes(NOW - 86_400, NOW - 1, (t) => 100 + ((t / 60) % 5)),
  )
  const out = (await readHistory(db, 'A', 'day', NOW * 1000))!
  expect(out).toHaveLength(288)
  expect(out[0]).toMatchObject({ minSell: 100, maxSell: 104, sell: 104, minBuy: 110, maxBuy: 114, buy: 114 })
})

it('feeds straight into the client parser', async () => {
  const db = sqliteD1()
  await writeTicks(
    db,
    minutes(NOW - 3600, NOW, () => 100),
  )
  const points = normalizeHistory((await readHistory(db, 'A', 'hour', NOW * 1000))!)
  expect(points[0]).toMatchObject({ time: NOW - 3600, bid: 100, ask: 110 })
})
