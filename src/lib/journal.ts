import { DEFAULT_TAX } from './flip'
import type { Product } from './types'

/**
 * A flip goes buying -> selling -> closed:
 *  - buying:  buy order is up, nothing filled yet
 *  - selling: buy order filled, sell offer is up at `sellPrice`
 *  - closed:  sold, `sellPrice` is what it actually sold for
 */
export type Phase = 'buying' | 'selling' | 'closed'

export interface Flip {
  id: string
  itemId: string
  itemName: string
  qty: number
  /** per unit */
  buyPrice: number
  /** listing price while selling, fill price once closed */
  sellPrice: number | null
  tax: number
  phase: Phase
  openedAt: number
  boughtAt: number | null
  closedAt: number | null
  /** free text, e.g. which calendar event you're holding this for */
  note?: string
}

export function newId(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36)
}

export function openFlip(
  opts: { itemId: string; itemName: string; qty: number; buyPrice: number; tax?: number; note?: string },
  now = Date.now(),
  id = newId(),
): Flip {
  return {
    id,
    itemId: opts.itemId,
    itemName: opts.itemName,
    qty: opts.qty,
    buyPrice: opts.buyPrice,
    sellPrice: null,
    tax: opts.tax ?? DEFAULT_TAX,
    phase: 'buying',
    openedAt: now,
    boughtAt: null,
    closedAt: null,
    ...(opts.note ? { note: opts.note } : {}),
  }
}

/** Buy order filled, sell offer listed at `listAt` (null if it isn't listed yet). */
export function markBought(f: Flip, listAt: number | null, now = Date.now()): Flip {
  if (f.phase !== 'buying') return f
  return { ...f, phase: 'selling', sellPrice: listAt, boughtAt: now }
}

/** Moving your order after getting outbid/undercut. Changes whichever price is live. */
export function relist(f: Flip, price: number): Flip {
  if (f.phase === 'buying') return { ...f, buyPrice: price }
  if (f.phase === 'selling') return { ...f, sellPrice: price }
  return f
}

export function closeFlip(f: Flip, soldAt: number, now = Date.now()): Flip {
  if (f.phase === 'closed') return f
  return { ...f, phase: 'closed', sellPrice: soldAt, boughtAt: f.boughtAt ?? now, closedAt: now }
}

/** Net coins from a closed flip after tax. 0 for anything still open. */
export function realizedProfit(f: Flip): number {
  if (f.phase !== 'closed' || f.sellPrice === null) return 0
  return f.qty * (f.sellPrice * (1 - f.tax) - f.buyPrice)
}

/**
 * What a flip in the selling phase would make if you dumped it into the best
 * buy order right now. Deliberately pessimistic, it's the floor, not the
 * expected outcome. Buying-phase flips hold no items so they're 0.
 */
export function unrealizedProfit(f: Flip, p: Product | undefined): number {
  if (f.phase !== 'selling' || !p || p.bid <= 0) return 0
  return f.qty * (p.bid * (1 - f.tax) - f.buyPrice)
}

/** Coins tied up: buy orders waiting to fill plus items waiting to sell, at cost. */
export function capitalInUse(flips: Flip[]): number {
  return flips.filter((f) => f.phase !== 'closed').reduce((s, f) => s + f.qty * f.buyPrice, 0)
}

export interface JournalSummary {
  realized: number
  closed: number
  open: number
  wins: number
  winRate: number
  /** realized profit over total cost of closed flips */
  roi: number
  /** realized profit per hour between the first open and the last close */
  perHour: number
  /** hours between the first open and the last close */
  spanHours: number
  avgHoldHours: number
}

const HOUR = 3_600_000

export function summarize(flips: Flip[]): JournalSummary {
  const closed = flips.filter((f) => f.phase === 'closed')
  const realized = closed.reduce((s, f) => s + realizedProfit(f), 0)
  const cost = closed.reduce((s, f) => s + f.qty * f.buyPrice, 0)
  const wins = closed.filter((f) => realizedProfit(f) > 0).length
  const start = Math.min(...closed.map((f) => f.openedAt))
  const end = Math.max(...closed.map((f) => f.closedAt!))
  const span = closed.length ? (end - start) / HOUR : 0
  const hold = closed.reduce((s, f) => s + (f.closedAt! - f.openedAt), 0)

  return {
    realized,
    closed: closed.length,
    open: flips.length - closed.length,
    wins,
    winRate: closed.length ? wins / closed.length : 0,
    roi: cost > 0 ? realized / cost : 0,
    perHour: span > 0 ? realized / span : 0,
    spanHours: span,
    avgHoldHours: closed.length ? hold / closed.length / HOUR : 0,
  }
}

