import type { D1Database } from './d1'
import type { HistoryRange, RawHistoryPoint } from '../src/lib/history'

/** How far back each range goes, and what bucket size to pre-aggregate at so we don't ship 10k rows. */
export const RANGE_SPEC: Record<HistoryRange, { seconds: number; bucket: number }> = {
  hour: { seconds: 3_600, bucket: 60 },
  day: { seconds: 86_400, bucket: 300 },
  week: { seconds: 604_800, bucket: 1_800 },
  // retention is 7 days, so this never has enough coverage, but keeps the type total
  month: { seconds: 2_592_000, bucket: 7_200 },
}

/**
 * Below this much coverage we'd rather show Coflnet's full range than a
 * chart that starts halfway through.
 */
const MIN_COVERAGE = 0.5

interface Row {
  t: number
  lo_b: number
  hi_b: number
  lo_a: number
  hi_a: number
  bid: number
  ask: number
  buys_week: number
  sells_week: number
}

// Close of each bucket is the row at the bucket's last timestamp. SQLite
// doesn't have a LAST() aggregate so it's a join back on (item, ts).
// The CAST matters: bound JS numbers can arrive as REAL, and REAL division
// would make every row its own bucket.
const BUCKETS = `
WITH b AS (
  SELECT (ts / CAST(?1 AS INTEGER)) * CAST(?1 AS INTEGER) AS t,
         MIN(bid) AS lo_b, MAX(bid) AS hi_b,
         MIN(ask) AS lo_a, MAX(ask) AS hi_a,
         MAX(ts) AS last
  FROM ticks
  WHERE item = ?2 AND ts >= ?3
  GROUP BY t
)
SELECT b.t, b.lo_b, b.hi_b, b.lo_a, b.hi_a, k.bid, k.ask, k.buys_week, k.sells_week
FROM b JOIN ticks k ON k.item = ?2 AND k.ts = b.last
ORDER BY b.t`

/**
 * Reads recorded history in the same shape Coflnet returns, so the client
 * doesn't care where it came from. Returns null when we don't have enough
 * data for this item and range yet.
 */
export async function readHistory(
  db: D1Database,
  item: string,
  range: HistoryRange,
  nowMs = Date.now(),
): Promise<RawHistoryPoint[] | null> {
  const { seconds, bucket } = RANGE_SPEC[range]
  const now = Math.floor(nowMs / 1000)
  const since = now - seconds

  const span = await db
    .prepare('SELECT MIN(ts) AS first FROM ticks WHERE item = ?1 AND ts >= ?2')
    .bind(item, since)
    .first<{ first: number | null }>()
  if (!span?.first || now - span.first < seconds * MIN_COVERAGE) return null

  const { results } = await db.prepare(BUCKETS).bind(bucket, item, since).all<Row>()
  return results.map((r) => ({
    timestamp: new Date(r.t * 1000).toISOString(),
    buy: r.ask,
    sell: r.bid,
    maxBuy: r.hi_a,
    minBuy: r.lo_a,
    maxSell: r.hi_b,
    minSell: r.lo_b,
    buyMovingWeek: r.buys_week,
    sellMovingWeek: r.sells_week,
  }))
}
