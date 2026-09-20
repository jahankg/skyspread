import { EVENTS, allOccurrences, isRelated, type CalendarEvent } from './events'

export type EventMode = 'off' | 'item' | 'all'

export interface EventBand {
  /** unix seconds */
  start: number
  end: number
  name: string
  short: string
  color: string
  eventId: string
}

/**
 * Calendar events overlapping [from, to] (unix seconds), drawn as shaded
 * bands behind the candles. Includes events that started before the chart
 * does and are still running, which start-only markers used to miss.
 * "item" keeps the events related to the item, "all" keeps every yearly one.
 */
export function eventBands(
  from: number,
  to: number,
  itemId: string,
  mode: EventMode,
  events: CalendarEvent[] = EVENTS,
): EventBand[] {
  if (mode === 'off' || !(to > from)) return []
  const pool = mode === 'all' ? events : events.filter((e) => isRelated(e, itemId))
  return allOccurrences(from * 1000, to * 1000, pool).map((o) => ({
    start: o.start / 1000,
    end: o.end / 1000,
    name: o.event.name,
    short: o.event.short,
    color: o.event.color,
    eventId: o.event.id,
  }))
}

/** The next event (by start) after `now` in ms, for the "next up" note. */
export function nextEvent(now: number, itemId: string, mode: EventMode, events: CalendarEvent[] = EVENTS) {
  if (mode === 'off') return null
  const pool = mode === 'all' ? events : events.filter((e) => isRelated(e, itemId))
  return allOccurrences(now, now + 124 * 3_600_000, pool).find((o) => o.start > now) ?? null
}

/**
 * Where a time falls on the chart's logical axis, where candle i sits at
 * logical i and spans i - 0.5 to i + 0.5. Works off the candle times rather
 * than assuming they're evenly spaced, since history can have gaps. Times
 * inside a gap clamp to the end of the candle before it; times outside the
 * data extrapolate at one candle per interval.
 */
export function timeToLogical(times: number[], interval: number, t: number): number {
  if (!times.length) return 0
  if (t < times[0]) return -0.5 + (t - times[0]) / interval
  let lo = 0
  let hi = times.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (times[mid] <= t) lo = mid
    else hi = mid - 1
  }
  const over = (t - times[lo]) / interval
  return lo === times.length - 1 ? lo - 0.5 + over : lo - 0.5 + Math.min(1, over)
}

/**
 * Stacks labels into rows so none overlap: each goes in the first row whose
 * last label ends before it starts. Returns the row for each input, in order.
 */
export function labelRows(spans: { left: number; width: number }[], maxRows = 3, gap = 6): number[] {
  const ends: number[] = []
  const rows = new Array<number>(spans.length)
  const order = spans.map((_, i) => i).sort((a, b) => spans[a].left - spans[b].left)
  for (const i of order) {
    let row = ends.findIndex((end) => end + gap <= spans[i].left)
    if (row === -1) row = ends.length < maxRows ? ends.length : maxRows - 1
    ends[row] = Math.max(ends[row] ?? -Infinity, spans[i].left + spans[i].width)
    rows[i] = row
  }
  return rows
}
