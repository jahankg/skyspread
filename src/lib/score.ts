import { DEFAULT_TAX, hourlyThroughput, marginPct, orderPrices, profitPerItem } from './flip'
import type { OrderLevel, Product } from './types'

export type Flag = 'no-book' | 'negative' | 'thin' | 'wide' | 'lopsided' | 'thin-top' | 'pumped' | 'dumped'

export const FLAG_LABELS: Record<Flag, string> = {
  'no-book': 'One side of the book is empty',
  negative: "Spread doesn't cover tax",
  thin: 'Under 20 units/hr trade',
  wide: 'Margin over 50%, likely manipulated or dead',
  lopsided: 'Volume is very one-sided, risk of getting stuck with inventory',
  'thin-top': 'Best price is a tiny order far from the rest of the book, often a fake to make the spread look juicy',
  pumped: "Price is well above its 24h median (or you'd be buying above it), likely a pump that will come back down",
  dumped: 'Mid price is far below its 24h median, could rebound or keep falling',
}

export interface ScoreSettings {
  tax: number
  /** Coins you're willing to tie up in one item. */
  budget: number
  /** Fraction of the hourly flow you expect to capture (0-1). */
  share: number
  /**
   * Units/hour at which an item gets half credit in the score, see
   * liquidityFactor. Higher favours liquid items more strongly, 0 turns it off.
   */
  liquidity: number
}

export const DEFAULT_SETTINGS: ScoreSettings = {
  tax: DEFAULT_TAX,
  budget: 10_000_000,
  share: 0.1,
  liquidity: 300,
}

/** Presets for the "favor volume" setting. */
export const LIQUIDITY_OPTIONS = [
  { value: 0, label: 'Off' },
  { value: 100, label: 'Low' },
  { value: 300, label: 'Medium' },
  { value: 1500, label: 'High' },
]

/**
 * How much of its coins/hour an item gets to keep in the score, from 0 to 1:
 * throughput / (throughput + half). With half = 300 an item trading 80/h
 * keeps ~21%, 800/h keeps ~73%, 5,000/h keeps ~94%.
 *
 * Why: coins/hour assumes you get your share of the flow, but in a thin
 * market that's far from guaranteed. A handful of trades an hour means
 * long, uncertain fills and an easy target for pumps, so a big expensive
 * item with 80 trades/h shouldn't outrank one doing thousands.
 */
export function liquidityFactor(throughput: number, half: number): number {
  if (half <= 0) return 1
  return throughput > 0 ? throughput / (throughput + half) : 0
}

export interface Scored {
  product: Product
  buyAt: number
  sellAt: number
  spread: number
  profit: number
  margin: number
  throughput: number
  unitsPerHour: number
  coinsPerHour: number
  balance: number
  crowding: number
  flags: Flag[]
  score: number
  /** mid vs its recent median (0.5 = 50% above), when we have history for it */
  deviation: number | null
}

const THIN_PER_HOUR = 20
const WIDE_MARGIN = 0.5
const LOPSIDED = 0.25
const CROWD_BAND = 0.005
const TOP_GAP = 0.03
const TOP_SHARE = 0.25
const PUMP = 0.2
const BUY_PREMIUM = 0.08

/**
 * Number of orders sitting within 0.5% of the best price on one side.
 * Lots of orders packed at the top means you'll get undercut constantly.
 */
export function crowding(levels: OrderLevel[]): number {
  if (!levels.length) return 0
  const best = levels[0].pricePerUnit
  let n = 0
  for (const l of levels) {
    if (Math.abs(l.pricePerUnit - best) / best > CROWD_BAND) break
    n += l.orders
  }
  return n
}

/**
 * True when the best price is a token amount sitting well away from the rest
 * of the book. Orders within 0.5% of the best price count as one cluster
 * (two people at 3.5M is still the same island). It's thin when the next
 * level is more than 3% away and the cluster holds under a quarter of what
 * the next three levels hold. That's how a spread gets faked, e.g. a few
 * units bid at 3.5M when real buyers are at 3.01M.
 */
export function thinTop(levels: OrderLevel[]): boolean {
  if (levels.length < 2) return false
  const best = levels[0].pricePerUnit
  let i = 0
  let cluster = 0
  while (i < levels.length && Math.abs(levels[i].pricePerUnit - best) / best <= CROWD_BAND)
    cluster += levels[i++].amount
  if (i >= levels.length) return false
  const gap = Math.abs(levels[i - 1].pricePerUnit - levels[i].pricePerUnit) / levels[i].pricePerUnit
  const behind = levels.slice(i, i + 3).reduce((s, l) => s + l.amount, 0)
  return gap > TOP_GAP && cluster < TOP_SHARE * behind
}

/** 1 when both sides trade the same amount, approaching 0 as it gets one-sided. */
export function balance(instaBuysWeek: number, instaSellsWeek: number): number {
  const hi = Math.max(instaBuysWeek, instaSellsWeek)
  return hi > 0 ? Math.min(instaBuysWeek, instaSellsWeek) / hi : 0
}

