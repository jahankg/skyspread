/**
 * Archive layout in the bucket:
 *
 *   shards/2026-08-17/19/07.json   every item in shard 7, 19:00-19:59 UTC, one sample per collector run
 *   items/ENCHANTED_DIAMOND.json   30-minute candles for the last 31 days, rebuilt once a day
 *
 * Items are spread over 64 shards by a hash of their id. That's the knob
 * that keeps R2's free tier happy: each run rewrites 64 small files instead
 * of ~2,200 per-item ones (64 x 288 runs/day ~ 550k writes/month against a
 * 1M free limit), while a chart still only needs to read the one shard its
 * item lives in.
 */

export const SHARDS = 64

/** [unix seconds, bid, ask, insta-buys over 7d, insta-sells over 7d] */
export type Sample = [ts: number, bid: number, ask: number, buysWeek: number, sellsWeek: number]

export interface ShardFile {
  v: 1
  items: Record<string, Sample[]>
}

/** FNV-1a. Stable across runtimes, which is all that matters here. */
export function shardOf(id: string, shards = SHARDS): number {
  let h = 0x811c9dc5
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0) % shards
}

/** "2026-08-17" for a unix-seconds timestamp, UTC. */
export function dayOf(ts: number): string {
  return new Date(ts * 1000).toISOString().slice(0, 10)
}

export function shardKey(ts: number, shard: number): string {
  const iso = new Date(ts * 1000).toISOString()
  return `shards/${iso.slice(0, 10)}/${iso.slice(11, 13)}/${String(shard).padStart(2, '0')}.json`
}

export function itemKey(id: string): string {
  return `items/${id}.json`
}

export function parseShard(json: string | null): ShardFile {
  if (!json) return { v: 1, items: {} }
  const f = JSON.parse(json) as ShardFile
  return f && f.items ? f : { v: 1, items: {} }
}

/**
 * Adds one sample per item. If a sample with the same timestamp is already
 * there (Hypixel's cache hadn't refreshed since the last run) it's replaced,
 * not duplicated.
 */
export function appendSamples(file: ShardFile, samples: Record<string, Sample>): ShardFile {
  const items = { ...file.items }
  for (const [id, s] of Object.entries(samples)) {
    const prev = items[id] ?? []
    items[id] = prev.length && prev[prev.length - 1][0] === s[0] ? [...prev.slice(0, -1), s] : [...prev, s]
  }
  return { v: 1, items }
}

/** Hour-start timestamps (unix seconds) covering [from, to]. */
export function hoursBetween(from: number, to: number): number[] {
  const out: number[] = []
  for (let t = Math.floor(from / 3600) * 3600; t <= to; t += 3600) out.push(t)
  return out
}
