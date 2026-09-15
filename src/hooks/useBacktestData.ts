import { useCallback, useRef, useState } from 'react'
import type { ItemSeries } from '../lib/backtest'
import { loadLongestHistory } from '../lib/historyCache'
import { mapLimit } from '../lib/async'
import type { Product } from '../lib/types'

/**
 * The backtest universe: the most-traded items right now (plus your
 * watchlist). Picking by today's volume is a mild look-ahead bias, which the
 * page says out loud; the alternative is pulling history for all ~1,800
 * items from the browser, which is too slow to be useful.
 */
export function pickUniverse(products: Product[], size: number, watchlist: string[] = []): Product[] {
  const liquid = products
    .filter((p) => p.bid > 0 && p.ask > 0)
    .sort((a, b) => Math.min(b.instaBuysWeek, b.instaSellsWeek) - Math.min(a.instaBuysWeek, a.instaSellsWeek))
    .slice(0, size)
  const extra = products.filter((p) => watchlist.includes(p.id) && !liquid.includes(p))
  return [...liquid, ...extra]
}

export function useBacktestData() {
  const [series, setSeries] = useState<ItemSeries[]>([])
  const [progress, setProgress] = useState({ done: 0, total: 0, failed: 0 })
  const [loading, setLoading] = useState(false)
  const run = useRef(0)

  const load = useCallback(async (universe: Product[]) => {
    const id = ++run.current
    setLoading(true)
    setSeries([])
    setProgress({ done: 0, total: universe.length, failed: 0 })
    const out: ItemSeries[] = []
    await mapLimit(universe, 6, async (product) => {
      try {
        const points = await loadLongestHistory(product.id)
        if (points.length) out.push({ product, points })
      } catch {
        if (id === run.current) setProgress((p) => ({ ...p, failed: p.failed + 1 }))
      }
      if (id === run.current) setProgress((p) => ({ ...p, done: p.done + 1 }))
    })
    if (id !== run.current) return
    setSeries(out)
    setLoading(false)
  }, [])

  return { series, progress, loading, load }
}
