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

const mid = (p: HistoryPoint) => (p.bid + p.ask) / 2
/** Bars carry highs, so a spike inside a 2-hour week bar still counts. Raw samples have high = close. */
const high = (p: HistoryPoint) => (Math.max(p.bidHigh, p.bid) + Math.max(p.askHigh, p.ask)) / 2

function inRange(points: HistoryPoint[], from: number, to: number): HistoryPoint[] {
  return points.filter((p) => p.time * 1000 >= from && p.time * 1000 < to)
}

/** Typical gap between samples in ms: ~5 minutes for day data, 2 hours for Coflnet's week. */
function spacing(points: HistoryPoint[]): number {
  if (points.length < 2) return 0
  return median(points.slice(1).map((p, i) => (p.time - points[i].time) * 1000))
}

/**
 * Windows stretch with the data's resolution: on 2-hour bars a one-hour
 * event plus an hour after it would contain nothing, so "during" also takes
 * in the bar the event started in and runs at least two bars, and "before"
 * is at least three bars long.
 */
export function impactOf(points: HistoryPoint[], occ: Occurrence, pre = 6 * H, post = 1 * H): EventImpact | null {
  const gap = spacing(points)
  const from = occ.start - gap // the bar containing the start, if bars are coarse
  const preW = Math.max(pre, 3 * gap)
  const to = Math.max(occ.end + post, occ.start + 2 * gap)
  const before = inRange(points, from - preW, from).map(mid)
  const during = inRange(points, from + 1, to)
  if (before.length < 2 || during.length < 1) return null
  const b = median(before)
  const earlier = inRange(points, from - 24 * H - preW, from - 24 * H).map(mid)
  return {
    occurrence: occ,
    before: b,
    during: median(during.map(mid)),
    change: median(during.map(mid)) / b - 1,
    peak: Math.max(...during.map(high)) / b - 1,
    runUp: earlier.length >= 2 ? b / median(earlier) - 1 : null,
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
