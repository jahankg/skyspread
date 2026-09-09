import { markBought, closeFlip, openFlip, type Flip } from './journal'

/**
 * Reads Hypixel's [Bazaar] chat messages out of Minecraft's log
 * (.minecraft/logs/latest.log) so the journal fills itself in.
 *
 * Message formats come from SkyHanni's patterns (BazaarApi.kt,
 * BazaarOrderApi.kt), which are tested against real messages. The "was
 * filled" and "Claimed ... coins from selling" lines aren't in SkyHanni, so
 * those two are written from memory and marked UNVERIFIED below.
 */

export type BazaarEvent =
  | { kind: 'buy-setup'; qty: number; item: string; total: number }
  | { kind: 'sell-setup'; qty: number; item: string; total: number }
  | { kind: 'buy-filled'; qty: number; item: string }
  | { kind: 'sell-filled'; qty: number; item: string }
  | { kind: 'claimed-items'; qty: number; item: string }
  | { kind: 'claimed-coins'; qty: number; item: string; each: number }
  | { kind: 'cancelled-buy'; coins: number }
  | { kind: 'flipped'; qty: number; item: string; profit: number }
  | { kind: 'insta-buy'; qty: number; item: string; total: number }
  | { kind: 'insta-sell'; qty: number; item: string; total: number }

export interface LogEvent {
  /** stable across re-imports of the same log, used to skip lines we've already applied */
  key: string
  at: number
  event: BazaarEvent
}

/** "1,234.5" -> 1234.5 */
function num(s: string): number {
  return Number(s.replace(/,/g, ''))
}

const PATTERNS: [RegExp, (m: RegExpMatchArray) => BazaarEvent][] = [
  [
    /^\[Bazaar] (Bought|Buy Order Setup!|Sold|Sell Offer Setup!) ([\d,]+)x (.+) for ([\d,.]+) coins/,
    (m) => {
      const kind = {
        Bought: 'insta-buy',
        'Buy Order Setup!': 'buy-setup',
        Sold: 'insta-sell',
        'Sell Offer Setup!': 'sell-setup',
      }[m[1]] as 'insta-buy' | 'buy-setup' | 'insta-sell' | 'sell-setup'
      return { kind, qty: num(m[2]), item: m[3], total: num(m[4]) }
    },
  ],
  [
    /^\[Bazaar] Order Flipped! ([\d,]+)x (.+) for ([\d,.]+) coins of total expected profit/,
    (m) => ({ kind: 'flipped', qty: num(m[1]), item: m[2], profit: num(m[3]) }),
  ],
  [
    /^\[Bazaar] Claimed ([\d,]+)x (.+) worth .* coins bought for .* each!/,
    (m) => ({ kind: 'claimed-items', qty: num(m[1]), item: m[2] }),
  ],
  [
    /^\[Bazaar] Cancelled! Refunded ([\d,.]+) coins from cancelling Buy Order!/,
    (m) => ({ kind: 'cancelled-buy', coins: num(m[1]) }),
  ],
  // UNVERIFIED wording
  [
    /^\[Bazaar] Your Buy Order for ([\d,]+)x (.+) was filled!/,
    (m) => ({ kind: 'buy-filled', qty: num(m[1]), item: m[2] }),
  ],
  [
    /^\[Bazaar] Your Sell Offer for ([\d,]+)x (.+) was filled!/,
    (m) => ({ kind: 'sell-filled', qty: num(m[1]), item: m[2] }),
  ],
  [
    /^\[Bazaar] Claimed [\d,.]+ coins from selling ([\d,]+)x (.+) at ([\d,.]+) each!/,
    (m) => ({ kind: 'claimed-coins', qty: num(m[1]), item: m[2], each: num(m[3]) }),
  ],
]

/** One chat message (colour codes already stripped) to an event, or null if it isn't a bazaar line we track. */
export function parseMessage(text: string): BazaarEvent | null {
  for (const [re, build] of PATTERNS) {
    const m = text.match(re)
    if (m) return build(m)
  }
  return null
}

/**
 * Log lines look like
 *   [20:14:03] [Render thread/INFO]: [CHAT] §6[Bazaar] §r§7Buy Order Setup! ...
 * The thread name varies by version and launcher, so only the [CHAT] marker matters.
 */
export function parseLine(line: string): { time: string; text: string } | null {
  const m = line.match(/^\[(\d\d:\d\d:\d\d)].*?\[CHAT] (.*)$/)
  if (!m) return null
  return { time: m[1], text: m[2].replace(/§./g, '').trim() }
}

/**
 * Parses a whole log. Log lines only carry the time of day, so the date
 * comes from when the file was last written: lines later in the day than
 * that must be from the day before.
 */
