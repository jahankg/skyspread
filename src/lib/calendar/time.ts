/**
 * SkyBlock time. Year 1, Early Spring 1st 00:00 was 2019-06-11 17:55:00 UTC,
 * one SkyBlock day is 20 real minutes, a month is 31 days and a year is 12
 * months, so a year is 5 days 4 hours of real time.
 * Source: hypixelskyblock.minecraft.wiki/w/SkyBlock_Year
 */

export const EPOCH_MS = 1_560_275_700_000
export const DAY_MS = 20 * 60_000
export const HOUR_MS = DAY_MS / 24 // 50 real seconds
export const MONTH_DAYS = 31
export const MONTH_MS = MONTH_DAYS * DAY_MS
export const YEAR_MS = 12 * MONTH_MS

export const MONTHS = [
  'Early Spring',
  'Spring',
  'Late Spring',
  'Early Summer',
  'Summer',
  'Late Summer',
  'Early Autumn',
  'Autumn',
  'Late Autumn',
  'Early Winter',
  'Winter',
  'Late Winter',
] as const

export interface SkyBlockDate {
  year: number
  /** 0 = Early Spring ... 11 = Late Winter */
  month: number
  /** 1-31 */
  day: number
  hour: number
  minute: number
}

export function toSkyBlock(ms: number): SkyBlockDate {
  const t = ms - EPOCH_MS
  const year = Math.floor(t / YEAR_MS) + 1
  const inYear = t - (year - 1) * YEAR_MS
  const month = Math.floor(inYear / MONTH_MS)
  const inMonth = inYear - month * MONTH_MS
  const day = Math.floor(inMonth / DAY_MS) + 1
  const inDay = inMonth - (day - 1) * DAY_MS
  const hour = Math.floor(inDay / HOUR_MS)
  const minute = Math.floor(((inDay - hour * HOUR_MS) / HOUR_MS) * 60)
  return { year, month, day, hour, minute }
}

/** Real-time ms for the start of a SkyBlock date (and optional hour). */
export function fromSkyBlock(year: number, month: number, day: number, hour = 0): number {
  return EPOCH_MS + (year - 1) * YEAR_MS + month * MONTH_MS + (day - 1) * DAY_MS + hour * HOUR_MS
}

function ordinal(n: number): string {
  const s = n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')
  return `${n}${s}`
}

/** "Late Autumn 12th, Year 412" */
export function formatDate(d: SkyBlockDate): string {
  return `${MONTHS[d.month]} ${ordinal(d.day)}, Year ${d.year}`
}

/** In-game clock as 12-hour time, the way the game shows it: "2:30pm" */
export function formatClock(d: SkyBlockDate): string {
  const h = d.hour % 12 === 0 ? 12 : d.hour % 12
  const m = String(Math.floor(d.minute / 10) * 10).padStart(2, '0') // the game ticks in 10-minute steps
  return `${h}:${m}${d.hour < 12 ? 'am' : 'pm'}`
}
