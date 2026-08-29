import { useEffect, useState } from 'react'
import { fetchHistory, type HistoryPoint, type HistoryRange, type HistorySource } from '../lib/history'

const REFRESH_MS = 60_000

export interface HistoryState {
  points: HistoryPoint[]
  source: HistorySource | null
  loading: boolean
  error: string | null
}

/** Loads history for one item/range and refreshes it every minute. Clears out when the item changes. */
export function useHistory(id: string | null, range: HistoryRange): HistoryState {
  const [state, setState] = useState<HistoryState>({ points: [], source: null, loading: false, error: null })

  useEffect(() => {
    if (!id) {
      setState({ points: [], source: null, loading: false, error: null })
      return
    }
    const ctrl = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    setState({ points: [], source: null, loading: true, error: null })

    async function load() {
      try {
        const { points, source } = await fetchHistory(id!, range, fetch, ctrl.signal)
        setState({ points, source, loading: false, error: null })
      } catch (e) {
        if (ctrl.signal.aborted) return
        setState((s) => ({ ...s, loading: false, error: (e as Error).message }))
      }
      if (!ctrl.signal.aborted) timer = setTimeout(load, REFRESH_MS)
    }

    load()
    return () => {
      ctrl.abort()
      clearTimeout(timer)
    }
  }, [id, range])

  return state
}
