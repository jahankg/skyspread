import { compact, pct, price } from '../lib/format'
import type { OrderLevel } from '../lib/types'

const LEVELS = 12

interface Props {
  bids: OrderLevel[]
  asks: OrderLevel[]
}

/**
 * Running total of `amount` down the book, used to size the depth bars.
 * Exported so it can be tested without rendering.
 */
export function cumulative(levels: OrderLevel[]): number[] {
  let sum = 0
  return levels.map((l) => (sum += l.amount))
}

function Row({ level, total, max, side }: { level: OrderLevel; total: number; max: number; side: 'bid' | 'ask' }) {
  return (
    <div className="ob-row num">
      <span className="ob-depth" style={{ width: `${max ? (total / max) * 100 : 0}%` }} data-side={side} />
      <span className={side === 'bid' ? 'up' : 'down'}>{price(level.pricePerUnit)}</span>
      <span>{compact(level.amount, 1)}</span>
      <span className="muted">{level.orders}</span>
    </div>
  )
}

export function OrderBook({ bids, asks }: Props) {
  const b = bids.slice(0, LEVELS)
  const a = asks.slice(0, LEVELS)
  const bidTotals = cumulative(b)
  const askTotals = cumulative(a)
  const max = Math.max(bidTotals.at(-1) ?? 0, askTotals.at(-1) ?? 0)
  const bestBid = b[0]?.pricePerUnit
  const bestAsk = a[0]?.pricePerUnit
  const spread = bestBid && bestAsk ? bestAsk - bestBid : null

  return (
    <div className="orderbook">
      <div className="ob-row ob-head">
        <span>Price</span>
        <span>Amount</span>
        <span>Orders</span>
      </div>
      <div className="ob-side" aria-label="Sell offers">
        {/* lowest ask sits right above the spread, so render asks reversed */}
        {a.map((l, i) => <Row key={l.pricePerUnit} level={l} total={askTotals[i]} max={max} side="ask" />).reverse()}
        {a.length === 0 && <div className="empty">No sell offers</div>}
      </div>
      <div className="ob-spread num">
        {spread !== null ? (
          <>
            <span>Spread {price(spread)}</span>
            <span className="muted">{pct(spread / bestBid!, 2)}</span>
          </>
        ) : (
          <span className="muted">No spread</span>
        )}
      </div>
      <div className="ob-side" aria-label="Buy orders">
        {b.map((l, i) => (
          <Row key={l.pricePerUnit} level={l} total={bidTotals[i]} max={max} side="bid" />
        ))}
        {b.length === 0 && <div className="empty">No buy orders</div>}
      </div>
    </div>
  )
}