/**
 * Cumulative realized P&L after each close, oldest first. Times are unix
 * seconds for the chart. Starts with a 0 at the first flip's open time so a
 * single closed flip still draws a line instead of a lone dot.
 */
export function equityCurve(flips: Flip[]): { time: number; value: number }[] {
  let total = 0
  const closed = flips.filter((f) => f.phase === 'closed').sort((a, b) => a.closedAt! - b.closedAt!)
  if (!closed.length) return []
  const points: { time: number; value: number }[] = [
    { time: Math.floor(Math.min(...closed.map((f) => f.openedAt)) / 1000), value: 0 },
  ]
  for (const f of closed) {
    total += realizedProfit(f)
    const time = Math.floor(f.closedAt! / 1000)
    // chart needs strictly increasing times, so merge closes in the same second
    if (points.length && points[points.length - 1].time >= time) points[points.length - 1].value = total
    else points.push({ time, value: total })
  }
  return points
}

export interface ItemBreakdown {
  itemId: string
  itemName: string
  flips: number
  profit: number
  roi: number
}

export function byItem(flips: Flip[]): ItemBreakdown[] {
  const map = new Map<string, ItemBreakdown & { cost: number }>()
  for (const f of flips) {
    if (f.phase !== 'closed') continue
    const row = map.get(f.itemId) ?? { itemId: f.itemId, itemName: f.itemName, flips: 0, profit: 0, roi: 0, cost: 0 }
    row.flips += 1
    row.profit += realizedProfit(f)
    row.cost += f.qty * f.buyPrice
    map.set(f.itemId, row)
  }
  return [...map.values()]
    .map(({ cost, ...r }) => ({ ...r, roi: cost > 0 ? r.profit / cost : 0 }))
    .sort((a, b) => b.profit - a.profit)
}

const CSV_COLUMNS = [
  'id',
  'itemId',
  'itemName',
  'qty',
  'buyPrice',
  'sellPrice',
  'tax',
  'phase',
  'openedAt',
  'boughtAt',
  'closedAt',
] as const

function csvCell(v: unknown): string {
  const s = v === null || v === undefined ? '' : String(v)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** Spreadsheet-friendly export. Adds a profit column so you don't have to redo the tax math. */
export function toCSV(flips: Flip[]): string {
  const header = [...CSV_COLUMNS, 'profit'].join(',')
  const rows = flips.map((f) =>
    [...CSV_COLUMNS.map((c) => csvCell(f[c])), csvCell(realizedProfit(f).toFixed(1))].join(','),
  )
  return [header, ...rows].join('\n')
}

function isFlip(x: unknown): x is Flip {
  if (!x || typeof x !== 'object') return false
  const f = x as Record<string, unknown>
  return (
    typeof f.id === 'string' &&
    typeof f.itemId === 'string' &&
    typeof f.itemName === 'string' &&
    typeof f.qty === 'number' &&
    f.qty > 0 &&
    typeof f.buyPrice === 'number' &&
    (f.sellPrice === null || typeof f.sellPrice === 'number') &&
    typeof f.tax === 'number' &&
    (f.phase === 'buying' || f.phase === 'selling' || f.phase === 'closed') &&
    typeof f.openedAt === 'number' &&
    (f.boughtAt === null || typeof f.boughtAt === 'number') &&
    // the summary and equity curve read closedAt off every closed flip
    (f.phase === 'closed' ? typeof f.closedAt === 'number' : f.closedAt === null)
  )
}

/** Reads a JSON export back in. Throws with a useful message instead of importing junk. */
export function parseJournal(json: string): Flip[] {
  let data: unknown
  try {
    data = JSON.parse(json)
  } catch {
    throw new Error("That file isn't valid JSON")
  }
  if (!Array.isArray(data)) throw new Error('Expected a list of flips')
  const bad = data.findIndex((x) => !isFlip(x))
  if (bad !== -1) throw new Error(`Flip #${bad + 1} is missing fields or has the wrong types`)
  return data as Flip[]
}

/** Combines an import with what's already there. Imported flips win on id clashes. */
export function mergeJournals(current: Flip[], incoming: Flip[]): Flip[] {
  const ids = new Set(incoming.map((f) => f.id))
  return [...current.filter((f) => !ids.has(f.id)), ...incoming]
}
