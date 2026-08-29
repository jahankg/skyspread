// @vitest-environment node
import { writeTicks, type TickRow } from '../../server/recorder'
import { sqliteD1 } from '../support/sqliteD1'
import { collectOnce } from '../../collector/collect'
import { memoryStore } from '../../collector/store'
import { rawProduct } from '../../src/test/fixtures'
import { onRequestGet, upstreamUrl } from '../../functions/api/history/[item]/[range]'

describe('upstreamUrl', () => {
  it('builds the coflnet url', () => {
    expect(upstreamUrl('ENCHANTED_DIAMOND', 'day')).toBe(
      'https://sky.coflnet.com/api/bazaar/ENCHANTED_DIAMOND/history/day',
    )
  })

  it.each([
    ['ENCHANTED_DIAMOND', 'year'],
    ['../../etc', 'day'],
    ['lowercase', 'day'],
    ['', 'hour'],
  ])('rejects %s / %s', (item, range) => {
    expect(upstreamUrl(item, range)).toBeNull()
  })
})

describe('onRequestGet', () => {
  it('400s on bad params without calling upstream', async () => {
    const fake = vi.fn()
    const res = await onRequestGet({ params: { item: 'x', range: 'day' } }, fake)
    expect(res.status).toBe(400)
    expect(fake).not.toHaveBeenCalled()
  })

  it('passes the body through with cache headers', async () => {
    const fake = vi.fn().mockResolvedValue(Response.json([{ buy: 1 }]))
    const res = await onRequestGet({ params: { item: 'A', range: 'hour' } }, fake)
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('public, max-age=60')
    expect(await res.json()).toEqual([{ buy: 1 }])
  })

  it('502s when upstream fails or is down', async () => {
    const bad = vi.fn().mockResolvedValue(new Response('', { status: 500 }))
    expect((await onRequestGet({ params: { item: 'A', range: 'hour' } }, bad)).status).toBe(502)

    const down = vi.fn().mockRejectedValue(new Error('dns'))
    expect((await onRequestGet({ params: { item: 'A', range: 'hour' } }, down)).status).toBe(502)
  })
})

describe('with the recorder database bound', () => {
  const NOW = Math.floor(Date.now() / 1000)

  async function dbWithHour(item: string) {
    const db = sqliteD1()
    const rows: TickRow[] = []
    for (let t = NOW - 3600; t <= NOW; t += 60) rows.push([item, t, 100, 110, 1, 1])
    await writeTicks(db, rows)
    return db
  }

  it('serves recorded data when there is enough of it', async () => {
    const fake = vi.fn()
    const res = await onRequestGet({ params: { item: 'A', range: 'hour' }, env: { DB: await dbWithHour('A') } }, fake)
    expect(res.headers.get('x-history-source')).toBe('recorder')
    expect((await res.json()).length).toBeGreaterThan(50)
    expect(fake).not.toHaveBeenCalled()
  })

  it('falls back to coflnet for items it has not recorded', async () => {
    const fake = vi.fn().mockResolvedValue(Response.json([{ buy: 1 }]))
    const res = await onRequestGet({ params: { item: 'B', range: 'hour' }, env: { DB: await dbWithHour('A') } }, fake)
    expect(res.headers.get('x-history-source')).toBe('coflnet')
  })

  it('falls back to coflnet if the database errors', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const broken = {
      prepare: () => {
        throw new Error('no such table')
      },
      batch: vi.fn(),
    }
    const fake = vi.fn().mockResolvedValue(Response.json([]))
    const res = await onRequestGet({ params: { item: 'A', range: 'hour' }, env: { DB: broken } }, fake)
    expect(res.status).toBe(200)
    expect(res.headers.get('x-history-source')).toBe('coflnet')
  })
})

describe('with the R2 archive bound', () => {
  const NOW = Date.now()

  async function archiveWithHour(item: string) {
    const store = memoryStore()
    for (let m = 60; m >= 0; m -= 5) {
      const fake = (async () =>
        Response.json({
          success: true,
          lastUpdated: NOW - m * 60_000,
          products: { [item]: rawProduct({ product_id: item }) },
        })) as unknown as typeof fetch
      await collectOnce(store, fake)
    }
    return { get: async (k: string) => (store.data.has(k) ? { text: async () => store.data.get(k)! } : null) }
  }

  it('answers from the archive when the recorder has nothing', async () => {
    const fake = vi.fn()
    const res = await onRequestGet(
      {
        params: { item: 'ENCHANTED_DIAMOND', range: 'hour' },
        env: { ARCHIVE: await archiveWithHour('ENCHANTED_DIAMOND') },
      },
      fake,
    )
    expect(res.headers.get('x-history-source')).toBe('archive')
    expect(fake).not.toHaveBeenCalled()
  })

  it('prefers the minute recorder over the archive', async () => {
    const db = sqliteD1()
    const rows: TickRow[] = []
    const now = Math.floor(NOW / 1000)
    for (let t = now - 3600; t <= now; t += 60) rows.push(['ENCHANTED_DIAMOND', t, 1, 2, 3, 4])
    await writeTicks(db, rows)
    const res = await onRequestGet(
      {
        params: { item: 'ENCHANTED_DIAMOND', range: 'hour' },
        env: { DB: db, ARCHIVE: await archiveWithHour('ENCHANTED_DIAMOND') },
      },
      vi.fn(),
    )
    expect(res.headers.get('x-history-source')).toBe('recorder')
  })

  it('month never goes to coflnet, it returns an empty list instead', async () => {
    const fake = vi.fn()
    const res = await onRequestGet({ params: { item: 'ENCHANTED_DIAMOND', range: 'month' } }, fake)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual([])
    expect(fake).not.toHaveBeenCalled()
  })
})
