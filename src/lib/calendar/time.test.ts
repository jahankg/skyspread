import { EPOCH_MS, DAY_MS, HOUR_MS, YEAR_MS, formatClock, formatDate, fromSkyBlock, toSkyBlock } from './time'

describe('SkyBlock time', () => {
  it('starts Year 1 Early Spring 1st at the epoch', () => {
    expect(toSkyBlock(EPOCH_MS)).toEqual({ year: 1, month: 0, day: 1, hour: 0, minute: 0 })
    expect(new Date(EPOCH_MS).toISOString()).toBe('2019-06-11T17:55:00.000Z')
  })

  it('a year is 5 days 4 hours of real time', () => {
    expect(YEAR_MS).toBe((5 * 24 + 4) * 3_600_000)
    expect(toSkyBlock(EPOCH_MS + YEAR_MS).year).toBe(2)
  })

  it('a day is 20 minutes and an hour 50 seconds', () => {
    expect(DAY_MS).toBe(1_200_000)
    expect(HOUR_MS).toBe(50_000)
    expect(toSkyBlock(EPOCH_MS + DAY_MS + 3 * HOUR_MS + HOUR_MS / 2)).toEqual({
      year: 1,
      month: 0,
      day: 2,
      hour: 3,
      minute: 30,
    })
  })

  it('round-trips', () => {
    const t = fromSkyBlock(412, 7, 29, 6)
    expect(toSkyBlock(t)).toEqual({ year: 412, month: 7, day: 29, hour: 6, minute: 0 })
  })

  it('formats like the game', () => {
    expect(formatDate({ year: 412, month: 8, day: 12, hour: 0, minute: 0 })).toBe('Late Autumn 12th, Year 412')
    expect(formatDate({ year: 1, month: 0, day: 1, hour: 0, minute: 0 })).toBe('Early Spring 1st, Year 1')
    expect(formatDate({ year: 1, month: 0, day: 22, hour: 0, minute: 0 })).toBe('Early Spring 22nd, Year 1')
    expect(formatDate({ year: 1, month: 0, day: 13, hour: 0, minute: 0 })).toBe('Early Spring 13th, Year 1')
    expect(formatClock({ year: 1, month: 0, day: 1, hour: 14, minute: 37 })).toBe('2:30pm')
    expect(formatClock({ year: 1, month: 0, day: 1, hour: 0, minute: 5 })).toBe('12:00am')
  })
})
