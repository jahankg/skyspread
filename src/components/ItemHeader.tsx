import { useFlash } from '../hooks/useFlash'
import { compact, pct, price } from '../lib/format'
import { FLAG_LABELS, type Scored } from '../lib/score'

/** The symbol bar above the chart: name, price, and the numbers you check first. */
export function ItemHeader({ row }: { row: Scored }) {
  const p = row.product
  const mid = (p.bid + p.ask) / 2
  const midFlash = useFlash(mid)
  const bidFlash = useFlash(p.bid)
  const askFlash = useFlash(p.ask)

  return (
    <div className="item-header">
      <div className="item-title">
        <h1>{p.name}</h1>
        <span className="muted">{p.id}</span>
      </div>
      <div className={`item-price num ${midFlash}`}>{price(mid)}</div>
      <Stat label="Bid" value={price(p.bid)} className={`up ${bidFlash}`} />
      <Stat label="Ask" value={price(p.ask)} className={`down ${askFlash}`} />
      <Stat label="Margin" value={pct(row.margin)} className={row.margin > 0 ? 'up' : 'down'} />
      <Stat label="Profit/item" value={compact(row.profit, 1)} />
      <Stat label="Coins/h" value={compact(row.coinsPerHour, 1)} />
      {row.flags.length > 0 && (
        <div className="flags">
          {row.flags.map((f) => (
            <span
              key={f}
              className="flag"
              title={
                (f === 'pumped' || f === 'dumped') && row.deviation !== null
                  ? `${FLAG_LABELS[f]} (${row.deviation > 0 ? '+' : ''}${pct(row.deviation, 0)} vs 24h median)`
                  : FLAG_LABELS[f]
              }
            >
              {f}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

function Stat({ label, value, className = '' }: { label: string; value: string; className?: string }) {
  return (
    <div className="item-stat">
      <span className="muted">{label}</span>
      <span className={`num ${className}`}>{value}</span>
    </div>
  )
}
