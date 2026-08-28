import { SHARDS, dayOf, itemKey, parseShard, shardKey, type Sample } from './shards'
import { mapLimit, type ObjectStore } from './store'

/** [bucket start, bid low, bid high, ask low, ask high, bid close, ask close, buysWeek, sellsWeek] */
export type Bar = [
  t: number,
  loB: number,
  hiB: number,
  loA: number,
  hiA: number,
  bid: number,
  ask: number,
  buys: number,
  sells: number,
]

export interface ItemRollup {
  v: 1
  bars: Bar[]
}

export const BAR_SECONDS = 1800
export const KEEP_DAYS = 31

/** Buckets raw samples (sorted by time) into 30-minute bars. */
export function toBars(samples: Sample[], size = BAR_SECONDS): Bar[] {
  const bars: Bar[] = []
  for (const [ts, bid, ask, buys, sells] of samples) {
    const t = Math.floor(ts / size) * size
    const last = bars[bars.length - 1]
    if (last && last[0] === t) {
      last[1] = Math.min(last[1], bid)
      last[2] = Math.max(last[2], bid)
      last[3] = Math.min(last[3], ask)
      last[4] = Math.max(last[4], ask)
      last[5] = bid
      last[6] = ask
      last[7] = buys
      last[8] = sells
    } else {
      bars.push([t, bid, bid, ask, ask, bid, ask, buys, sells])
    }
  }
  return bars
}

/** New bars replace old ones with the same start, then anything older than `keepDays` is dropped. */
export function mergeBars(existing: Bar[], incoming: Bar[], nowTs: number, keepDays = KEEP_DAYS): Bar[] {
  const byT = new Map(existing.map((b) => [b[0], b]))
  for (const b of incoming) byT.set(b[0], b)
  const cutoff = nowTs - keepDays * 86_400
  return [...byT.values()].filter((b) => b[0] >= cutoff).sort((a, b) => a[0] - b[0])
}

/**
 * Rolls one UTC day of hourly shards up into each item's 30-minute history.
 * Safe to run twice for the same day.
 */
export async function compactDay(store: ObjectStore, day: string, nowTs = Date.now() / 1000) {
  const dayStart = Date.parse(`${day}T00:00:00Z`) / 1000
  if (!Number.isFinite(dayStart) || dayOf(dayStart) !== day) throw new Error(`bad day: ${day}`)

  // gather every item's samples for the day
  const keys: string[] = []
  for (let h = 0; h < 24; h++) for (let s = 0; s < SHARDS; s++) keys.push(shardKey(dayStart + h * 3600, s))
  const files = await mapLimit(keys, 32, (k) => store.get(k))
  const samples = new Map<string, Sample[]>()
  for (const json of files) {
    if (!json) continue
    for (const [id, list] of Object.entries(parseShard(json).items)) {
      samples.set(id, [...(samples.get(id) ?? []), ...list])
    }
  }

  await mapLimit([...samples], 32, async ([id, list]) => {
    const key = itemKey(id)
    const prev = await store.get(key)
    const existing: Bar[] = prev ? (JSON.parse(prev) as ItemRollup).bars : []
    const bars = mergeBars(existing, toBars(list.sort((a, b) => a[0] - b[0])), nowTs)
    await store.put(key, JSON.stringify({ v: 1, bars } satisfies ItemRollup))
  })

  return { items: samples.size, shardFiles: files.filter(Boolean).length }
}
