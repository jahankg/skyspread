import type { OrderLevel } from '../types'
import { poissonCdf } from './stats'

/**
 * Fill model: treat the units that trade against your side of the book as a
 * Poisson process with rate `rate` units/hour. Your order fills once `ahead +
 * units` have traded, so
 *
 *   P(filled within t) = P(N(t) >= ahead + units),  N(t) ~ Poisson(rate * t)
 *
 * Real trades arrive in lumps (someone insta-sells 640 at once), which makes
 * the true distribution wider than this. Treat the numbers as a decent
 * central estimate, not a guarantee.
 */
export function fillProbability(units: number, rate: number, hours: number, ahead = 0): number {
  const need = Math.ceil(units + ahead)
  if (need <= 0) return 1
  if (rate <= 0 || hours <= 0) return 0
  return 1 - poissonCdf(need - 1, rate * hours)
}

/** Hours until the fill probability reaches `p`. Bisection, since the CDF has no nice inverse. */
export function hoursToFill(units: number, rate: number, p = 0.5, ahead = 0): number {
  if (units + ahead <= 0) return 0
  if (rate <= 0) return Infinity
  let lo = 0
  let hi = Math.max(1, ((units + ahead) / rate) * 4)
  while (fillProbability(units, rate, hi, ahead) < p) hi *= 2
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2
    if (fillProbability(units, rate, mid, ahead) >= p) hi = mid
    else lo = mid
  }
  return hi
}

/**
 * Units that would fill before an order placed at `price`. Bazaar matching
 * is price then time priority, so anything at a better price or the same
 * price (placed earlier) goes first.
 */
export function queueAhead(levels: OrderLevel[], price: number, side: 'bid' | 'ask'): number {
  return levels
    .filter((l) => (side === 'bid' ? l.pricePerUnit >= price : l.pricePerUnit <= price))
    .reduce((s, l) => s + l.amount, 0)
}

/** P(fill) sampled over time, for charting. */
export function fillCurve(units: number, rate: number, maxHours: number, steps = 48, ahead = 0) {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const h = (maxHours * i) / steps
    return { x: h, y: fillProbability(units, rate, h, ahead) }
  })
}
