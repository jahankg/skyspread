import { useCallback, useRef, useState } from 'react'
import type { ItemSeries } from '../lib/backtest'
import { loadLongestHistory } from '../lib/historyCache'
import { mapLimit } from '../lib/async'
import type { Product } from '../lib/types'

export type UniverseKind = 'liquid' | 'thin'

/** Units/hour band for the thin universe: tradeable, but slow enough to pump. */
const THIN_BAND = [20, 500]

const flow = (p: Product) => Math.min(p.instaBuysWeek, p.instaSellsWeek) / 168

/**
 * The backtest universe, plus your watchlist on top.
 *
 *   liquid  the most-traded items right now
 *   thin    items doing 20-500 units/h, biggest coin volume first. These are
 *           the expensive, slower items pumps go after (Wither Catalyst does
 *           ~370/h at 3M each), so it's where the pump guard should earn its keep.
 *
 * Picking by today's volume is a mild look-ahead bias, which the page says
 * out loud; the alternative is pulling history for all ~1,800 items from the
 * browser, which is too slow to be useful.
 */
export function pickUniverse(
  products: Product[],
  size: number,
  watchlist: string[] = [],
  kind: UniverseKind = 'liquid',
): Product[] {
  const open = products.filter((p) => p.bid > 0 && p.ask > 0)
  const picked =
    kind === 'liquid'
      ? open.sort((a, b) => flow(b) - flow(a))
      : open
          .filter((p) => flow(p) >= THIN_BAND[0] && flow(p) < THIN_BAND[1])
          .sort((a, b) => flow(b) * b.bid - flow(a) * a.bid)
  const top = picked.slice(0, size)
  const extra = products.filter((p) => watchlist.includes(p.id) && !top.includes(p))
  return [...top, ...extra]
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
