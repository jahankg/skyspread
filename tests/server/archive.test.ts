// @vitest-environment node
import { readArchive } from '../../server/archive'
import { collectOnce } from '../../collector/collect'
import { compactDay } from '../../collector/compact'
import { memoryStore } from '../../collector/store'
import { normalizeHistory } from '../../src/lib/history'
import { rawProduct } from '../../src/test/fixtures'

const DAY0 = Date.UTC(2026, 7, 14) // midnight

function bazaar(ms: number, bid: number) {
  return (async () =>
    Response.json({
      success: true,
      lastUpdated: ms,
      products: { ENCHANTED_DIAMOND: rawProduct({ sell_summary: [{ amount: 1, pricePerUnit: bid, orders: 1 }] }) },
    })) as unknown as typeof fetch
}

/** Runs the collector every 5 minutes from `fromMs` for `hours`. */
async function collect(store: ReturnType<typeof memoryStore>, fromMs: number, hours: number) {
  for (let m = 0; m < hours * 60; m += 5) await collectOnce(store, bazaar(fromMs + m * 60_000, 1000 + (m % 50)))
}

it('serves the last hour from raw samples', async () => {
  const store = memoryStore()
  await collect(store, DAY0, 2)
  const now = DAY0 + 2 * 3_600_000
  const out = (await readArchive(store, 'ENCHANTED_DIAMOND', 'hour', now))!
  expect(out).toHaveLength(12)
  expect(normalizeHistory(out)[0].ask).toBe(1418.8)
})

it('returns null when coverage is too thin so coflnet can take over', async () => {
  const store = memoryStore()
  await collect(store, DAY0, 2)
  expect(await readArchive(store, 'ENCHANTED_DIAMOND', 'day', DAY0 + 2 * 3_600_000)).toBeNull()
  expect(await readArchive(store, 'NOT_COLLECTED', 'hour', DAY0 + 2 * 3_600_000)).toBeNull()
})

it('combines the compacted rollup with today’s uncompacted samples for the week', async () => {
  const store = memoryStore()
  // four full days, compacted, then half of today raw
  for (let d = 0; d < 4; d++) {
    await collect(store, DAY0 + d * 86_400_000, 24)
    await compactDay(
      store,
      new Date(DAY0 + d * 86_400_000).toISOString().slice(0, 10),
      (DAY0 + (d + 1) * 86_400_000) / 1000,
    )
  }
  await collect(store, DAY0 + 4 * 86_400_000, 12)
  const now = DAY0 + 4 * 86_400_000 + 12 * 3_600_000

  const out = (await readArchive(store, 'ENCHANTED_DIAMOND', 'week', now))!
  // 4 days x 48 bars + 24 bars today
  expect(out).toHaveLength(4 * 48 + 24)
  const times = out.map((p) => Date.parse(p.timestamp))
  expect(times).toEqual([...times].sort((a, b) => a - b))
  expect(new Set(times).size).toBe(times.length)
})

it('month returns whatever exists, even nothing', async () => {
  expect(await readArchive(memoryStore(), 'ENCHANTED_DIAMOND', 'month')).toEqual([])
})
