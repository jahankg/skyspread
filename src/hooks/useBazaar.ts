import { useEffect, useState } from 'react'
import { fetchBazaar, fetchItemNames } from '../lib/bazaar'
import type { BazaarSnapshot } from '../lib/types'

/**
 * Hypixel builds a new bazaar snapshot every 20 seconds and its CDN serves
 * that same copy until the next one (checked by polling: `lastUpdated` steps
 * by exactly 20,000ms). Polling every second would just re-download the same
 * 3.6MB, so instead we time each request to land just after the next
 * snapshot should exist.
 */
export const SNAPSHOT_MS = 20_000
/** How long after `lastUpdated` the new copy reliably shows up on the CDN. */
const CDN_LAG_MS = 1_500
/** Retry gap when we asked a little too early and got the old snapshot back. */
const RETRY_MS = 2_000

/** When to poll next, given the snapshot we have. */
export function nextPollDelay(updatedAt: number | null, now: number, gotSameSnapshot: boolean): number {
  if (updatedAt === null || gotSameSnapshot) return RETRY_MS
  const due = updatedAt + SNAPSHOT_MS + CDN_LAG_MS - now
  return Math.min(SNAPSHOT_MS, Math.max(RETRY_MS / 2, due))
}

export interface BazaarState {
  data: BazaarSnapshot | null
  error: string | null
  loading: boolean
  /** when the next request is scheduled, for the countdown in the header */
  nextAt: number | null
}

/**
 * Loads item names once, then follows Hypixel's snapshots as closely as the
 * CDN allows. Keeps showing the last good snapshot if a poll fails so the UI
 * doesn't blank out on a hiccup. `fixedMs` forces a plain interval (tests).
 */
export function useBazaar(fixedMs?: number): BazaarState {
  const [state, setState] = useState<BazaarState>({ data: null, error: null, loading: true, nextAt: null })

  useEffect(() => {
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    let names: Record<string, string> | null = null
    let last: number | null = null

    async function tick() {
      let delay = RETRY_MS * 5
      try {
        names ??= await fetchItemNames()
        const data = await fetchBazaar(names)
        const same = data.updatedAt === last
        last = data.updatedAt
        delay = fixedMs ?? nextPollDelay(data.updatedAt, Date.now(), same)
        if (!cancelled)
          setState((s) => ({
            // same snapshot: keep the old object so nothing downstream recomputes
            data: same ? s.data : data,
            error: null,
            loading: false,
            nextAt: Date.now() + delay,
          }))
      } catch (e) {
        delay = fixedMs ?? delay
        if (!cancelled)
          setState((s) => ({ ...s, error: (e as Error).message, loading: false, nextAt: Date.now() + delay }))
      }
      if (!cancelled) timer = setTimeout(tick, delay)
    }

    tick()
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [fixedMs])

  return state
}
