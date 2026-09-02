import { price, pct } from './format'
import type { Flip } from './journal'
import type { Scored } from './score'
import type { Product } from './types'

export type AlertKind = 'outbid' | 'undercut' | 'margin'

export interface Alert {
  /** Stable for the same situation, changes when it gets worse, so we only notify once per change. */
  key: string
  kind: AlertKind
  itemId: string
  itemName: string
  message: string
  flipId?: string
}

/** Half a tick, to stay clear of float noise when comparing prices. */
const EPS = 0.05

/**
 * Checks open journal flips against the live book.
 *
 * buying:  someone has a buy order above yours, so yours won't fill until they're done
 * selling: someone listed below you, so buyers hit them first
 *
 * Equal prices don't count. You'd still be ahead of them in the queue.
 */
export function positionAlerts(flips: Flip[], byId: Map<string, Product>): Alert[] {
  const out: Alert[] = []
  for (const f of flips) {
    const p = byId.get(f.itemId)
    if (!p) continue
    if (f.phase === 'buying' && p.bid > f.buyPrice + EPS) {
      out.push({
        key: `${f.id}:outbid:${p.bid}`,
        kind: 'outbid',
        itemId: f.itemId,
        itemName: f.itemName,
        flipId: f.id,
        message: `Outbid on ${f.itemName}: top buy order is ${price(p.bid)}, yours is ${price(f.buyPrice)}`,
      })
    }
    if (f.phase === 'selling' && f.sellPrice !== null && p.ask > 0 && p.ask < f.sellPrice - EPS) {
      out.push({
        key: `${f.id}:undercut:${p.ask}`,
        kind: 'undercut',
        itemId: f.itemId,
        itemName: f.itemName,
        flipId: f.id,
        message: `Undercut on ${f.itemName}: lowest offer is ${price(p.ask)}, yours is ${price(f.sellPrice)}`,
      })
    }
  }
  return out
}

/** Watchlist items whose margin is at or above `minMargin`. Skips the obviously broken ones. */
export function marginAlerts(watchlist: string[], scored: Map<string, Scored>, minMargin: number): Alert[] {
  if (minMargin <= 0) return []
  const out: Alert[] = []
  for (const id of watchlist) {
    const r = scored.get(id)
    if (!r || r.margin < minMargin || r.flags.some((f) => f === 'wide' || f === 'no-book' || f === 'negative')) continue
    out.push({
      key: `${id}:margin`,
      kind: 'margin',
      itemId: id,
      itemName: r.product.name,
      message: `${r.product.name} margin is ${pct(r.margin, 1)}`,
    })
  }
  return out
}

/** Alerts that weren't active last time we checked. */
export function freshAlerts(seen: Set<string>, current: Alert[]): Alert[] {
  return current.filter((a) => !seen.has(a.key))
}

/** flip id -> "outbid" / "undercut", for the journal table. */
export function statusByFlip(alerts: Alert[]): Record<string, string> {
  const out: Record<string, string> = {}
  for (const a of alerts) if (a.flipId) out[a.flipId] = a.kind
  return out
}
