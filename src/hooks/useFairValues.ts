import { useEffect, useState } from 'react'
import { fairValue, loadHistory } from '../lib/historyCache'

/**
 * Recent median price for a handful of items, used by the pump guard. Only
 * fetched for the items that matter (the top of the screener and whatever is
 * selected), refreshed when the list changes or every 10 minutes.
 */
export function useFairValues(ids: string[]): ReadonlyMap<string, number> {
  const [fair, setFair] = useState<ReadonlyMap<string, number>>(new Map())
  const key = [...ids].sort().join(',')
  const [tick, setTick] = useState(0)

  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 10 * 60_000)
    return () => clearInterval(id)
  }, [])

  useEffect(() => {
    if (!key) return
    let cancelled = false
    for (const id of key.split(',')) {
      loadHistory(id, 'day')
        .then((pts) => {
          const v = fairValue(pts)
          if (!cancelled && v !== null) setFair((m) => (m.get(id) === v ? m : new Map(m).set(id, v)))
        })
        .catch(() => {})
    }
    return () => {
      cancelled = true
    }
  }, [key, tick])

  return fair
}
