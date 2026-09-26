import { DEFAULT_TAX, hourlyThroughput, marginPct, orderPrices, profitPerItem } from './flip'
import type { OrderLevel, Product } from './types'
import { beatsPerHour, type BeatLog } from './undercuts'

export type Flag = 'no-book' | 'negative' | 'thin' | 'wide' | 'lopsided' | 'thin-top' | 'pumped' | 'dumped' | 'buried'

export const FLAG_LABELS: Record<Flag, string> = {
  'no-book': 'One side of the book is empty',
  negative: "Spread doesn't cover tax",
  thin: 'Under 20 units/hr trade',
  wide: 'Margin over 50%, likely manipulated or dead',
  lopsided: 'Volume is very one-sided, risk of getting stuck with inventory',
  'thin-top': 'Best price is a tiny order far from the rest of the book, often a fake to make the spread look juicy',
  pumped: "Price is well above its 24h median (or you'd be buying above it), likely a pump that will come back down",
  dumped: 'Mid price is far below its 24h median, could rebound or keep falling',
  buried:
    "Competitors keep putting more units ahead of the best price than actually trade, so an order you don't relist would sit behind them and never fill",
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
  /**
   * How often you check your orders and relist when beaten, in minutes.
   * The longer you leave them, the more being beaten costs you. 0 means you
   * never relist: place the order once and wait (see netFillRate).
   */
  relistMinutes: number
}

export const DEFAULT_SETTINGS: ScoreSettings = {
  tax: DEFAULT_TAX,
  budget: 10_000_000,
  share: 0.1,
  liquidity: 300,
  relistMinutes: 0,
}

/** Presets for the "check orders every" setting. */
export const RELIST_OPTIONS = [
  { value: 0, label: 'Never' },
  { value: 1, label: '1 min' },
  { value: 5, label: '5 min' },
  { value: 15, label: '15 min' },
]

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

/**
 * Beats per hour on each side, and units per hour that competitors put ahead
 * of the best price. `measured` is false when estimated from the order book.
 */
export interface BeatRates {
  bid: number
  ask: number
  bidJump: number
  askJump: number
  measured: boolean
}

// beats/h ≈ e^A · (crowd + 1)^B - 1, fitted with scripts/beatStudy.ts on 25
// minutes of live snapshots (2,070 item sides). It's a weak fit (R² 0.12 on
// log scale): the order book only hints at how contested an item is, which
// is why a rate measured live replaces it as soon as there is one.
const BEAT_FIT_A = 0.422
const BEAT_FIT_B = 0.547

/**
 * Best guess at how often one side gets beaten when we haven't watched the
 * item yet, from how many orders are packed near the best price.
 */
export function estimateBeats(crowd: number): number {
  return Math.max(0, Math.exp(BEAT_FIT_A) * (crowd + 1) ** BEAT_FIT_B - 1)
}

/** Typical size of the orders near the top, used as the guess for how much each beat jumps ahead. */
function typicalOrder(levels: OrderLevel[]): number {
  const sizes = levels
    .slice(0, 3)
    .map((l) => l.amount / Math.max(1, l.orders))
    .sort((a, b) => a - b)
  return sizes.length ? sizes[Math.floor(sizes.length / 2)] : 0
}

/**
 * Units per hour that reach an order you place once and never touch again.
 * Trades fill the best price first, so every order that beats you has to
 * fill before you do. Trades eat through the queue in front of you at
 * `flow`; competitors add to it at `jumpAhead`. What's left over reaches
 * you. If they add faster than it trades, you're buried and never fill.
 */
export function netFillRate(flow: number, jumpAhead: number): number {
  return Math.max(0, flow - (Number.isFinite(jumpAhead) ? jumpAhead : 0))
}

/**
 * Share of the time your order is the best price. Beats arrive at
 * `beatsPerHour`; after one you wait on average half a relist interval
 * before you notice and fix it. So you're on top for 1/u of every
 * 1/u + R/2 hours.
 */
export function timeOnTop(beatsPerHour: number, relistMinutes = 5): number {
  return 1 / (1 + (beatsPerHour * relistMinutes) / 60 / 2)
}

/**
 * How much of the expected flow you actually get, given both sides get
 * beaten. A flip is a buy phase then a sell phase, each slowed down by
 * 1 / timeOnTop, so the cycle as a whole runs at the harmonic mean of the two.
 */
