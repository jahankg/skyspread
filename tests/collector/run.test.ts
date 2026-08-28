// @vitest-environment node
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { main, storeFromEnv } from '../../collector/run'
import { fsStore } from '../../collector/fsStore'
import { memoryStore } from '../../collector/store'
import { rawProduct } from '../../src/test/fixtures'

const bazaar = (async () =>
  Response.json({
    success: true,
    lastUpdated: Date.UTC(2026, 7, 16, 12),
    products: { ENCHANTED_DIAMOND: rawProduct() },
  })) as unknown as typeof fetch

describe('main', () => {
  it('skips cleanly with no storage configured', async () => {
    const log = vi.fn()
    expect(await main(['collect'], {}, { log })).toBe(0)
    expect(log).toHaveBeenCalledWith(expect.stringContaining('Skipping'))
  })

  it('collects, then compacts yesterday by default', async () => {
    const store = memoryStore()
    const log = vi.fn()
    expect(await main(['collect'], {}, { store, fetchFn: bazaar, log })).toBe(0)
    expect(await main(['compact'], {}, { store, log, now: Date.UTC(2026, 7, 17, 0, 20) })).toBe(0)
    expect(log).toHaveBeenLastCalledWith('compacted 2026-08-16: 1 items from 1 shard files')
    expect(store.data.has('items/ENCHANTED_DIAMOND.json')).toBe(true)
  })

  it('prints usage for an unknown task', async () => {
    expect(await main(['nope'], {}, { store: memoryStore(), log: vi.fn() })).toBe(1)
  })
})

describe('storeFromEnv', () => {
  it('needs all four R2 vars, or ARCHIVE_DIR', () => {
    expect(storeFromEnv({ R2_ACCOUNT_ID: 'a' })).toBeNull()
    expect(
      storeFromEnv({ R2_ACCOUNT_ID: 'a', R2_ACCESS_KEY_ID: 'b', R2_SECRET_ACCESS_KEY: 'c', R2_BUCKET: 'd' }),
    ).not.toBeNull()
    expect(storeFromEnv({ ARCHIVE_DIR: '.data' })).not.toBeNull()
  })
})

describe('fsStore', () => {
  it('writes nested keys and reads them back', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'skyspread-'))
    try {
      const s = fsStore(dir)
      expect(await s.get('shards/x/y.json')).toBeNull()
      await s.put('shards/x/y.json', '{"a":1}')
      expect(await s.get('shards/x/y.json')).toBe('{"a":1}')
    } finally {
      await rm(dir, { recursive: true })
    }
  })
})
