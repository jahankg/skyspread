import type { HistoryPoint } from '../history'
import { quantile } from './stats'

/** Log return of the mid between two samples, and how many hours apart they were. */
export interface Ret {
  r: number
  dt: number
}

const HOUR = 3600

/** Mid-price log returns. Skips pairs with no time between them. */
export function logReturns(points: HistoryPoint[]): Ret[] {
  const out: Ret[] = []
  for (let i = 1; i < points.length; i++) {
    const dt = (points[i].time - points[i - 1].time) / HOUR
    if (dt <= 0) continue
    const a = (points[i - 1].bid + points[i - 1].ask) / 2
    const b = (points[i].bid + points[i].ask) / 2
    out.push({ r: Math.log(b / a), dt })
  }
  return out
}

/**
 * Realized volatility per sqrt(hour): sqrt(sum r^2 / sum dt). Assumes zero
 * drift, which over a day of bazaar data is far smaller than the noise.
 */
export function realizedVol(rets: Ret[]): number {
  const dt = rets.reduce((s, x) => s + x.dt, 0)
  return dt > 0 ? Math.sqrt(rets.reduce((s, x) => s + x.r * x.r, 0) / dt) : NaN
}

/**
 * Realized vol with the biggest moves capped (winsorized) at the `q`
 * quantile of absolute moves, so one pump-and-dump doesn't dominate.
 *
 * Why not a median/MAD estimator: on the bazaar most price changes are 0.1
 * coin undercuts and the real risk is in occasional jumps. A median-based
 * estimate sees only the undercuts and reports ~0 vol. Capping just the top
 * couple of percent keeps the regular jumps and drops the freak ones.
 */
export function trimmedVol(rets: Ret[], q = 0.98): number {
  if (!rets.length) return NaN
  const z = rets.map((x) => x.r / Math.sqrt(x.dt))
  const moves = z.filter((v) => v !== 0).map(Math.abs)
  if (!moves.length) return 0
  const cap = quantile(
    moves.sort((a, b) => a - b),
    q,
  )
  const dt = rets.reduce((s, x) => s + x.dt, 0)
  const sumSq = rets.reduce((s, x, i) => s + Math.min(Math.abs(z[i]), cap) ** 2 * x.dt, 0)
  return Math.sqrt(sumSq / dt)
}

/**
 * RiskMetrics-style EWMA on the per-hour variance. Weights recent moves more,
 * so it reacts when an item suddenly gets volatile.
 */
export function ewmaVol(rets: Ret[], lambda = 0.94): number {
  if (!rets.length) return NaN
  let v = rets[0].r ** 2 / rets[0].dt
  for (let i = 1; i < rets.length; i++) v = lambda * v + (1 - lambda) * (rets[i].r ** 2 / rets[i].dt)
  return Math.sqrt(v)
}

export interface VolEstimate {
  realized: number
  trimmed: number
  ewma: number
  samples: number
}

/** Needs at least 10 returns to say anything. */
export function estimateVol(points: HistoryPoint[]): VolEstimate | null {
  const rets = logReturns(points)
  if (rets.length < 10) return null
  return { realized: realizedVol(rets), trimmed: trimmedVol(rets), ewma: ewmaVol(rets), samples: rets.length }
}
