/** Smallest price step on the bazaar. */
export const TICK = 0.1

/** Base bazaar tax on sell offers. Bazaar Flipper upgrades bring it down to 1%. */
export const DEFAULT_TAX = 0.0125

/** Max units in one bazaar order. */
export const MAX_ORDER_UNITS = 71_680

const HOURS_PER_WEEK = 168

/** Round to one decimal so float noise like 1279.1000000000001 doesn't leak into the UI. */
export function roundTick(x: number): number {
  return Math.round(x * 10) / 10
}

/**
 * Where to put your orders to be first in line: one tick above the best bid
 * and one tick below the best ask.
 */
export function orderPrices(bid: number, ask: number): { buyAt: number; sellAt: number } {
  return { buyAt: roundTick(bid + TICK), sellAt: roundTick(ask - TICK) }
}

/**
 * Coins made per unit if both orders fill at the undercut prices.
 * Can be negative when the spread is too thin to cover tax.
 */
export function profitPerItem(bid: number, ask: number, tax = DEFAULT_TAX): number {
  if (bid <= 0 || ask <= 0) return 0
  const { buyAt, sellAt } = orderPrices(bid, ask)
  return sellAt * (1 - tax) - buyAt
}

/** Profit as a fraction of what you paid, e.g. 0.05 = 5%. */
export function marginPct(bid: number, ask: number, tax = DEFAULT_TAX): number {
  if (bid <= 0) return 0
  return profitPerItem(bid, ask, tax) / orderPrices(bid, ask).buyAt
}

/**
 * Units per hour that could go through a buy-then-sell cycle.
 * Limited by whichever side trades slower, since you need both orders to fill.
 */
export function hourlyThroughput(instaBuysWeek: number, instaSellsWeek: number): number {
  return Math.min(instaBuysWeek, instaSellsWeek) / HOURS_PER_WEEK
}

export interface FlipPlan {
  buyAt: number
  sellAt: number
  units: number
  cost: number
  profit: number
  /** Rough hours until both sides fill, assuming you get `share` of the flow. */
  fillHours: number
}

/**
 * Sizes a single flip. Quantity is capped by budget, the per-order limit, and
 * how much you could realistically fill in `targetHours` given your share
 * of the volume.
 */
export function planFlip(opts: {
  bid: number
  ask: number
  budget: number
  throughput: number
  share: number
  targetHours?: number
  tax?: number
}): FlipPlan {
  const { bid, ask, budget, throughput, share, targetHours = 1, tax = DEFAULT_TAX } = opts
  const { buyAt, sellAt } = orderPrices(bid, ask)
  const perHour = throughput * share
  const byBudget = buyAt > 0 ? Math.floor(budget / buyAt) : 0
  const byVolume = Math.floor(perHour * targetHours)
  const units = Math.max(0, Math.min(byBudget, byVolume, MAX_ORDER_UNITS))
  return {
    buyAt,
    sellAt,
    units,
    cost: units * buyAt,
    profit: units * profitPerItem(bid, ask, tax),
    fillHours: perHour > 0 ? units / perHour : Infinity,
  }
}