export function parseLog(text: string, fileModified: number): LogEvent[] {
  const ref = new Date(fileModified)
  const out: LogEvent[] = []
  for (const line of text.split(/\r?\n/)) {
    const parsed = parseLine(line)
    if (!parsed || !parsed.text.startsWith('[Bazaar]')) continue
    const event = parseMessage(parsed.text)
    if (!event) continue
    const [h, m, s] = parsed.time.split(':').map(Number)
    const at = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate(), h, m, s).getTime()
    const when = at > fileModified + 60_000 ? at - 86_400_000 : at
    out.push({ key: `${when}|${parsed.text}`, at: when, event })
  }
  return out
}

export interface ApplyResult {
  flips: Flip[]
  applied: LogEvent[]
  skipped: { event: LogEvent; reason: string }[]
}

type Resolve = (displayName: string) => { id: string; name: string } | null

/** Oldest open flip for `item` in `phase`, preferring an exact quantity match. */
function findOpen(flips: Flip[], itemId: string, phase: Flip['phase'], qty?: number): Flip | undefined {
  const candidates = flips
    .filter((f) => f.itemId === itemId && f.phase === phase)
    .sort((a, b) => a.openedAt - b.openedAt)
  return candidates.find((f) => f.qty === qty) ?? candidates[0]
}

/**
 * Folds log events into the journal:
 *
 *   buy order setup     -> new flip (buying)
 *   buy filled / claimed -> that flip moves to selling
 *   sell offer setup    -> sets the flip's listing price
 *   sell filled / coins -> closes the flip
 *   order flipped       -> filled and relisted in one go
 *   cancelled buy       -> removes the open buy order whose total matches the refund
 *
 * Instant buys and sells aren't market making, so they're skipped. Anything
 * that can't be matched to an item or a flip is reported back, not guessed.
 */
export function applyEvents(
  current: Flip[],
  events: LogEvent[],
  resolve: Resolve,
  tax: number,
  seen: ReadonlySet<string> = new Set(),
): ApplyResult {
  let flips = [...current]
  const applied: LogEvent[] = []
  const skipped: ApplyResult['skipped'] = []
  const update = (id: string, fn: (f: Flip) => Flip) => (flips = flips.map((f) => (f.id === id ? fn(f) : f)))

  for (const le of [...events].sort((a, b) => a.at - b.at)) {
    if (seen.has(le.key)) continue
    const e = le.event
    const skip = (reason: string) => skipped.push({ event: le, reason })

    if (e.kind === 'insta-buy' || e.kind === 'insta-sell') {
      skip('instant trade, not a flip')
      continue
    }
    if (e.kind === 'cancelled-buy') {
      const match = flips.find(
        (f) => f.phase === 'buying' && Math.abs(f.qty * f.buyPrice - e.coins) <= Math.max(1, f.qty * 0.1),
      )
      if (!match) {
        skip('no open buy order matches that refund')
        continue
      }
      flips = flips.filter((f) => f.id !== match.id)
      applied.push(le)
      continue
    }

    const item = resolve(e.item)
    if (!item) {
      skip(`unknown item "${e.item}"`)
      continue
    }

    switch (e.kind) {
      case 'buy-setup': {
        const price = Math.round((e.total / e.qty) * 10) / 10
        flips.push(
          openFlip(
            { itemId: item.id, itemName: item.name, qty: e.qty, buyPrice: price, tax, note: 'from chat log' },
            le.at,
            `log-${le.at}-${flips.length}`,
          ),
        )
        break
      }
      case 'buy-filled':
      case 'claimed-items': {
        const f = findOpen(flips, item.id, 'buying', e.qty)
        if (!f) {
          // claiming after a "filled" message is normal, the flip has already moved on
          skip('no open buy order for this item')
          continue
        }
        update(f.id, (x) => markBought(x, null, le.at))
        break
      }
      case 'sell-setup': {
        const f = findOpen(flips, item.id, 'selling', e.qty) ?? findOpen(flips, item.id, 'buying', e.qty)
        if (!f) {
          skip('selling something that was never logged as bought')
          continue
        }
        const listAt = Math.round((e.total / e.qty) * 10) / 10
        update(f.id, (x) => ({ ...(x.phase === 'buying' ? markBought(x, null, le.at) : x), sellPrice: listAt }))
        break
      }
      case 'flipped': {
        const f = findOpen(flips, item.id, 'buying', e.qty)
        if (!f) {
          skip('no open buy order for this item')
          continue
        }
        // "expected profit" is what Hypixel shows for the new sell offer, back out the listing from it
        const listAt = Math.round((f.buyPrice + e.profit / e.qty) * 10) / 10
        update(f.id, (x) => markBought(x, listAt, le.at))
        break
      }
      case 'sell-filled':
      case 'claimed-coins': {
        const f = findOpen(flips, item.id, 'selling', e.qty)
        if (!f) {
          skip('no open sell offer for this item')
          continue
        }
        const soldAt = e.kind === 'claimed-coins' ? e.each : f.sellPrice
        if (soldAt === null) {
          skip('sold, but no listing price is known')
          continue
        }
        update(f.id, (x) => closeFlip(x, soldAt, le.at))
        break
      }
    }
    applied.push(le)
  }
  return { flips, applied, skipped }
}
