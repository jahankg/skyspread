import { eventBands, labelRows, nextEvent, timeToLogical } from './markers'
import { EVENTS, occurrences } from './events'
import { fromSkyBlock } from './time'

const H = 3600
const yearStart = fromSkyBlock(400, 0, 1) / 1000
const yearEnd = yearStart + 124 * H

describe('eventBands', () => {
  it('shows only related events in item mode', () => {
    const bands = eventBands(yearStart, yearEnd, 'GREEN_CANDY', 'item')
    expect(bands.map((b) => b.eventId)).toEqual(['spooky'])
    expect(bands[0].name).toBe('Spooky Festival')
  })

  it('shows every yearly event in all mode', () => {
    const ids = eventBands(yearStart + 1, yearEnd - 1, 'ENCHANTED_DIAMOND', 'all').map((b) => b.eventId)
    for (const e of EVENTS) expect(ids).toContain(e.id)
  })

  it('includes an event that started before the chart and is still running', () => {
    const jerry = EVENTS.find((e) => e.id === 'jerry')!
    const [occ] = occurrences(jerry, yearStart * 1000, yearEnd * 1000)
    const midway = (occ.start + occ.end) / 2 / 1000
    const bands = eventBands(midway, midway + 2 * H, 'RED_GIFT', 'item')
    expect(bands).toHaveLength(1)
    expect(bands[0].start).toBe(occ.start / 1000)
    expect(bands[0].end).toBe(occ.end / 1000)
  })

  it('returns nothing when off or the range is empty', () => {
    expect(eventBands(yearStart, yearEnd, 'GREEN_CANDY', 'off')).toEqual([])
    expect(eventBands(yearStart, yearStart, 'GREEN_CANDY', 'all')).toEqual([])
  })
})

describe('nextEvent', () => {
  it('finds the next related event after now', () => {
    const next = nextEvent(yearStart * 1000, 'RED_GIFT', 'item')!
    expect(next.event.id).toBe('jerry')
    expect(next.start).toBeGreaterThan(yearStart * 1000)
  })

  it('is null when off or nothing is related', () => {
    expect(nextEvent(yearStart * 1000, 'RED_GIFT', 'off')).toBeNull()
    expect(nextEvent(yearStart * 1000, 'NOTHING_RELATED', 'item')).toBeNull()
  })
})

describe('timeToLogical', () => {
  const times = [1000, 1900, 2800, 4600] // a missing candle at 3700

  it('puts the start of a candle half a bar left of its center', () => {
    expect(timeToLogical(times, 900, 1000)).toBe(-0.5)
    expect(timeToLogical(times, 900, 1900)).toBe(0.5)
    expect(timeToLogical(times, 900, 1450)).toBe(0)
  })

  it('clamps times in a gap to the end of the candle before it', () => {
    expect(timeToLogical(times, 900, 4000)).toBe(2.5)
  })

  it('extrapolates outside the data', () => {
    expect(timeToLogical(times, 900, 100)).toBe(-1.5)
    expect(timeToLogical(times, 900, 4600 + 1800)).toBe(4.5)
  })
})

describe('labelRows', () => {
  it('keeps labels that fit on the first row', () => {
    expect(
      labelRows([
        { left: 0, width: 40 },
        { left: 100, width: 40 },
      ]),
    ).toEqual([0, 0])
  })

  it('moves an overlapping label down a row', () => {
    expect(
      labelRows([
        { left: 0, width: 60 },
        { left: 30, width: 60 },
        { left: 70, width: 40 },
      ]),
    ).toEqual([0, 1, 0])
  })

  it('caps the number of rows', () => {
    const spans = Array.from({ length: 5 }, () => ({ left: 0, width: 50 }))
    expect(Math.max(...labelRows(spans, 3))).toBe(2)
  })
})
