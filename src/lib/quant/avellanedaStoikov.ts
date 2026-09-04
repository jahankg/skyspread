/**
 * Avellaneda & Stoikov (2008), "High-frequency trading in a limit order book".
 *
 * A market maker who holds inventory q is exposed to price moves, so they
 * should centre their quotes on a reservation price below the mid when long
 * and above it when short:
 *
 *   r = s - q * gamma * sigma^2 * tau
 *
 * and quote a total spread of
 *
 *   delta = gamma * sigma^2 * tau + (2 / gamma) * ln(1 + gamma / k)
 *
 * gamma is risk aversion, sigma volatility, tau the time left, and k how fast
 * fill intensity decays as you quote further from the mid.
 *
 * Everything here is in log-price space (sigma is a log-return vol per
 * sqrt(hour), spreads are fractions of the mid) so the same gamma means the
 * same thing for a 10-coin item and a 10M-coin item. Inventory is in lots,
 * i.e. multiples of your usual order size.
 */

export interface ASParams {
  mid: number
  /** log-return volatility per sqrt(hour) */
  sigma: number
  /** risk aversion, dimensionless */
  gamma: number
  /** hours left in the trading horizon */
  tau: number
  /** inventory in lots, positive = long */
  q: number
  /** order-arrival decay */
  k: number
}

export interface ASQuotes {
  reservation: number
  bid: number
  ask: number
  /** total spread as a fraction of the mid */
  spread: number
}

/** The inventory-risk part of the spread, gamma * sigma^2 * tau. */
export function inventoryRisk(gamma: number, sigma: number, tau: number): number {
  return gamma * sigma * sigma * tau
}

export function optimalSpread(p: Pick<ASParams, 'gamma' | 'sigma' | 'tau' | 'k'>): number {
  return inventoryRisk(p.gamma, p.sigma, p.tau) + (2 / p.gamma) * Math.log(1 + p.gamma / p.k)
}

export function asQuotes(p: ASParams): ASQuotes {
  const reservation = p.mid * Math.exp(-p.q * inventoryRisk(p.gamma, p.sigma, p.tau))
  const spread = optimalSpread(p)
  return {
    reservation,
    bid: reservation * Math.exp(-spread / 2),
    ask: reservation * Math.exp(spread / 2),
    spread,
  }
}

/**
 * We can't observe k on the bazaar, so back it out from the spread the market
 * is actually quoting: solve optimalSpread(q = 0) = marketSpread for k.
 *
 * Returns null when the market spread doesn't even cover the inventory-risk
 * term. In model terms nobody should be making this market at these settings.
 */
export function calibrateK(marketSpread: number, gamma: number, sigma: number, tau: number): number | null {
  const rest = marketSpread - inventoryRisk(gamma, sigma, tau)
  if (rest <= 0) return null
  return gamma / (Math.exp((gamma * rest) / 2) - 1)
}

/**
 * The part of the spread that's actually yours after paying tax and getting
 * paid for inventory risk. Positive means the market spread more than
 * compensates you, negative means you're underpaid for the risk.
 */
export function riskAdjustedEdge(marketSpread: number, tax: number, gamma: number, sigma: number, tau: number): number {
  return marketSpread - tax - inventoryRisk(gamma, sigma, tau)
}

/** Quotes across a range of inventory levels, for the skew chart. */
export function inventoryLadder(p: Omit<ASParams, 'q'>, qs: number[]) {
  return qs.map((q) => ({ q, ...asQuotes({ ...p, q }) }))
}
