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
