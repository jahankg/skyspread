import { dayLabel, dayTicks, localTickMark, localTime } from './chartTime'

// a moment whose local wall-clock time we can compute the same way the formatter should
const t = Date.UTC(2026, 7, 17, 21, 5) / 1000
const local = new Date(t * 1000)

describe('localTickMark', () => {
  it('labels intraday ticks in local time, not UTC', () => {
    const hh = String(local.getHours()).padStart(2, '0')
    const mm = String(local.getMinutes()).padStart(2, '0')
    expect(localTickMark(t, 3, 'en-GB')).toBe(`${hh}:${mm}`)
  })

  it('uses the local day for day ticks', () => {
    expect(localTickMark(t, 2)).toBe(String(local.getDate()))
  })

  it('month and year ticks', () => {
    expect(localTickMark(t, 1, 'en-US')).toBe(local.toLocaleString('en-US', { month: 'short' }))
    expect(localTickMark(t, 0)).toBe(String(local.getFullYear()))
  })
})

describe('localTime', () => {
  it('includes the local hour', () => {
    expect(localTime(t, 'en-GB')).toContain(String(local.getHours()).padStart(2, '0'))
  })
})

describe('dayTicks', () => {
  const midnight = (y: number, m: number, d: number) => new Date(y, m, d).getTime() / 1000

  it('puts a tick on every local midnight in the range', () => {
    const from = midnight(2026, 7, 14) + 5 * 3600
    const to = midnight(2026, 7, 17) + 3600
    expect(dayTicks(from, to)).toEqual([midnight(2026, 7, 15), midnight(2026, 7, 16), midnight(2026, 7, 17)])
  })

  it('includes the start when it is exactly midnight', () => {
    expect(dayTicks(midnight(2026, 7, 14), midnight(2026, 7, 14) + 3600)).toEqual([midnight(2026, 7, 14)])
  })

  it('skips days on long ranges', () => {
    const from = midnight(2026, 6, 1)
    expect(dayTicks(from, from + 30 * 86_400, 8).length).toBeLessThanOrEqual(8)
  })
})

describe('dayLabel', () => {
  it('shows the weekday and local date', () => {
    expect(dayLabel(new Date(2026, 7, 17, 15).getTime() / 1000, 'en-US')).toBe('Mon 17')
  })
})