export function competitionFactor(r: Pick<BeatRates, 'bid' | 'ask'>, relistMinutes = 5): number {
  return 2 / (1 / timeOnTop(r.bid, relistMinutes) + 1 / timeOnTop(r.ask, relistMinutes))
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
  beats: BeatRates
  /** share of the flow you keep after being beaten, see competitionFactor and netFillRate */
  onTop: number
  /** units/hour reaching an order you never relist, each side; null when you do relist */
  netFill: { bid: number; ask: number } | null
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
 * you can move per hour, or what your budget covers, whichever is smaller.
 * If you relist, units/hour is your share of the flow while your orders
 * aren't beaten (competitionFactor). If you never relist, it's the flow that
 * gets past everyone who jumps ahead of you (netFillRate). `beats` is the
 * measured rate from watching live snapshots; without it the rate is
 * estimated from how crowded the top of the book is. That gets
 * discounted for thin volume (see liquidityFactor) and one-sided volume, and
 * heavily cut if the margin looks too good to be true.
 *
 * `fair` is the item's recent median mid price, when we have history. It's
 * flagged as pumped when the mid is more than 20% above it, or when your buy
 * order would sit more than 8% above it (you'd be buying the pump), and that
 * all but zeroes the score. This is the check that would have caught a pumped item sitting at
 * the top of the list.
 */
export function scoreProduct(
  p: Product,
  s: ScoreSettings = DEFAULT_SETTINGS,
  fair?: number,
  beats?: { bid: number; ask: number; bidJump?: number; askJump?: number } | null,
): Scored {
  const { buyAt, sellAt } = orderPrices(p.bid, p.ask)
  const profit = profitPerItem(p.bid, p.ask, s.tax)
  const margin = marginPct(p.bid, p.ask, s.tax)
  const throughput = hourlyThroughput(p.instaBuysWeek, p.instaSellsWeek)
  const bal = balance(p.instaBuysWeek, p.instaSellsWeek)
  const crowd = crowding(p.bids) + crowding(p.asks)
  const est = { bid: estimateBeats(crowding(p.bids)), ask: estimateBeats(crowding(p.asks)) }
  const rates: BeatRates = beats
    ? {
        bid: beats.bid,
        ask: beats.ask,
        bidJump: beats.bidJump ?? beats.bid * typicalOrder(p.bids),
        askJump: beats.askJump ?? beats.ask * typicalOrder(p.asks),
        measured: true,
      }
    : { ...est, bidJump: est.bid * typicalOrder(p.bids), askJump: est.ask * typicalOrder(p.asks), measured: false }

  // your buy orders fill from insta-sells, your sell offers from insta-buys
  const flowBid = p.instaSellsWeek / 168
  const flowAsk = p.instaBuysWeek / 168
  const relist = s.relistMinutes ?? DEFAULT_SETTINGS.relistMinutes
  let onTop: number
  let netFill: { bid: number; ask: number } | null = null
  let flowUnits: number
  if (relist > 0) {
    onTop = competitionFactor(rates, relist)
    flowUnits = throughput * s.share * onTop
  } else {
    // never relisting: a buy phase then a sell phase, each at the rate that
    // gets past the competitors in front of you
    netFill = { bid: netFillRate(flowBid, rates.bidJump), ask: netFillRate(flowAsk, rates.askJump) }
    const cycle = (a: number, b: number) => (a > 0 && b > 0 ? 1 / (1 / a + 1 / b) : 0)
    flowUnits = cycle(netFill.bid, netFill.ask)
    const uncontested = cycle(flowBid, flowAsk)
    onTop = uncontested > 0 ? flowUnits / uncontested : 0
  }
  // getting beaten only costs you when the flow is what limits your fills; on
  // a huge-volume item your budget runs out first and you fill anyway
  const unitsPerHour = buyAt > 0 ? Math.min(flowUnits, s.budget / buyAt) : 0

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
  if (netFill && flowBid > 0 && flowAsk > 0 && (netFill.bid === 0 || netFill.ask === 0)) flags.push('buried')

  const coinsPerHour = profit > 0 ? profit * unitsPerHour : 0
  const liquidity = liquidityFactor(throughput, s.liquidity ?? DEFAULT_SETTINGS.liquidity)
  let score = coinsPerHour * liquidity * (0.5 + 0.5 * bal)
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
    beats: rates,
    onTop,
    netFill,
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

export type SortKey = 'score' | 'coinsPerHour' | 'margin' | 'throughput' | 'name' | 'bid' | 'beaten'

export const SERIOUS: Flag[] = ['no-book', 'negative', 'wide', 'pumped']

/** Both sides' beats per hour added up, what the screener shows. */
export const totalBeats = (r: Scored) => r.beats.bid + r.beats.ask

/**
 * Scores everything, applies filters, and sorts high to low (A-Z for name,
 * least beaten first for beaten). `fair` maps id -> recent median mid,
 * `beats` is the live log from useBeatLog.
 */
export function screen(
  products: Product[],
  settings: ScoreSettings,
  filters: ScreenFilters,
  sortBy: SortKey = 'score',
  fair: ReadonlyMap<string, number> = new Map(),
  beats: BeatLog = {},
): Scored[] {
  const q = filters.query.trim().toLowerCase()
  const rows = products
    .filter((p) => !q || p.name.toLowerCase().includes(q) || p.id.toLowerCase().includes(q))
    .map((p) => scoreProduct(p, settings, fair.get(p.id), beatsPerHour(beats[p.id])))
    .filter(
      (r) =>
        r.throughput >= filters.minThroughput &&
        r.buyAt <= filters.maxPrice &&
        !(filters.hideFlagged && r.flags.some((f) => SERIOUS.includes(f))),
    )

  if (sortBy === 'name') return rows.sort((a, b) => a.product.name.localeCompare(b.product.name))
  if (sortBy === 'bid') return rows.sort((a, b) => b.product.bid - a.product.bid)
  if (sortBy === 'beaten') return rows.sort((a, b) => totalBeats(a) - totalBeats(b))
  return rows.sort((a, b) => b[sortBy] - a[sortBy])
}
