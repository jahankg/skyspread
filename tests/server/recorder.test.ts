// @vitest-environment node
import { configFromEnv, minuteOf, pickTracked, prune, recordOnce, tickRows, writeTicks } from '../../server/recorder'
import { BAZAAR_URL } from '../../src/lib/bazaar'
import { product, rawProduct } from '../../src/test/fixtures'
import { sqliteD1 } from '../support/sqliteD1'

const cfg = { top: 2, always: [], retentionDays: 7 }

describe('configFromEnv', () => {
  it('parses env vars', () => {
    expect(
      configFromEnv({ TRACK_TOP: '10', TRACKED: ' enchanted_diamond, ,BOOSTER_COOKIE', RETENTION_DAYS: '3' }),
    ).toEqual({
      top: 10,
      always: ['ENCHANTED_DIAMOND', 'BOOSTER_COOKIE'],
      retentionDays: 3,
    })
  })

  it('falls back on missing or bad values', () => {
    expect(configFromEnv({ TRACK_TOP: 'lots', RETENTION_DAYS: '-1' })).toEqual({
      top: 30,
      always: [],
      retentionDays: 7,
    })
  })
})

describe('pickTracked', () => {
  const items = [
    product({ id: 'GOOD', bid: 100, ask: 130 }),
    product({ id: 'OK', bid: 100, ask: 110 }),
    product({ id: 'MEH', bid: 100, ask: 105 }),
    product({ id: 'DEAD', bid: 0, bids: [] }),
  ]

  it('takes the top N healthy items', () => {
    expect(pickTracked(items, cfg)).toEqual(['GOOD', 'OK'])
  })

  it('always includes pinned items on top of N, skipping unknown ids', () => {
    expect(pickTracked(items, { ...cfg, always: ['MEH', 'NOT_REAL'] })).toEqual(['MEH', 'GOOD', 'OK'])
    expect(pickTracked(items, { ...cfg, always: ['OK'] })).toEqual(['OK', 'GOOD', 'MEH'])
  })
})

describe('tickRows', () => {
  it('builds one row per tracked item at the snapshot minute', () => {
    const snap = { updatedAt: 1_700_000_059_999, products: [product({ id: 'A' }), product({ id: 'B', bid: 0 })] }
    expect(tickRows(snap, ['A', 'B', 'C'])).toEqual([['A', minuteOf(1_700_000_059_999), 100, 120, 168_000, 168_000]])
  })

  it('floors to the minute', () => {
    expect(minuteOf(125_000)).toBe(120)
  })
})

describe('writeTicks / prune', () => {
  it('inserts, and re-recording the same minute replaces instead of duplicating', async () => {
    const db = sqliteD1()
    await writeTicks(db, [['A', 60, 1, 2, 3, 4]])
    await writeTicks(db, [['A', 60, 5, 6, 7, 8]])
    expect(db.raw.prepare('SELECT bid FROM ticks').all()).toEqual([{ bid: 5 }])
  })

  it('does nothing for no rows', async () => {
    expect(await writeTicks(sqliteD1(), [])).toBe(0)
  })

  it('drops rows past the retention window', async () => {
    const db = sqliteD1()
    const day = 86_400
    await writeTicks(db, [
      ['A', 0, 1, 2, 3, 4],
      ['A', 9 * day, 1, 2, 3, 4],
    ])
    await prune(db, 10 * day * 1000, 7)
    expect(db.raw.prepare('SELECT ts FROM ticks').all()).toEqual([{ ts: 9 * day }])
  })
})

describe('recordOnce', () => {
  const body = {
    success: true,
    lastUpdated: Date.UTC(2026, 7, 17, 19, 0, 30),
    products: { ENCHANTED_DIAMOND: rawProduct() },
  }
  const fakeFetch = vi.fn(async (url: string | URL | Request) => {
    expect(String(url)).toBe(BAZAAR_URL)
    return Response.json(body)
  }) as unknown as typeof fetch

  it('records tracked items and prunes on the hour', async () => {
    const db = sqliteD1()
    const res = await recordOnce(db, cfg, Date.UTC(2026, 7, 17, 19, 0, 30), fakeFetch)
    expect(res).toEqual({ written: 1, pruned: true })
    expect(db.raw.prepare('SELECT item, bid, ask FROM ticks').all()).toEqual([
      { item: 'ENCHANTED_DIAMOND', bid: 1279, ask: 1418.8 },
    ])
  })

  it('skips pruning the rest of the hour', async () => {
    const res = await recordOnce(sqliteD1(), cfg, Date.UTC(2026, 7, 17, 19, 7), fakeFetch)
    expect(res.pruned).toBe(false)
  })
})
