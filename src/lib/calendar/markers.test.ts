import { eventMarkers } from './markers'
import { EVENTS, occurrences } from './events'
import { fromSkyBlock } from './time'

const interval = 900
const from = fromSkyBlock(400, 0, 1) / 1000
// candles covering one full SkyBlock year, every 15 minutes
const times = Array.from(
  { length: (124 * 3600) / interval },
  (_, i) => Math.floor(from / interval) * interval + i * interval,
)

describe('eventMarkers', () => {
  it('shows only related events in item mode', () => {
    const ms = eventMarkers(times, interval, 'GREEN_CANDY', 'item')
    expect(ms.map((m) => m.eventId)).toEqual(['spooky'])
    expect(ms[0].text).toBe('Spooky')
  })

  it('shows every yearly event in all mode', () => {
    const ms = eventMarkers(times, interval, 'ENCHANTED_DIAMOND', 'all')
    // zoo twice, everything else once
    expect(ms).toHaveLength(EVENTS.length + 1)
  })

  it('snaps to the candle the event starts in', () => {
    const [spooky] = occurrences(
      EVENTS.find((e) => e.id === 'spooky')!,
      from * 1000,
      from * 1000 + 124 * 3_600_000,
    )
    const [m] = eventMarkers(times, interval, 'GREEN_CANDY', 'item')
    expect(m.time).toBe(Math.floor(spooky.start / 1000 / interval) * interval)
    expect(times).toContain(m.time)
  })

  it('returns nothing when off or with no candles', () => {
    expect(eventMarkers(times, interval, 'GREEN_CANDY', 'off')).toEqual([])
    expect(eventMarkers([], interval, 'GREEN_CANDY', 'all')).toEqual([])
  })
})
