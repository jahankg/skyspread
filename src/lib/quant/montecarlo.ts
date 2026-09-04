import { TICK } from '../flip'
import { mean, mulberry32, normal, poisson, quantile, std } from './stats'

/**
 * Monte Carlo for one flip. Each path:
 *
 *  - the mid follows geometric Brownian motion with vol `sigma`, and the
 *    market spread stays at today's width around it
 *  - your buy order fills from a Poisson stream of insta-sells at `buyRate`
 *    units/hour, but only while you're still the top bid
 *  - bought units are offered at your sell price and fill from insta-buys at
 *    `sellRate`, again only while you're the lowest offer
 *  - with `relist` on, you move your order back to the top whenever the
 *    market moves past you (that's what most flippers do)
 *  - at the horizon, unfilled buy orders are cancelled and anything you're
 *    still holding gets dumped into the best bid
 *
 * It's a simple model. Real flow comes in lumps and other flippers react to
 * you, but it shows how uncertain a flip really is, which the
 * single-number calculator can't.
 */
export interface SimParams {
  qty: number
  bid: number
  ask: number
  tax: number
  /** log-return vol per sqrt(hour) */
  sigma: number
  /** units/hour that would hit your buy order */
  buyRate: number
  /** units/hour that would hit your sell offer */
  sellRate: number
  horizonHours: number
  relist: boolean
  paths: number
  seed?: number
  stepMinutes?: number
}

export interface SimResult {
  /** sorted ascending */
  pnl: number[]
  mean: number
  median: number
  std: number
  p05: number
  p95: number
  pLoss: number
  /** 95% value at risk: the loss you exceed 5% of the time (0 if that tail is still profitable) */
  var95: number
  /** average loss in the worst 5% of paths */
  cvar95: number
  /** share of paths that bought and sold everything before the horizon */
  pComplete: number
  avgBoughtFrac: number
  avgSoldFrac: number
}

const round = (x: number) => Math.round(x * 10) / 10

function runPath(p: SimParams, rng: () => number, steps: number, dt: number) {
  const spread = (p.ask - p.bid) / ((p.ask + p.bid) / 2)
  let logMid = Math.log((p.ask + p.bid) / 2)
  let buyPx = round(p.bid + TICK)
  let sellPx = round(p.ask - TICK)
  let toBuy = p.qty
  let held = 0
  let sold = 0
  let cost = 0
  let proceeds = 0
  let mktBid = p.bid

  for (let i = 0; i < steps && (toBuy > 0 || held > 0); i++) {
    logMid += -0.5 * p.sigma * p.sigma * dt + p.sigma * Math.sqrt(dt) * normal(rng)
    const mid = Math.exp(logMid)
    mktBid = mid * (1 - spread / 2)
    const mktAsk = mid * (1 + spread / 2)

    if (toBuy > 0) {
      if (mktBid > buyPx && p.relist) buyPx = round(mktBid + TICK)
      if (mktBid <= buyPx) {
        const n = Math.min(toBuy, poisson(rng, p.buyRate * dt))
        toBuy -= n
        held += n
        cost += n * buyPx
      }
    }

    if (held > 0) {
      if (mktAsk < sellPx && p.relist) sellPx = round(mktAsk - TICK)
      if (mktAsk >= sellPx) {
        const n = Math.min(held, poisson(rng, p.sellRate * dt))
        held -= n
        sold += n
        proceeds += n * sellPx * (1 - p.tax)
      }
    }
  }

  const bought = p.qty - toBuy
  const liquidation = held * mktBid * (1 - p.tax)
  return { pnl: proceeds + liquidation - cost, bought, sold, complete: toBuy === 0 && held === 0 }
}

export function simulateFlip(p: SimParams): SimResult {
  const rng = mulberry32(p.seed ?? 1)
  const stepMinutes = p.stepMinutes ?? (p.horizonHours > 12 ? 5 : 1)
  const dt = stepMinutes / 60
  const steps = Math.ceil(p.horizonHours / dt)

  const pnl: number[] = []
  let complete = 0
  let bought = 0
  let sold = 0
  for (let i = 0; i < p.paths; i++) {
    const r = runPath(p, rng, steps, dt)
    pnl.push(r.pnl)
    if (r.complete) complete++
    bought += r.bought
    sold += r.sold
  }
  pnl.sort((a, b) => a - b)

  const tail = pnl.slice(0, Math.max(1, Math.floor(pnl.length * 0.05)))
  const p05 = quantile(pnl, 0.05)
  return {
    pnl,
    mean: mean(pnl),
    median: quantile(pnl, 0.5),
    std: pnl.length > 1 ? std(pnl) : 0,
    p05,
    p95: quantile(pnl, 0.95),
    pLoss: pnl.filter((x) => x < 0).length / pnl.length,
    var95: Math.max(0, -p05),
    cvar95: Math.max(0, -mean(tail)),
    pComplete: complete / p.paths,
    avgBoughtFrac: p.qty ? bought / p.paths / p.qty : 0,
    avgSoldFrac: p.qty ? sold / p.paths / p.qty : 0,
  }
}

export interface Bin {
  x0: number
  x1: number
  count: number
}

/** Equal-width histogram over [min, max]. */
export function histogram(values: number[], bins = 30): Bin[] {
  if (!values.length) return []
  const lo = Math.min(...values)
  const hi = Math.max(...values)
  if (lo === hi) return [{ x0: lo, x1: hi, count: values.length }]
  const w = (hi - lo) / bins
  const out: Bin[] = Array.from({ length: bins }, (_, i) => ({ x0: lo + i * w, x1: lo + (i + 1) * w, count: 0 }))
  for (const v of values) out[Math.min(bins - 1, Math.floor((v - lo) / w))].count++
  return out
}
