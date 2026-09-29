import { useEffect, useMemo, useState } from 'react'
import { buyThrough, dumpValue, hoursToSell, levelsWithin, relistProfit, suggestedRelist } from '../lib/buyout'
import { compact, duration, parseCoins, pct, price } from '../lib/format'
import { behindMinutes, timeOnTop, type ScoreSettings, type Scored } from '../lib/score'

interface Props {
  row: Scored
  settings: ScoreSettings
  /** recent median mid, to warn when the relist price is pump territory */
  fair?: number
}

/** How far above the 24h median a relist can go before buyers start treating it as a pump. */
const PUMP_WARN = 0.2

/**
 * Plans buying up the cheap end of the sell side and relisting it higher.
 * Pick how many price levels to buy through; it shows the cost, the
 * relist price that breaks even, how long demand takes to absorb it, and
 * what you'd get back dumping into the buy orders if nobody bites.
 */
export function BuyoutCalculator({ row, settings, fair }: Props) {
  const p = row.product
  const asks = p.asks
  const maxLevels = asks.length
  const [levels, setLevels] = useState(() => Math.max(1, Math.min(levelsWithin(asks, settings.budget), maxLevels)))
  const plan = useMemo(() => buyThrough(asks, levels, settings.tax), [asks, levels, settings.tax])
  const suggested = suggestedRelist(asks, plan)
  const [relistText, setRelistText] = useState(price(suggested))
  // follow the suggestion as the slider or the book moves, until you type your own
  const [custom, setCustom] = useState(false)
  useEffect(() => {
    if (!custom) setRelistText(price(suggested))
  }, [suggested, custom])

  if (!maxLevels) return <div className="empty">Nobody is selling this right now.</div>

  const relistAt = parseCoins(relistText.replace(/,/g, '')) ?? suggested
  const out = relistProfit(plan, relistAt, settings.tax)
  const demand = p.instaBuysWeek / 168
  const sellHours = hoursToSell(plan.units, demand)
  // other sellers undercut you; you only sell while you're the lowest offer
  const askOnTop = timeOnTop(row.beats.ask, behindMinutes(settings.relistMinutes))
  const contestedHours = hoursToSell(plan.units, demand * askOnTop)
  const dump = dumpValue(p.bids, plan.units, settings.tax)
  const visible = asks.reduce((a, l) => a + l.amount, 0)
  const hidden = Math.max(0, p.askDepth - visible)
  const overFair = fair ? relistAt / fair - 1 : null

  const warnings: string[] = []
  if (plan.cost > settings.budget) warnings.push(`Costs more than your ${compact(settings.budget)} budget.`)
  if (hidden > 0)
    warnings.push(
      `${compact(hidden, 1)} more units are listed above the ${maxLevels} levels Hypixel shows. Holders can sell into your relist.`,
    )
  if (sellHours !== null && sellHours > 24)
    warnings.push(`That's ${duration(sellHours)} of insta-buys at today's demand, and demand drops as the price rises.`)
  if (overFair !== null && overFair > PUMP_WARN)
    warnings.push(`Relisting ${pct(overFair, 0)} above the 24h median. Buyers who check history will wait it out.`)
  if (out.profit <= 0) warnings.push('Relisting at this price loses money after tax.')

  return (
    <div className="calc buyout">
      <label className="field">
        <span>
          Buy through {levels} of {maxLevels} levels, up to <b className="num">{price(plan.topPrice)}</b>
        </span>
        <input
          type="range"
          min={1}
          max={maxLevels}
          value={levels}
          onChange={(e) => setLevels(Number(e.target.value))}
          aria-label="Levels to buy"
        />
      </label>

      <dl className="kv">
        <dt>Units</dt>
        <dd className="num" data-testid="buyout-units">
          {plan.units.toLocaleString('en-US')}
        </dd>
        <dt>Cost</dt>
        <dd className="num">{compact(plan.cost)}</dd>
        <dt>Avg price</dt>
        <dd className="num">{price(plan.avgCost)}</dd>
        <dt title="Relist price where you get your coins back after tax">Breakeven</dt>
        <dd className="num">{price(plan.breakeven)}</dd>
        <dt title="Lowest offer left on the book after you buy">Next offer</dt>
        <dd className="num">{plan.nextAsk === null ? 'none visible' : price(plan.nextAsk)}</dd>
      </dl>

      <label className="field">
        Relist at
        <input
          className="input num"
          value={relistText}
          onChange={(e) => {
            setRelistText(e.target.value)
            setCustom(true)
          }}
          aria-label="Relist price"
        />
      </label>
      {custom && (
        <button className="link" onClick={() => setCustom(false)}>
          Use {price(suggested)} (one tick under the next offer)
        </button>
      )}

      <dl className="kv">
        <dt>Profit if it all sells</dt>
        <dd className={`num ${out.profit > 0 ? 'up' : 'down'}`} data-testid="buyout-profit">
          {compact(out.profit)} ({pct(out.margin, 1)})
        </dd>
        <dt title="Units bought ÷ insta-buys per hour, at today's demand">Sell time</dt>
        <dd className="num">{sellHours === null ? 'no demand' : duration(sellHours)}</dd>
        <dt title="Same, after other sellers list under you at the rate they've been undercutting">
          With undercutters
        </dt>
        <dd className="num">{contestedHours === null ? 'no demand' : duration(contestedHours)}</dd>
        <dt title="Insta-selling everything into the current buy orders, after tax">If it fails</dt>
        <dd className={`num ${dump.value - plan.cost >= 0 ? 'up' : 'down'}`} data-testid="buyout-dump">
          {compact(dump.value - plan.cost)}
          {dump.unsold > 0 && ` + ${compact(dump.unsold, 1)} stuck`}
        </dd>
      </dl>

      {warnings.map((w) => (
        <p key={w} className="calc-warn">
          {w}
        </p>
      ))}
    </div>
  )
}
