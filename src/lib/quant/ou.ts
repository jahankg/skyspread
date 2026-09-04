import type { HistoryPoint } from '../history'
import { linearFit, median, std } from './stats'

/**
 * Ornstein-Uhlenbeck fit on the log mid:
 *
 *   dx = theta * (mu - x) dt + sigma dW
 *
 * Fitted by regressing x[t+1] on x[t] (an AR(1)). If b is the slope, then
 * theta = -ln(b) / dt and mu = a / (1 - b). A slope of 1 or more means the
 * price isn't pulling back to anything, so there's no fit.
 */
export interface OUFit {
  /** mean-reversion speed, per hour */
  theta: number
  /** long-run mean price (not log) */
  mean: number
  halfLifeHours: number
  /** stationary std of the log price */
  stationaryStd: number
  /** how many stationary stds the latest price sits from the mean */
  z: number
  n: number
}

export function fitOU(points: HistoryPoint[]): OUFit | null {
  if (points.length < 20) return null
  const x = points.map((p) => Math.log((p.bid + p.ask) / 2))
  const gaps = points.slice(1).map((p, i) => (p.time - points[i].time) / 3600)
  const dt = median(gaps)
  if (!(dt > 0)) return null

  const { a, b, residuals } = linearFit(x.slice(0, -1), x.slice(1))
  if (!(b > 0 && b < 1)) return null

  const theta = -Math.log(b) / dt
  const mu = a / (1 - b)
  // residual variance of an AR(1) is stationaryVar * (1 - b^2)
  const stationaryStd = std(residuals) / Math.sqrt(1 - b * b)
  return {
    theta,
    mean: Math.exp(mu),
    halfLifeHours: Math.LN2 / theta,
    stationaryStd,
    z: stationaryStd > 0 ? (x[x.length - 1] - mu) / stationaryStd : 0,
    n: points.length,
  }
}
