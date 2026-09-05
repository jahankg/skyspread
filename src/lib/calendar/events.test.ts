import { EVENTS, HOURLY, allOccurrences, eventsForItem, isRelated, nextHourly, occurrences, upcoming } from './events'
import { DAY_MS, YEAR_MS, fromSkyBlock, toSkyBlock } from './time'

const spooky = EVENTS.find((e) => e.id === 'spooky')!
const zoo = EVENTS.find((e) => e.id === 'zoo')!

describe('occurrences', () => {
  it('puts Spooky Festival on Autumn 29th for 3 days (one real hour)', () => {
    const from = fromSkyBlock(400, 0, 1)
    const [o] = occurrences(spooky, from, from + YEAR_MS - 1)
    expect(toSkyBlock(o.start)).toMatchObject({ year: 400, month: 7, day: 29 })
    expect(o.end - o.start).toBe(3 * DAY_MS)
    expect(o.end - o.start).toBe(3_600_000)
  })

  it('finds both zoo visits in a year', () => {
    const from = fromSkyBlock(400, 0, 1)
    const os = occurrences(zoo, from, from + YEAR_MS - 1)
    expect(os.map((o) => toSkyBlock(o.start).month)).toEqual([3, 9])
  })

  it('includes an occurrence that started before the window but is still running', () => {
    const start = fromSkyBlock(400, 7, 29)
    expect(occurrences(spooky, start + 60_000, start + 120_000)).toHaveLength(1)
  })

  it('all occurrences are sorted', () => {
    const from = fromSkyBlock(400, 0, 1)
    const os = allOccurrences(from, from + 2 * YEAR_MS)
    expect(os.map((o) => o.start)).toEqual([...os.map((o) => o.start)].sort((a, b) => a - b))
    expect(os.length).toBeGreaterThanOrEqual(EVENTS.length * 2)
  })
})

describe('item relevance', () => {
  it.each([
    ['GREEN_CANDY', 'spooky'],
    ['ENCHANTED_PUMPKIN', 'spooky'],
    ['WHITE_GIFT', 'jerry'],
    ['ENCHANTED_PACKED_ICE', 'jerry'],
    ['ENCHANTED_RAW_BEEF', 'zoo'],
    ['LOG_2:1', 'zoo'],
  ])('%s is related to %s', (id, ev) => {
    expect(eventsForItem(id).map((e) => e.id)).toContain(ev)
  })

  it('unrelated items match nothing', () => {
    expect(eventsForItem('ENCHANTED_DIAMOND')).toEqual([])
  })

  it('events with no related list never match', () => {
    expect(
      isRelated(
        EVENTS.find((e) => e.id === 'new-year')!,
        'ANYTHING',
      ),
    ).toBe(false)
  })
})

describe('upcoming', () => {
  it('lists events still running or starting within the horizon, soonest first', () => {
    const now = fromSkyBlock(400, 7, 29) + 10 * 60_000 // ten minutes into Spooky
    const next = upcoming(now, YEAR_MS)
    // Harvest Feast runs all autumn, so it's also live and started earlier
    expect(next.slice(0, 2).map((o) => o.event.id)).toEqual(['harvest', 'spooky'])
    expect(next.every((o) => o.end > now)).toBe(true)
  })
})

describe('nextHourly', () => {
  const jacob = HOURLY.find((h) => h.id === 'jacob')!
  const at = (h: number, m: number) => Date.UTC(2026, 7, 17, h, m)

  it('finds the next contest at :15', () => {
    expect(nextHourly(jacob, at(19, 2)).start).toBe(at(19, 15))
  })

  it('returns the running one if it has not ended', () => {
    expect(nextHourly(jacob, at(19, 20)).start).toBe(at(19, 15))
  })

  it('rolls to the next hour once it ends', () => {
    expect(nextHourly(jacob, at(19, 40)).start).toBe(at(20, 15))
  })
})