/**
 * Rates how good an item is to market make right now.
 *
 * The base number is expected coins/hr: profit per item times how many units
 * you can move per hour (your share of the flow, or what your budget covers,
 * whichever is smaller). That gets discounted for thin volume (see
 * liquidityFactor), one-sided volume and crowded tops of book, and heavily
 * cut if the margin looks too good to be true.
 *
 * `fair` is the item's recent median mid price, when we have history. It's
 * flagged as pumped when the mid is more than 20% above it, or when your buy
 * order would sit more than 8% above it (you'd be buying the pump), and that
 * all but zeroes the score. This is the check that would have caught a pumped item sitting at
 * the top of the list.
 */
export function scoreProduct(p: Product, s: ScoreSettings = DEFAULT_SETTINGS, fair?: number): Scored {
  const { buyAt, sellAt } = orderPrices(p.bid, p.ask)
  const profit = profitPerItem(p.bid, p.ask, s.tax)
  const margin = marginPct(p.bid, p.ask, s.tax)
  const throughput = hourlyThroughput(p.instaBuysWeek, p.instaSellsWeek)
  const unitsPerHour = buyAt > 0 ? Math.min(throughput * s.share, s.budget / buyAt) : 0
  const bal = balance(p.instaBuysWeek, p.instaSellsWeek)
  const crowd = crowding(p.bids) + crowding(p.asks)

  const flags: Flag[] = []
  if (p.bid <= 0 || p.ask <= 0) flags.push('no-book')
  else if (profit <= 0) flags.push('negative')
  if (throughput < THIN_PER_HOUR) flags.push('thin')
  if (margin > WIDE_MARGIN) flags.push('wide')
  if (bal < LOPSIDED) flags.push('lopsided')
  if (thinTop(p.bids) || thinTop(p.asks)) flags.push('thin-top')
  const deviation = fair && fair > 0 && p.bid > 0 && p.ask > 0 ? (p.bid + p.ask) / 2 / fair - 1 : null
  // a market maker should be buying below the item's normal price, not above it
  const buyPremium = fair && fair > 0 && buyAt > 0 ? buyAt / fair - 1 : null
  if ((deviation !== null && deviation > PUMP) || (buyPremium !== null && buyPremium > BUY_PREMIUM))
    flags.push('pumped')
  if (deviation !== null && deviation < -PUMP) flags.push('dumped')

  const coinsPerHour = profit > 0 ? profit * unitsPerHour : 0
  const liquidity = liquidityFactor(throughput, s.liquidity ?? DEFAULT_SETTINGS.liquidity)
  let score = (coinsPerHour * liquidity * (0.5 + 0.5 * bal)) / (1 + 0.05 * crowd)
  if (flags.includes('wide')) score *= 0.3
  if (flags.includes('thin-top')) score *= 0.4
  if (flags.includes('pumped')) score *= 0.05
  if (flags.includes('dumped')) score *= 0.5

  return {
    product: p,
    buyAt,
    sellAt,
    spread: p.ask - p.bid,
    profit,
    margin,
    throughput,
    unitsPerHour,
    coinsPerHour,
    balance: bal,
    crowding: crowd,
    flags,
    score,
    deviation,
  }
}

export interface ScreenFilters {
  query: string
  minThroughput: number
  maxPrice: number
  hideFlagged: boolean
}

export const DEFAULT_FILTERS: ScreenFilters = {
  query: '',
  minThroughput: 0,
  maxPrice: Infinity,
  hideFlagged: true,
}

export type SortKey = 'score' | 'coinsPerHour' | 'margin' | 'throughput' | 'name' | 'bid'

export const SERIOUS: Flag[] = ['no-book', 'negative', 'wide', 'pumped']

/** Scores everything, applies filters, and sorts high to low (A-Z for name). `fair` maps id -> recent median mid. */
export function screen(
  products: Product[],
  settings: ScoreSettings,
  filters: ScreenFilters,
  sortBy: SortKey = 'score',
  fair: ReadonlyMap<string, number> = new Map(),
): Scored[] {
  const q = filters.query.trim().toLowerCase()
  const rows = products
    .filter((p) => !q || p.name.toLowerCase().includes(q) || p.id.toLowerCase().includes(q))
    .map((p) => scoreProduct(p, settings, fair.get(p.id)))
    .filter(
      (r) =>
        r.throughput >= filters.minThroughput &&
        r.buyAt <= filters.maxPrice &&
        !(filters.hideFlagged && r.flags.some((f) => SERIOUS.includes(f))),
    )

  if (sortBy === 'name') return rows.sort((a, b) => a.product.name.localeCompare(b.product.name))
  if (sortBy === 'bid') return rows.sort((a, b) => b.product.bid - a.product.bid)
  return rows.sort((a, b) => b[sortBy] - a[sortBy])
}
