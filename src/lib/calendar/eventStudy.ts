import type { HistoryPoint } from '../history'
import { mean, median } from '../quant/stats'
import { EVENTS, occurrences, type CalendarEvent, type Occurrence } from './events'

/**
 * Event study: how did an item's price behave around past occurrences of an
 * event? For each occurrence with enough data on both sides:
 *
 *   before  median mid over the `pre` window right before it starts
 *   during  median mid from the start until `post` after it ends
 *   change  during / before - 1
 *   peak    highest mid in the during window / before - 1
 *   runUp   before vs the same window a day earlier, i.e. did people buy in ahead of time
 *
 * With a week of history that's one or two occurrences per yearly event, so
 * treat it as anecdote, not statistics, until the archive has a month.
 */
export interface EventImpact {
  occurrence: Occurrence
  before: number
  during: number
  change: number
  peak: number
  runUp: number | null
}

export interface EventStudy {
  event: CalendarEvent
  impacts: EventImpact[]
  n: number
  meanChange: number
  meanPeak: number
  /** share of occurrences that moved the same way as the average */
  consistency: number
}

const H = 3_600_000
const MIN_SAMPLES = 2

const mid = (p: HistoryPoint) => (p.bid + p.ask) / 2

function midsIn(points: HistoryPoint[], from: number, to: number): number[] {
  return points.filter((p) => p.time * 1000 >= from && p.time * 1000 < to).map(mid)
}

export function impactOf(points: HistoryPoint[], occ: Occurrence, pre = 6 * H, post = 1 * H): EventImpact | null {
  const before = midsIn(points, occ.start - pre, occ.start)
  const during = midsIn(points, occ.start, occ.end + post)
  if (before.length < MIN_SAMPLES || during.length < MIN_SAMPLES) return null
  const b = median(before)
  const earlier = midsIn(points, occ.start - 24 * H - pre, occ.start - 24 * H)
  return {
    occurrence: occ,
    before: b,
    during: median(during),
    change: median(during) / b - 1,
    peak: Math.max(...during) / b - 1,
    runUp: earlier.length >= MIN_SAMPLES ? b / median(earlier) - 1 : null,
  }
}

export function studyEvent(points: HistoryPoint[], event: CalendarEvent): EventStudy {
  if (!points.length) return { event, impacts: [], n: 0, meanChange: 0, meanPeak: 0, consistency: 0 }
  const from = points[0].time * 1000
  const to = points[points.length - 1].time * 1000
  const impacts = occurrences(event, from, to)
    .map((o) => impactOf(points, o))
    .filter((x): x is EventImpact => x !== null)
  const meanChange = impacts.length ? mean(impacts.map((i) => i.change)) : 0
  const sameWay = impacts.filter((i) => Math.sign(i.change) === Math.sign(meanChange)).length
  return {
    event,
    impacts,
    n: impacts.length,
    meanChange,
    meanPeak: impacts.length ? mean(impacts.map((i) => i.peak)) : 0,
    consistency: impacts.length ? sameWay / impacts.length : 0,
  }
}

/** Every event with at least one measurable occurrence, biggest average move first. */
export function studyAll(points: HistoryPoint[], events = EVENTS): EventStudy[] {
  return events
    .map((e) => studyEvent(points, e))
    .filter((s) => s.n > 0)
    .sort((a, b) => Math.abs(b.meanChange) - Math.abs(a.meanChange))
}
