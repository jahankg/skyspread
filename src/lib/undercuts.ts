import type { Product } from './types'

/**
 * How often an item's best price gets beaten, measured by comparing
 * consecutive bazaar snapshots (Hypixel publishes one every 20 seconds).
 *
 *   bid beaten  the best buy order went UP, i.e. someone placed a higher one
 *   ask beaten  the best sell offer went DOWN, i.e. someone undercut it
 *
 * Fills and cancels only ever move the best price the other way, so a strict
 * improvement means a new order jumped the queue. Several undercuts inside
 * one 20s window count as one, so the rates are a lower bound.
 */
export interface BeatStats {
  /** decayed counts, see recordSnapshot */
  bidBeats: number
  askBeats: number
  /** decayed seconds of observation */
  seconds: number
}

export type BeatLog = Record<string, BeatStats>

/** Older observations fade with this time constant, so rates reflect roughly the last hour. */
export const BEAT_MEMORY_S = 3600

/** Snapshots further apart than this aren't compared; anything could have happened in between. */
const MAX_GAP_S = 120

/** True when the best price on each side improved between two snapshots of the same item. */
export function beaten(prev: Pick<Product, 'bid' | 'ask'>, next: Pick<Product, 'bid' | 'ask'>) {
  return {
    bid: prev.bid > 0 && next.bid > prev.bid,
    ask: prev.ask > 0 && next.ask > 0 && next.ask < prev.ask,
  }
}

/** A log entry with anything missing or non-finite (an older saved format, say) read as 0. */
function clean(s: Partial<BeatStats> | undefined): BeatStats {
  const n = (x: number | undefined) => (Number.isFinite(x) ? x! : 0)
  return {
    bidBeats: n(s?.bidBeats),
    askBeats: n(s?.askBeats),
    seconds: n(s?.seconds),
  }
}

type Snap = Pick<Product, 'id' | 'bid' | 'ask'>

/**
 * Folds one pair of snapshots into the log. Counts and observed time both
 * decay with `BEAT_MEMORY_S`, so their ratio is a rolling rate without
 * having to keep every snapshot around.
 */
export function recordSnapshot(
  log: BeatLog,
  prev: { updatedAt: number; products: Snap[] },
  next: { updatedAt: number; products: Snap[] },
): BeatLog {
  const dt = (next.updatedAt - prev.updatedAt) / 1000
  if (!(dt > 0) || dt > MAX_GAP_S) return log
  const decay = Math.exp(-dt / BEAT_MEMORY_S)
  const before = new Map(prev.products.map((p) => [p.id, p]))
  const out: BeatLog = {}
  for (const p of next.products) {
    const old = before.get(p.id)
    if (!old) continue
    const s = clean(log[p.id])
    const b = beaten(old, p)
    out[p.id] = {
      bidBeats: s.bidBeats * decay + (b.bid ? 1 : 0),
      askBeats: s.askBeats * decay + (b.ask ? 1 : 0),
      seconds: s.seconds * decay + dt,
    }
  }
  return out
}

/** Minimum observation before a measured rate is trusted over the estimate. */
export const MIN_OBSERVED_S = 600

/** Hypixel's snapshot interval. */
const SNAPSHOT_S = 20
/** Above this share of snapshots with a beat the correction blows up, so cap it there. */
const MAX_SHARE = 0.95

/**
 * A snapshot can only show one beat, so counting snapshots with a beat
 * undercounts busy items: an item beaten every 5 seconds would read as one
 * every 20. If beats arrive at random at rate λ, a 20s window has at least
 * one with probability p = 1 - e^(-20λ), so λ = -ln(1 - p) / 20. Quiet items
 * barely change; contested ones roughly double.
 */
export function correctedRate(beats: number, seconds: number): number {
  const p = Math.min(MAX_SHARE, beats / (seconds / SNAPSHOT_S))
  return (-Math.log(1 - p) / SNAPSHOT_S) * 3600
}

/** Beats per hour on each side, or null if we haven't watched the item long enough. */
export function beatsPerHour(s: BeatStats | undefined): { bid: number; ask: number } | null {
  if (!s || s.seconds < MIN_OBSERVED_S) return null
  return { bid: correctedRate(s.bidBeats, s.seconds), ask: correctedRate(s.askBeats, s.seconds) }
}
