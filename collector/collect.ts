import { fetchBazaar } from '../src/lib/bazaar'
import type { BazaarSnapshot } from '../src/lib/types'
import { appendSamples, parseShard, shardKey, shardOf, type Sample } from './shards'
import { mapLimit, type ObjectStore } from './store'

/** Groups one bazaar snapshot into per-shard samples. Items with an empty book side are skipped. */
export function samplesByShard(snap: BazaarSnapshot): Map<number, Record<string, Sample>> {
  const ts = Math.floor(snap.updatedAt / 60_000) * 60
  const out = new Map<number, Record<string, Sample>>()
  for (const p of snap.products) {
    if (p.bid <= 0 || p.ask <= 0) continue
    const shard = shardOf(p.id)
    const bucket = out.get(shard) ?? {}
    bucket[p.id] = [ts, p.bid, p.ask, p.instaBuysWeek, p.instaSellsWeek]
    out.set(shard, bucket)
  }
  return out
}

/**
 * One collector run: snapshot the bazaar and append a sample for every item
 * to this hour's shard files. Read-modify-write, so runs must not overlap
 * (the workflow's concurrency group takes care of that).
 */
export async function collectOnce(
  store: ObjectStore,
  fetchFn: typeof fetch = fetch,
): Promise<{ items: number; files: number; ts: number }> {
  const snap = await fetchBazaar({}, fetchFn)
  const ts = Math.floor(snap.updatedAt / 60_000) * 60
  const groups = [...samplesByShard(snap)]
  await mapLimit(groups, 16, async ([shard, samples]) => {
    const key = shardKey(ts, shard)
    await store.put(key, JSON.stringify(appendSamples(parseShard(await store.get(key)), samples)))
  })
  return { items: groups.reduce((s, [, g]) => s + Object.keys(g).length, 0), files: groups.length, ts }
}
