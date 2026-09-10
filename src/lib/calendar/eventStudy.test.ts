import { impactOf, studyAll, studyEvent } from './eventStudy'
import { EVENTS, occurrences } from './events'
import { fromSkyBlock } from './time'
import type { HistoryPoint } from '../history'

const spooky = EVENTS.find((e) => e.id === 'spooky')!
const jerry = EVENTS.find((e) => e.id === 'jerry')!

/** 5-minute mids, flat at 100 except +20% while Spooky Festival is on. */
function seriesWithSpookyPump(fromMs: number, hours: number): HistoryPoint[] {
  const spookies = occurrences(spooky, fromMs, fromMs + hours * 3_600_000)
  const pts: HistoryPoint[] = []
  for (let t = fromMs; t < fromMs + hours * 3_600_000; t += 300_000) {
    const on = spookies.some((o) => t >= o.start && t < o.end)
    const m = on ? 120 : 100
    pts.push({ time: t / 1000, bid: m - 1, ask: m + 1, bidHigh: 0, bidLow: 0, askHigh: 0, askLow: 0 })
  }
  return pts
}

const start = fromSkyBlock(400, 0, 1)

describe('impactOf', () => {
  it('measures the move against the window before', () => {
    const pts = seriesWithSpookyPump(start, 130)
    const [occ] = occurrences(spooky, start, start + 130 * 3_600_000)
    const imp = impactOf(pts, occ)!
    expect(imp.before).toBe(100)
    expect(imp.peak).toBeCloseTo(0.2)
    // during window includes an hour after the event at 100, median lands on 120 or 100
    expect(imp.change).toBeGreaterThanOrEqual(0)
    expect(imp.runUp).toBe(0)
  })

  it('needs data on both sides', () => {
    const [occ] = occurrences(spooky, start, start + 130 * 3_600_000)
    const onlyAfter = seriesWithSpookyPump(start, 130).filter((p) => p.time * 1000 >= occ.start)
    expect(impactOf(onlyAfter, occ)).toBeNull()
  })
})

describe('studyEvent / studyAll', () => {
  it('averages across occurrences', () => {
    // two SkyBlock years of data -> two Spooky Festivals
    const pts = seriesWithSpookyPump(start, 250)
    const s = studyEvent(pts, spooky)
    expect(s.n).toBe(2)
    expect(s.meanPeak).toBeCloseTo(0.2)
    expect(s.consistency).toBe(1)
  })

  it('a flat event shows no change', () => {
    const s = studyEvent(seriesWithSpookyPump(start, 130), jerry)
    expect(s.n).toBe(1)
    expect(s.meanChange).toBe(0)
  })

  it('studyAll drops events with no data and sorts by size of move', () => {
    const all = studyAll(seriesWithSpookyPump(start, 130))
    expect(all[0].event.id).toBe('spooky')
    expect(all.every((s) => s.n > 0)).toBe(true)
    expect(studyAll([])).toEqual([])
  })
})

describe('coarse data', () => {
  it('still measures a one-hour event on 2-hour bars, using bar highs for the peak', () => {
    const [occ] = occurrences(spooky, start, start + 130 * 3_600_000)
    const bars: HistoryPoint[] = []
    const first = Math.floor(occ.start / 7_200_000) * 7_200_000 - 12 * 3_600_000
    for (let t = first; t < occ.start + 12 * 3_600_000; t += 7_200_000) {
      const spiking = t <= occ.start && occ.start < t + 7_200_000
      bars.push({
        time: t / 1000,
        bid: 99,
        ask: 101,
        bidHigh: spiking ? 139 : 99,
        bidLow: 99,
        askHigh: spiking ? 141 : 101,
        askLow: 101,
      })
    }
    const imp = impactOf(bars, occ)
    expect(imp).not.toBeNull()
    expect(imp!.peak).toBeCloseTo(0.4)
    expect(imp!.before).toBe(100)
  })
})
