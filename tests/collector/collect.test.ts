// @vitest-environment node
import { collectOnce, samplesByShard } from '../../collector/collect'
import { compactDay, mergeBars, toBars, type Bar } from '../../collector/compact'
import { itemKey, parseShard, shardKey, shardOf } from '../../collector/shards'
import { memoryStore } from '../../collector/store'
import { BAZAAR_URL } from '../../src/lib/bazaar'
import { rawProduct } from '../../src/test/fixtures'

function bazaarAt(ms: number, bid = 1279) {
  return vi.fn(async (url: string | URL | Request) => {
    expect(String(url)).toBe(BAZAAR_URL)
    return Response.json({
      success: true,
      lastUpdated: ms,
      products: {
        ENCHANTED_DIAMOND: rawProduct({ sell_summary: [{ amount: 1, pricePerUnit: bid, orders: 1 }] }),
        ENCHANTED_GOLD: rawProduct({ product_id: 'ENCHANTED_GOLD' }),
        DEAD: rawProduct({ product_id: 'DEAD', sell_summary: [] }),
      },
    })
  }) as unknown as typeof fetch
}

const T0 = Date.UTC(2026, 7, 17, 19, 0, 20)

describe('samplesByShard', () => {
  it('groups by shard and skips empty books', async () => {
    const res = await bazaarAt(T0)(BAZAAR_URL)
    const { parseBazaar } = await import('../../src/lib/bazaar')
    const groups = samplesByShard(parseBazaar(await res.json()))
    const ids = [...groups.values()].flatMap((g) => Object.keys(g))
    expect(ids.sort()).toEqual(['ENCHANTED_DIAMOND', 'ENCHANTED_GOLD'])
  })
})

describe('collectOnce', () => {
  it('appends one sample per item to the current hour shard', async () => {
    const store = memoryStore()
    const r1 = await collectOnce(store, bazaarAt(T0))
    await collectOnce(store, bazaarAt(T0 + 300_000, 1280))
    expect(r1.items).toBe(2)

    const key = shardKey(r1.ts, shardOf('ENCHANTED_DIAMOND'))
    const samples = parseShard(await store.get(key)).items.ENCHANTED_DIAMOND
    expect(samples.map((s) => s[1])).toEqual([1279, 1280])
    expect(samples[0][0]).toBe(Date.UTC(2026, 7, 17, 19, 0) / 1000)
  })

  it('rolls over to a new file each hour', async () => {
    const store = memoryStore()
    await collectOnce(store, bazaarAt(T0))
    await collectOnce(store, bazaarAt(T0 + 3_600_000))
    const keys = [...store.data.keys()].filter((k) =>
      k.endsWith(`${String(shardOf('ENCHANTED_DIAMOND')).padStart(2, '0')}.json`),
    )
    expect(keys).toEqual(['shards/2026-08-17/19/' + keys[0].slice(-7), 'shards/2026-08-17/20/' + keys[0].slice(-7)])
  })
})

describe('toBars / mergeBars', () => {
  it('buckets samples into 30 minute OHLC-style bars', () => {
    const bars = toBars([
      [0, 10, 12, 1, 2],
      [600, 8, 13, 1, 2],
      [1200, 9, 11, 3, 4],
      [1800, 7, 9, 5, 6],
    ])
    expect(bars).toEqual([
      [0, 8, 10, 11, 13, 9, 11, 3, 4],
      [1800, 7, 7, 9, 9, 7, 9, 5, 6],
    ])
  })

  it('replaces same-start bars and drops old ones', () => {
    const day = 86_400
    const old: Bar = [0, 1, 1, 1, 1, 1, 1, 1, 1]
    const keep: Bar = [40 * day, 2, 2, 2, 2, 2, 2, 2, 2]
    const replacement: Bar = [40 * day, 3, 3, 3, 3, 3, 3, 3, 3]
    expect(mergeBars([old, keep], [replacement], 41 * day)).toEqual([replacement])
  })
})

describe('compactDay', () => {
  it('rolls a day of shards into per-item history, idempotently', async () => {
    const store = memoryStore()
    for (let m = 0; m < 120; m += 5) await collectOnce(store, bazaarAt(T0 + m * 60_000, 1279 + m))

    const now = T0 / 1000 + 86_400
    const res = await compactDay(store, '2026-08-17', now)
    expect(res.items).toBe(2)
    const bars = JSON.parse((await store.get(itemKey('ENCHANTED_DIAMOND')))!).bars as Bar[]
    expect(bars).toHaveLength(4) // 19:00, 19:30, 20:00, 20:30
    expect(bars[0][1]).toBe(1279) // low bid of the first bar
    expect(bars[0][2]).toBe(1279 + 25) // high bid: samples at 19:00..19:25

    await compactDay(store, '2026-08-17', now)
    expect(JSON.parse((await store.get(itemKey('ENCHANTED_DIAMOND')))!).bars).toEqual(bars)
  })

  it('rejects a malformed day', async () => {
    await expect(compactDay(memoryStore(), '2026-13-45')).rejects.toThrow('bad day')
  })
})
