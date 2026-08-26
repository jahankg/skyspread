// @vitest-environment node
import worker from '../../worker/index'
import { writeTicks } from '../../server/recorder'
import { BAZAAR_URL } from '../../src/lib/bazaar'
import { rawProduct } from '../../src/test/fixtures'
import { sqliteD1 } from '../support/sqliteD1'

afterEach(() => vi.unstubAllGlobals())

test('scheduled run writes a tick', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      expect(url).toBe(BAZAAR_URL)
      return Response.json({ success: true, lastUpdated: 120_000, products: { ENCHANTED_DIAMOND: rawProduct() } })
    }),
  )
  vi.spyOn(console, 'log').mockImplementation(() => {})
  const db = sqliteD1()
  await worker.scheduled({ scheduledTime: 125_000 }, { DB: db, TRACK_TOP: '5' })
  expect(db.raw.prepare('SELECT item, ts FROM ticks').all()).toEqual([{ item: 'ENCHANTED_DIAMOND', ts: 120 }])
})

test('status endpoint summarizes what is recorded', async () => {
  const db = sqliteD1()
  await writeTicks(db, [
    ['A', 60, 1, 2, 3, 4],
    ['A', 120, 1, 2, 3, 4],
    ['B', 60, 1, 2, 3, 4],
  ])
  const res = await worker.fetch(new Request('http://x/'), { DB: db })
  expect(await res.json()).toEqual({
    items: 2,
    lastTick: new Date(120_000).toISOString(),
    tracked: [
      { item: 'A', rows: 2, last: 120 },
      { item: 'B', rows: 1, last: 60 },
    ],
  })
})
