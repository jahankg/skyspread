import { DAY_MS, YEAR_MS, fromSkyBlock, toSkyBlock } from './time'

/**
 * Yearly SkyBlock calendar events, dates from the SkyBlock wiki's Event page.
 * `related` matches bazaar product ids whose demand the event moves; it's a
 * curated starting point, the event study is what tells you if it's real.
 */
export interface CalendarEvent {
  id: string
  name: string
  short: string
  color: string
  /** each start as [month index, day] */
  starts: [number, number][]
  /** length in SkyBlock days */
  days: number
  related?: RegExp
  note: string
}

export const EVENTS: CalendarEvent[] = [
  {
    id: 'hoppity',
    name: "Hoppity's Hunt",
    short: 'Hoppity',
    color: '#c58af9',
    starts: [[0, 1]],
    days: 93,
    related: /^RABBIT_(FOOT|HIDE)$|CHOCOLATE/,
    note: 'Early Spring 1 to Late Spring 31. Chocolate Factory egg hunt.',
  },
  {
    id: 'election',
    name: 'New mayor',
    short: 'Mayor',
    color: '#f7a600',
    starts: [[2, 27]],
    days: 1,
    note: 'Late Spring 27: votes are counted and the new mayor (and their perks) take over. Can move whole sectors.',
  },
  {
    id: 'zoo',
    name: 'Traveling Zoo',
    short: 'Zoo',
    color: '#26a69a',
    starts: [
      [3, 1],
      [9, 1],
    ],
    days: 3,
    related: /^(ENCHANTED_)?(RAW_FISH|RAW_BEEF|RAW_CHICKEN)$|^LOG(_2)?(:\d)?$|^ENCHANTED_(ACACIA|JUNGLE|DARK_OAK)_LOG$/,
    note: 'Early Summer 1-3 and Early Winter 1-3. Oringo sells pets for coins plus raw meat, fish and logs.',
  },
  {
    id: 'election-open',
    name: 'Election opens',
    short: 'Vote',
    color: '#787b86',
    starts: [[5, 27]],
    days: 1,
    note: 'Late Summer 27: candidates revealed, voting opens.',
  },
  {
    id: 'harvest',
    name: 'Harvest Feast',
    short: 'Harvest',
    color: '#d4a017',
    starts: [[6, 1]],
    days: 93,
    note: 'Early Autumn 1 to Late Autumn 31. Seasonal crops drop Seasoning and rare crops.',
  },
  {
    id: 'spooky',
    name: 'Spooky Festival',
    short: 'Spooky',
    color: '#ff7a1a',
    starts: [[7, 29]],
    days: 3,
    related: /CANDY|PUMPKIN|ECTOPLASM|WEREWOLF|SPOOKY|BAT_WING|HORROR/,
    note: 'Autumn 29-31. Spooky mobs drop Candy for the Fear Mongerer.',
  },
  {
    id: 'jerry',
    name: 'Season of Jerry',
    short: 'Jerry',
    color: '#4fc3f7',
    starts: [[11, 24]],
    days: 3,
    related: /GIFT|^(ENCHANTED_)?(PACKED_)?ICE$|SNOW|GLACIAL|WALNUT|FROZEN|WINTER/,
    note: "Late Winter 24-26. Defend Jerry's Workshop, gifts flood the bazaar.",
  },
  {
    id: 'new-year',
    name: 'New Year Celebration',
    short: 'New Year',
    color: '#ef5350',
    starts: [[11, 29]],
    days: 3,
    note: 'Late Winter 29-31. Free New Year Cake from the Baker.',
  },
]

/** Events that happen every real hour rather than on the calendar. Listed, but not drawn on charts. */
export interface HourlyEvent {
  id: string
  name: string
  /** minutes past each real hour */
  minute: number
  durationMin: number
  related?: RegExp
}

export const HOURLY: HourlyEvent[] = [
  {
    id: 'jacob',
    name: "Jacob's Farming Contest",
    minute: 15,
    durationMin: 20,
    related:
      /^(ENCHANTED_)?(WHEAT|CARROT|POTATO|PUMPKIN|MELON|SUGAR_CANE|CACTUS|NETHER_STALK|COCOA|RED_MUSHROOM|BROWN_MUSHROOM)/,
  },
  { id: 'dark-auction', name: 'Dark Auction', minute: 55, durationMin: 5 },
]

export interface Occurrence {
  event: CalendarEvent
  start: number
  end: number
}

/** Every occurrence of `ev` that overlaps [from, to] (real ms). */
export function occurrences(ev: CalendarEvent, from: number, to: number): Occurrence[] {
  const out: Occurrence[] = []
  // an event can start in the previous year and still be running, so start one year back
  for (let y = toSkyBlock(from).year - 1; y <= toSkyBlock(to).year; y++) {
    for (const [m, d] of ev.starts) {
      const start = fromSkyBlock(y, m, d)
      const end = start + ev.days * DAY_MS
      if (end > from && start <= to) out.push({ event: ev, start, end })
    }
  }
  return out.sort((a, b) => a.start - b.start)
}

export function allOccurrences(from: number, to: number, events = EVENTS): Occurrence[] {
  return events.flatMap((e) => occurrences(e, from, to)).sort((a, b) => a.start - b.start)
}

export function isRelated(ev: { related?: RegExp }, itemId: string): boolean {
  return !!ev.related && ev.related.test(itemId)
}

export function eventsForItem(itemId: string, events = EVENTS): CalendarEvent[] {
  return events.filter((e) => isRelated(e, itemId))
}

/** Events happening now or starting within `horizon` ms, soonest first. */
export function upcoming(now: number, horizon = YEAR_MS, events = EVENTS): Occurrence[] {
  return allOccurrences(now, now + horizon, events).filter((o) => o.end > now)
}

/** Next start of an hourly event at or after `now`. If it's currently running, returns this hour's start. */
export function nextHourly(ev: HourlyEvent, now: number): { start: number; end: number } {
  const hour = Math.floor(now / 3_600_000) * 3_600_000
  let start = hour + ev.minute * 60_000
  if (start + ev.durationMin * 60_000 <= now) start += 3_600_000
  return { start, end: start + ev.durationMin * 60_000 }
}
