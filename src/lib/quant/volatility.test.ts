import { estimateVol, ewmaVol, logReturns, realizedVol, trimmedVol } from './volatility'
import { mulberry32, normal } from './stats'
import type { HistoryPoint } from '../history'

/** Random-walk mids with a known per-hour vol, sampled every `step` seconds. */
function walk(sigma: number, n: number, step = 300, seed = 3): HistoryPoint[] {
  const rng = mulberry32(seed)
  let logMid = Math.log(1000)
  const pts: HistoryPoint[] = []
  for (let i = 0; i < n; i++) {
    const mid = Math.exp(logMid)
    pts.push({ time: i * step, bid: mid - 1, ask: mid + 1, bidHigh: 0, bidLow: 0, askHigh: 0, askLow: 0 })
    logMid += sigma * Math.sqrt(step / 3600) * normal(rng)
  }
  return pts
}

describe('logReturns', () => {
  it('uses the mid and time gaps in hours', () => {
    const pts = walk(0, 3, 1800)
    const rets = logReturns(pts)
    expect(rets).toHaveLength(2)
    expect(rets[0]).toEqual({ r: 0, dt: 0.5 })
  })

  it('skips duplicate timestamps', () => {
    const [a] = walk(0, 1)
    expect(logReturns([a, a])).toEqual([])
  })
})

describe('vol estimators', () => {
  const pts = walk(0.02, 3000)
  const rets = logReturns(pts)

  it('realized vol recovers the true sigma', () => {
    expect(realizedVol(rets)).toBeCloseTo(0.02, 2)
  })

  it('trimmed vol is close on clean data (it only caps the top 2%)', () => {
    expect(trimmedVol(rets)).toBeCloseTo(0.02, 2)
  })

  it('trimmed vol shrugs off a manipulation spike, realized does not', () => {
    const spiked = [...rets, { r: Math.log(10), dt: 1 / 12 }, { r: -Math.log(10), dt: 1 / 12 }]
    expect(realizedVol(spiked)).toBeGreaterThan(0.1)
    expect(trimmedVol(spiked)).toBeCloseTo(0.02, 2)
  })

  it('still works when the price sits still most of the time', () => {
    // 80% of samples unchanged, the rest normal moves: true vol is sqrt(0.2) * s
    const rng = mulberry32(4)
    const s = 0.05
    const sticky = Array.from({ length: 5000 }, () => ({ r: rng() < 0.8 ? 0 : s * normal(rng), dt: 1 }))
    expect(trimmedVol(sticky)).toBeCloseTo(Math.sqrt(0.2) * s, 2)
  })

  it('keeps jump risk that a median-based estimate would miss', () => {
    // mostly tiny tick moves plus a jump every ~20 samples, like a thin bazaar item
    const rng = mulberry32(8)
    const jumpy = Array.from({ length: 2000 }, () => ({
      r: rng() < 0.05 ? 0.1 * normal(rng) : 1e-6 * normal(rng),
      dt: 1,
    }))
    expect(trimmedVol(jumpy)).toBeGreaterThan(0.5 * realizedVol(jumpy))
  })

  it('is 0 for a price that never moved', () => {
    expect(
      trimmedVol([
        { r: 0, dt: 1 },
        { r: 0, dt: 1 },
      ]),
    ).toBe(0)
  })

  it('ewma reacts to a recent jump in volatility', () => {
    const calmThenWild = [...logReturns(walk(0.01, 500)), ...logReturns(walk(0.1, 100, 300, 9))]
    expect(ewmaVol(calmThenWild)).toBeGreaterThan(realizedVol(calmThenWild))
  })

  it('estimateVol needs enough data', () => {
    expect(estimateVol(walk(0.02, 5))).toBeNull()
    expect(estimateVol(pts)!.samples).toBe(2999)
  })
})
