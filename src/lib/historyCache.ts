import { fetchHistory, type HistoryPoint, type HistoryRange } from './history'
import { median } from './quant/stats'

/**
 * Session cache for history requests. Several panels want the same item's
 * history (screener fair values, calendar, quant), so they share one fetch.
 * Entries expire after 10 minutes and failures aren't cached.
 */
const TTL_MS = 10 * 60_000
const cache = new Map<string, { at: number; points: Promise<HistoryPoint[]> }>()

export function loadHistory(
  id: string,
  range: HistoryRange,
  fetchFn: typeof fetch = fetch,
  now = Date.now(),
): Promise<HistoryPoint[]> {
  const key = `${id}:${range}`
  const hit = cache.get(key)
  if (hit && now - hit.at < TTL_MS) return hit.points
  const points = fetchHistory(id, range, fetchFn).then((r) => r.points)
  points.catch(() => cache.delete(key))
  cache.set(key, { at: now, points })
  return points
}

export function clearHistoryCache() {
  cache.clear()
}

/**
 * The item's "normal" price: median mid over the last day, leaving out the
 * most recent hour so a pump that just happened can't drag its own baseline
 * up. Null with fewer than 6 samples in that window.
 */
export function fairValue(points: HistoryPoint[], nowMs = Date.now()): number | null {
  const to = nowMs / 1000 - 3600
  const from = to - 23 * 3600
  const mids = points.filter((p) => p.time >= from && p.time < to).map((p) => (p.bid + p.ask) / 2)
  return mids.length >= 6 ? median(mids) : null
}

/**
 * The longest history we can get for an item: the month from our own archive
 * when it has real data, otherwise Coflnet's week.
 */
export async function loadLongestHistory(id: string, fetchFn: typeof fetch = fetch): Promise<HistoryPoint[]> {
  const month = await loadHistory(id, 'month', fetchFn).catch(() => [])
  return month.length > 50 ? month : loadHistory(id, 'week', fetchFn)
}
