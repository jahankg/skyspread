import { TICK, roundTick } from './flip'
import type { OrderLevel } from './types'

/**
 * Buying out the cheap end of the sell side and relisting higher. You
 * insta-buy every offer up to some price level, which leaves the next
 * offer up as the new lowest price, then list what you bought just under it.
 *
 * It works when demand keeps coming at the higher price and nobody lists
 * new supply under you before you've sold. It fails when holders see the
 * price jump and dump their stock below you, and then the exit is selling
 * into the buy orders at a loss. Everything here is computed from the
 * visible book; Hypixel only shows the top 30 price levels of each side.
 */
export interface BuyoutPlan {
  /** price levels bought through */
  levels: number
  units: number
  cost: number
  avgCost: number
  /** highest price paid */
  topPrice: number
  /** lowest visible offer left after the buyout, null if you bought every visible level */
  nextAsk: number | null
  /** relist price that just breaks even after tax */
  breakeven: number
}

/** Insta-buying the cheapest `levels` sell-offer levels. */
export function buyThrough(asks: OrderLevel[], levels: number, tax: number): BuyoutPlan {
  const n = Math.max(0, Math.min(levels, asks.length))
  let units = 0
  let cost = 0
  for (const l of asks.slice(0, n)) {
    units += l.amount
    cost += l.amount * l.pricePerUnit
  }
  const avgCost = units ? cost / units : 0
  return {
    levels: n,
    units,
    cost,
    avgCost,
    topPrice: n ? asks[n - 1].pricePerUnit : 0,
    nextAsk: n < asks.length ? asks[n].pricePerUnit : null,
    breakeven: avgCost / (1 - tax),
  }
}

/** How many of the cheapest levels you can buy outright with `budget`. */
export function levelsWithin(asks: OrderLevel[], budget: number): number {
  let spent = 0
  let n = 0
  for (const l of asks) {
    spent += l.amount * l.pricePerUnit
    if (spent > budget) break
    n++
  }
  return n
}

/**
 * Where to relist: one tick under the next offer still on the book, so
 * you're first in line without leaving coins on the table. With every
 * visible level bought there's no ceiling to read, so it falls back to the
 * highest price paid plus the same gap the book had between its first two
 * levels.
 */
export function suggestedRelist(asks: OrderLevel[], plan: BuyoutPlan): number {
  if (plan.nextAsk !== null) return roundTick(plan.nextAsk - TICK)
  const gap = asks.length > 1 ? asks[1].pricePerUnit - asks[0].pricePerUnit : TICK
  return roundTick(plan.topPrice + Math.max(gap, TICK))
}

/** Profit if every unit sells at `relistAt` after tax. */
export function relistProfit(plan: BuyoutPlan, relistAt: number, tax: number) {
  const proceeds = plan.units * relistAt * (1 - tax)
  const profit = proceeds - plan.cost
  return { proceeds, profit, margin: plan.cost ? profit / plan.cost : 0 }
}

/**
 * The bailout: insta-selling `units` into the buy orders, best first, after
 * tax. Units beyond what the visible bids can absorb aren't counted, so
 * `unsold` says how many you'd still be stuck with.
 */
export function dumpValue(bids: OrderLevel[], units: number, tax: number) {
  let left = units
  let value = 0
  for (const l of bids) {
    if (left <= 0) break
    const n = Math.min(left, l.amount)
    value += n * l.pricePerUnit * (1 - tax)
    left -= n
  }
  return { value, unsold: left }
}

/**
 * Hours to sell `units` when insta-buyers take `demandPerHour` and other
 * sellers list `competitorsPerHour` units under you. Null when competitors
 * out-list the demand, i.e. you'd never sell without cutting your price.
 * Demand is measured at today's price; at a higher price it's usually lower.
 */
export function hoursToSell(units: number, demandPerHour: number, competitorsPerHour = 0): number | null {
  const net = demandPerHour - competitorsPerHour
  return net > 0 ? units / net : null
}
