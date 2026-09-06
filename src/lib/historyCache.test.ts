import { clearHistoryCache, fairValue, loadHistory } from './historyCache'
import type { HistoryPoint } from './history'

const pt = (time: number, mid: number): HistoryPoint => ({
  time,
  bid: mid - 1,
  ask: mid + 1,
  bidHigh: 0,
  bidLow: 0,
  askHigh: 0,
  askLow: 0,
})

afterEach(() => clearHistoryCache())

describe('loadHistory', () => {
  const ok = () => vi.fn(async () => Response.json([{ timestamp: '2026-08-17T19:00:00', buy: 12, sell: 10 }]))

  it('shares one request per item and range', async () => {
    const f = ok()
    await Promise.all([
      loadHistory('A', 'day', f as unknown as typeof fetch),
      loadHistory('A', 'day', f as unknown as typeof fetch),
    ])
    await loadHistory('A', 'week', f as unknown as typeof fetch)
    expect(f).toHaveBeenCalledTimes(2)
  })

  it('refetches after ten minutes', async () => {
    const f = ok()
    await loadHistory('A', 'day', f as unknown as typeof fetch, 0)
    await loadHistory('A', 'day', f as unknown as typeof fetch, 11 * 60_000)
    expect(f).toHaveBeenCalledTimes(2)
  })

  it('does not cache failures', async () => {
    const bad = vi.fn(async () => new Response('', { status: 502 }))
    await expect(loadHistory('A', 'day', bad as unknown as typeof fetch)).rejects.toThrow()
    await loadHistory('A', 'day', ok() as unknown as typeof fetch)
  })
})

describe('fairValue', () => {
  const now = 1_000_000_000_000
  const t = (hoursAgo: number) => now / 1000 - hoursAgo * 3600

  it('is the median mid of the last day, ignoring the last hour', () => {
    const pts = [...Array.from({ length: 23 }, (_, i) => pt(t(i + 1.5), 100)), pt(t(0.5), 500), pt(t(0.2), 500)]
    expect(fairValue(pts, now)).toBe(100)
  })

  it('needs a handful of samples', () => {
    expect(fairValue([pt(t(2), 100), pt(t(3), 100)], now)).toBeNull()
  })
})
