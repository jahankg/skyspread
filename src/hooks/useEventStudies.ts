import { useEffect, useState } from 'react'
import { studyAll, studyEvent, type EventStudy } from '../lib/calendar/eventStudy'
import type { CalendarEvent } from '../lib/calendar/events'
import type { HistoryPoint } from '../lib/history'
import { loadHistory } from '../lib/historyCache'

/**
 * Event study of one event across several items. Uses the longest history
 * available: month if the archive has it, otherwise the week.
 */
export function useEventStudies(ids: string[], event: CalendarEvent | null) {
  const [studies, setStudies] = useState<Record<string, EventStudy | 'loading' | 'error'>>({})
  const key = ids.join(',')

  useEffect(() => {
    if (!event) return
    let cancelled = false
    setStudies(Object.fromEntries(ids.map((id) => [id, 'loading'])))
    for (const id of ids) {
      longest(id)
        .then((pts) => !cancelled && setStudies((s) => ({ ...s, [id]: studyEvent(pts, event) })))
        .catch(() => !cancelled && setStudies((s) => ({ ...s, [id]: 'error' })))
    }
    return () => {
      cancelled = true
    }
    // ids is captured through `key`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, event])

  return studies
}

/** Every event's study for one item. */
export function useItemEventStudies(id: string | null) {
  const [state, setState] = useState<{ studies: EventStudy[]; loading: boolean; span: number }>({
    studies: [],
    loading: false,
    span: 0,
  })
  useEffect(() => {
    if (!id) return
    let cancelled = false
    setState({ studies: [], loading: true, span: 0 })
    longest(id)
      .then((pts) => {
        if (cancelled) return
        const span = pts.length ? (pts[pts.length - 1].time - pts[0].time) / 3600 : 0
        setState({ studies: studyAll(pts), loading: false, span })
      })
      .catch(() => !cancelled && setState({ studies: [], loading: false, span: 0 }))
    return () => {
      cancelled = true
    }
  }, [id])
  return state
}

async function longest(id: string): Promise<HistoryPoint[]> {
  const month = await loadHistory(id, 'month').catch(() => [])
  return month.length > 50 ? month : loadHistory(id, 'week')
}
