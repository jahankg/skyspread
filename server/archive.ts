import { toBars, type Bar, type ItemRollup } from '../collector/compact'
import { hoursBetween, itemKey, parseShard, shardKey, shardOf, type Sample } from '../collector/shards'
import type { ObjectStore } from '../collector/store'
import type { HistoryRange, RawHistoryPoint } from '../src/lib/history'

/**
 * Reads history out of the R2 archive the collector writes.
 *
 *  hour, day:   raw ~5 minute samples from the hourly shard files (2 or 25 reads)
 *  week, month: the item's 30 minute rollup, plus today's samples that
 *               haven't been compacted yet
 */

const SPAN: Record<HistoryRange, number> = { hour: 3_600, day: 86_400, week: 604_800, month: 2_592_000 }
const MIN_COVERAGE = 0.5

function fromSample([ts, bid, ask, buys, sells]: Sample): RawHistoryPoint {
  return {
    timestamp: new Date(ts * 1000).toISOString(),
    buy: ask,
    sell: bid,
    maxBuy: ask,
    minBuy: ask,
    maxSell: bid,
    minSell: bid,
    buyMovingWeek: buys,
    sellMovingWeek: sells,
  }
}

function fromBar([t, loB, hiB, loA, hiA, bid, ask, buys, sells]: Bar): RawHistoryPoint {
  return {
    timestamp: new Date(t * 1000).toISOString(),
    buy: ask,
    sell: bid,
    maxBuy: hiA,
    minBuy: loA,
    maxSell: hiB,
    minSell: loB,
    buyMovingWeek: buys,
    sellMovingWeek: sells,
  }
}

async function samplesFromShards(store: Pick<ObjectStore, 'get'>, item: string, from: number, to: number) {
  const shard = shardOf(item)
  const files = await Promise.all(hoursBetween(from, to).map((h) => store.get(shardKey(h, shard))))
  return files
    .flatMap((json) => (json ? (parseShard(json).items[item] ?? []) : []))
    .filter((s) => s[0] >= from && s[0] <= to)
    .sort((a, b) => a[0] - b[0])
}

/**
 * Returns null when the archive doesn't cover enough of the range yet, so
 * the caller can fall back to Coflnet. Month has no fallback, so it returns
 * whatever exists, possibly nothing.
 */
export async function readArchive(
  store: Pick<ObjectStore, 'get'>,
  item: string,
  range: HistoryRange,
  nowMs = Date.now(),
): Promise<RawHistoryPoint[] | null> {
  const now = Math.floor(nowMs / 1000)
  const since = now - SPAN[range]
  let points: RawHistoryPoint[]

  if (range === 'hour' || range === 'day') {
    points = (await samplesFromShards(store, item, since, now)).map(fromSample)
  } else {
    const json = await store.get(itemKey(item))
    const bars = json ? (JSON.parse(json) as ItemRollup).bars.filter((b) => b[0] >= since) : []
    // compaction runs once a day, so fill in from the last compacted bar (or the last 24h) with raw shards
    const fillFrom = Math.max(bars.length ? bars[bars.length - 1][0] + 1800 : 0, now - 86_400, since)
    const recent = toBars(await samplesFromShards(store, item, fillFrom, now))
    points = [...bars, ...recent].map(fromBar)
  }

  if (range === 'month') return points
  const first = points[0] ? Date.parse(points[0].timestamp) / 1000 : null
  if (first === null || now - first < SPAN[range] * MIN_COVERAGE) return null
  return points
}
