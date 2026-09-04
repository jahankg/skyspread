import { fitOU } from './ou'
import { mulberry32, normal } from './stats'
import type { HistoryPoint } from '../history'

/** Exact OU discretization, so the fit should land close to the true params. */
function simulateOU(theta: number, mu: number, sigma: number, n: number, dtHours: number, start = mu, seed = 11) {
  const rng = mulberry32(seed)
  const b = Math.exp(-theta * dtHours)
  const sd = sigma * Math.sqrt((1 - b * b) / (2 * theta))
  let x = Math.log(start)
  const pts: HistoryPoint[] = []
  for (let i = 0; i < n; i++) {
    const mid = Math.exp(x)
    pts.push({ time: i * dtHours * 3600, bid: mid, ask: mid, bidHigh: 0, bidLow: 0, askHigh: 0, askLow: 0 })
    x = Math.log(mu) + (x - Math.log(mu)) * b + sd * normal(rng)
  }
  return pts
}

describe('fitOU', () => {
  it('recovers the mean-reversion speed and level', () => {
    const fit = fitOU(simulateOU(0.5, 1000, 0.05, 5000, 0.25))!
    expect(fit.theta).toBeGreaterThan(0.35)
    expect(fit.theta).toBeLessThan(0.65)
    expect(fit.mean).toBeGreaterThan(980)
    expect(fit.mean).toBeLessThan(1020)
    expect(fit.halfLifeHours).toBeCloseTo(Math.LN2 / fit.theta, 10)
  })

  it('gives a positive z-score when the latest price is above the mean', () => {
    const pts = simulateOU(0.5, 1000, 0.05, 2000, 0.25)
    const last = pts[pts.length - 1]
    pts[pts.length - 1] = { ...last, bid: 1200, ask: 1200 }
    expect(fitOU(pts)!.z).toBeGreaterThan(2)
  })

  it('refuses to fit a trending series', () => {
    const pts = Array.from({ length: 50 }, (_, i) => ({
      time: i * 900,
      bid: 100 * 1.01 ** i,
      ask: 100 * 1.01 ** i,
      bidHigh: 0,
      bidLow: 0,
      askHigh: 0,
      askLow: 0,
    }))
    expect(fitOU(pts)).toBeNull()
  })

  it('needs enough samples', () => {
    expect(fitOU(simulateOU(0.5, 1000, 0.05, 10, 0.25))).toBeNull()
  })
})
