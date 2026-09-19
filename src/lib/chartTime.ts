/**
 * lightweight-charts treats timestamps as UTC and labels the axis in UTC, so
 * for anyone not in London every time on the chart was off by their UTC
 * offset. These formatters label the same timestamps in the viewer's local
 * time instead.
 */

// TickMarkType from lightweight-charts, inlined so this file has no chart dependency
const YEAR = 0
const MONTH = 1
const DAY = 2

/** Axis labels: "2026", "Aug", "17", "13:05" depending on how zoomed in the axis is. */
export function localTickMark(time: unknown, tickMarkType: number, locale?: string): string {
  const d = new Date(Number(time) * 1000)
  if (tickMarkType === YEAR) return String(d.getFullYear())
  if (tickMarkType === MONTH) return d.toLocaleString(locale, { month: 'short' })
  if (tickMarkType === DAY) return String(d.getDate())
  return d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', hour12: false })
}

/** Crosshair label: "Mon 17 Aug 13:05". */
export function localTime(time: unknown, locale?: string): string {
  const d = new Date(Number(time) * 1000)
  return d.toLocaleString(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}

/**
 * Local midnights between two unix-second times, for an axis that spans days.
 * Evenly spaced ticks from niceTicks land on times like 03:06, which say
 * nothing; day boundaries are what you actually read a week-long chart by.
 * Skips days to keep roughly `max` ticks.
 */
export function dayTicks(from: number, to: number, max = 8): number[] {
  const d = new Date(from * 1000)
  d.setHours(0, 0, 0, 0)
  if (d.getTime() / 1000 < from) d.setDate(d.getDate() + 1)
  const out: number[] = []
  while (d.getTime() / 1000 <= to) {
    out.push(d.getTime() / 1000)
    d.setDate(d.getDate() + 1)
  }
  const step = Math.ceil(out.length / max)
  return out.filter((_, i) => i % step === 0)
}

/** "Mon 17", for day ticks. */
export function dayLabel(time: number, locale?: string): string {
  const d = new Date(time * 1000)
  return `${d.toLocaleString(locale, { weekday: 'short' })} ${d.getDate()}`
}
