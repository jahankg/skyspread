import { useEffect, useState } from 'react'
import { compact, duration, parseCoins, pct, price } from '../lib/format'
import { planFlip } from '../lib/flip'
import type { ScoreSettings, Scored } from '../lib/score'

const HORIZONS = [1, 4, 12, 24]

interface Props {
  row: Scored
  settings: ScoreSettings
}

function CopyPrice({ label, value }: { label: string; value: number }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      // the bazaar sign input wants a plain number, no thousands separators
      await navigator.clipboard.writeText(value.toFixed(1))
      setCopied(true)
      setTimeout(() => setCopied(false), 1200)
    } catch {
      // clipboard blocked, nothing useful to do
    }
  }
  return (
    <button className="copy-price" onClick={copy} title="Copy price">
      <span className="muted">{label}</span>
      <span className="num">{price(value)}</span>
      <span className="copy-hint">{copied ? 'Copied' : 'Copy'}</span>
    </button>
  )
}

export function FlipCalculator({ row, settings }: Props) {
  const [budgetText, setBudgetText] = useState(compact(settings.budget))
  const [hours, setHours] = useState(1)
  useEffect(() => setBudgetText(compact(settings.budget)), [settings.budget])

  const budget = parseCoins(budgetText) ?? 0
  const plan = planFlip({
    bid: row.product.bid,
    ask: row.product.ask,
    budget,
    throughput: row.throughput,
    share: settings.share,
    targetHours: hours,
    tax: settings.tax,
  })
  const roi = plan.cost > 0 ? plan.profit / plan.cost : 0

  return (
    <div className="calc">
      <div className="calc-prices">
        <CopyPrice label="Buy order" value={plan.buyAt} />
        <CopyPrice label="Sell offer" value={plan.sellAt} />
      </div>

      <div className="calc-inputs">
        <label className="field">
          Budget
          <input
            className="input num"
            value={budgetText}
            onChange={(e) => setBudgetText(e.target.value)}
            aria-label="Flip budget"
          />
        </label>
        <label className="field">
          Fill within
          <select
            className="input"
            value={hours}
            onChange={(e) => setHours(Number(e.target.value))}
            aria-label="Fill within"
          >
            {HORIZONS.map((h) => (
              <option key={h} value={h}>
                {h}h
              </option>
            ))}
          </select>
        </label>
      </div>

      <dl className="kv">
        <dt>Quantity</dt>
        <dd className="num" data-testid="qty">
          {plan.units.toLocaleString('en-US')}
        </dd>
        <dt>Cost</dt>
        <dd className="num">{compact(plan.cost)}</dd>
        <dt>Profit</dt>
        <dd className={`num ${plan.profit > 0 ? 'up' : plan.profit < 0 ? 'down' : ''}`} data-testid="profit">
          {compact(plan.profit)}
        </dd>
        <dt>ROI</dt>
        <dd className="num">{pct(roi)}</dd>
        <dt>Est. fill</dt>
        <dd className="num">{plan.units ? duration(plan.fillHours) : '—'}</dd>
      </dl>
      {row.profit <= 0 && <p className="calc-warn">Spread doesn't cover tax right now.</p>}
    </div>
  )
}
