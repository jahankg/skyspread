import { EVENTS, allOccurrences, isRelated, type CalendarEvent } from './events'

export type EventMode = 'off' | 'item' | 'all'

export interface EventMarker {
  /** unix seconds, snapped to the candle the event starts in */
  time: number
  text: string
  color: string
  eventId: string
}

/**
 * Chart markers for calendar events that start inside the visible candles.
 * "item" only shows events related to the item, "all" shows every yearly
 * event. Times snap to the candle bucket because the chart can only anchor
 * a marker to an existing bar.
 */
export function eventMarkers(
  candleTimes: number[],
  interval: number,
  itemId: string,
  mode: EventMode,
  events: CalendarEvent[] = EVENTS,
): EventMarker[] {
  if (mode === 'off' || !candleTimes.length) return []
  const first = candleTimes[0]
  const last = candleTimes[candleTimes.length - 1] + interval
  const have = new Set(candleTimes)
  const pool = mode === 'all' ? events : events.filter((e) => isRelated(e, itemId))

  return allOccurrences(first * 1000, last * 1000, pool)
    .filter((o) => o.start >= first * 1000)
    .map((o) => ({
      time: Math.floor(o.start / 1000 / interval) * interval,
      text: o.event.short,
      color: o.event.color,
      eventId: o.event.id,
    }))
    .filter((m) => have.has(m.time))
}
