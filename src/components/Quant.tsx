import { useMemo, useState } from 'react'
import { useHistory } from '../hooks/useHistory'
import { compact, duration, pct, price } from '../lib/format'
import { planFlip } from '../lib/flip'
import type { HistoryRange } from '../lib/history'
import { asQuotes, calibrateK, inventoryLadder, inventoryRisk, riskAdjustedEdge } from '../lib/quant/avellanedaStoikov'
import { fillCurve, hoursToFill } from '../lib/quant/fills'
import { histogram, simulateFlip } from '../lib/quant/montecarlo'
import { fitOU } from '../lib/quant/ou'
import { estimateVol } from '../lib/quant/volatility'
import type { ScoreSettings, Scored } from '../lib/score'
import { Histogram } from './charts/Histogram'
import { LineChart } from './charts/LineChart'

const UP = '#26a69a'
const DOWN = '#ef5350'
const ACCENT = '#2962ff'
const HOURS_PER_WEEK = 168

interface Props {
  row: Scored
  settings: ScoreSettings
}

function Stat({
  label,
  value,
  hint,
  className = '',
}: {
  label: string
  value: string
  hint?: string
  className?: string
}) {
  return (
    <div className="item-stat" title={hint}>
      <span className="muted">{label}</span>
      <span className={`num ${className}`}>{value}</span>
    </div>
  )
}

function Card({ title, children, note }: { title: string; children: React.ReactNode; note?: string }) {
  return (
    <section className="panel qcard">
      <div className="panel-title">{title}</div>
      <div className="qcard-body">
        {children}
        {note && <p className="qnote">{note}</p>}
      </div>
    </section>
  )
}

function Select<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
}) {
  return (
    <label className="inline-field">
      {label}
      <select
        className="input"
        value={String(value)}
        aria-label={label}
        onChange={(e) => onChange(options.find((o) => String(o.value) === e.target.value)!.value)}
      >
        {options.map((o) => (
          <option key={String(o.value)} value={String(o.value)}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  )
}

/**
 * Model-driven view of one item: volatility, mean reversion, fill times,
 * Avellaneda-Stoikov quoting, and a Monte Carlo of the flip.
 */
export function Quant({ row, settings }: Props) {
  const p = row.product
  const [range, setRange] = useState<HistoryRange>('day')
  const { points, loading, error } = useHistory(p.id, range)
  const vol = useMemo(() => estimateVol(points), [points])
  const ou = useMemo(() => fitOU(points), [points])
  const sigma = vol?.trimmed ?? null

  // your fills come from the flow on the other side, scaled by the share you expect to capture
  const buyRate = (p.instaSellsWeek / HOURS_PER_WEEK) * settings.share
  const sellRate = (p.instaBuysWeek / HOURS_PER_WEEK) * settings.share
  const plan = planFlip({
    bid: p.bid,
    ask: p.ask,
    budget: settings.budget,
    throughput: row.throughput,
    share: settings.share,
    tax: settings.tax,
  })
  const qty = Math.max(1, plan.units)

  const [gamma, setGamma] = useState(1)
  const [tau, setTau] = useState(4)
  const [q, setQ] = useState(0)
  const [mcHours, setMcHours] = useState(4)
  const [relist, setRelist] = useState(true)
  const [seed, setSeed] = useState(1)

  const mid = (p.bid + p.ask) / 2
  const marketSpread = p.bid > 0 ? Math.log(p.ask / p.bid) : 0
  const k = sigma !== null ? calibrateK(marketSpread, gamma, sigma, tau) : null
  const as = sigma !== null && k !== null ? asQuotes({ mid, sigma, gamma, tau, q, k }) : null
  const ladder =
    sigma !== null && k !== null
      ? inventoryLadder({ mid, sigma, gamma, tau, k }, [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5])
      : []
  const edge = sigma !== null ? riskAdjustedEdge(marketSpread, settings.tax, gamma, sigma, tau) : null

  const sim = useMemo(
    () =>
      sigma === null || p.bid <= 0
        ? null
        : simulateFlip({
            qty,
            bid: p.bid,
            ask: p.ask,
            tax: settings.tax,
            sigma,
            buyRate,
            sellRate,
            horizonHours: mcHours,
            relist,
            paths: 1000,
            seed,
          }),
    [sigma, qty, p.bid, p.ask, settings.tax, buyRate, sellRate, mcHours, relist, seed],
  )

  const fillHorizon = Math.min(48, Math.max(1, hoursToFill(qty, Math.min(buyRate, sellRate) || 1e-9, 0.95) * 1.2))

  return (
    <div className="quant">
      <div className="quant-toolbar">
        <Select
          label="History"
          value={range}
          options={[
            { value: 'day', label: 'Last day' },
            { value: 'week', label: 'Last week' },
            { value: 'hour', label: 'Last hour' },
          ]}
          onChange={setRange}
        />
        <span className="muted">
          {loading ? 'Loading history…' : error ? `History failed: ${error}` : `${points.length} samples`}
        </span>
      </div>

      <div className="quant-grid">
        <Card
          title="Volatility"
          note="Per sqrt(hour) on log mid returns. The models below use the trimmed estimate: the top 2% of moves are capped so one pump doesn't blow everything up, but regular jumps still count."
        >
          {vol ? (
            <div className="qstats">
              <Stat label="Trimmed σ / h" value={pct(vol.trimmed)} />
              <Stat
                label="Realized σ / h"
                value={pct(vol.realized)}
                hint="Root mean square of returns. Spikes inflate this."
              />
              <Stat label="EWMA σ / h" value={pct(vol.ewma)} hint="Exponentially weighted (λ = 0.94), reacts faster." />
              <Stat label="Trimmed σ / day" value={pct(vol.trimmed * Math.sqrt(24))} />
              <Stat
                label="Spike ratio"
                value={vol.trimmed > 0 ? (vol.realized / vol.trimmed).toFixed(1) + '×' : '—'}
                hint="Realized over trimmed. Well above 1 means a few extreme moves (likely manipulation) dominate the history."
                className={vol.realized / vol.trimmed > 2 ? 'down' : ''}
              />
            </div>
          ) : (
            <div className="empty">Not enough history yet</div>
          )}
        </Card>

        <Card
          title="Mean reversion (Ornstein–Uhlenbeck)"
          note="AR(1) fit on the log mid. A short half-life plus a big z-score means the price usually snaps back, which is good for buying dips and bad for chasing pumps."
        >
          {ou ? (
            <div className="qstats">
              <Stat label="Half-life" value={duration(ou.halfLifeHours)} />
              <Stat label="Long-run mean" value={price(ou.mean)} />
              <Stat
                label="Now vs mean"
                value={`${ou.z >= 0 ? '+' : ''}${ou.z.toFixed(2)}σ`}
                className={Math.abs(ou.z) > 2 ? 'down' : ''}
              />
              <Stat label="θ / h" value={ou.theta.toFixed(3)} />
            </div>
          ) : (
            <div className="empty">
              {points.length < 20 ? 'Not enough history yet' : 'No mean reversion in this window (price is trending)'}
            </div>
          )}
        </Card>

        <Card
          title="Fill model (Poisson)"
          note={`Order flow treated as a Poisson stream of units at your ${pct(settings.share, 0)} share. Real flow is lumpier, so read the times as central estimates.`}
        >
          <div className="qstats">
            <Stat label="Order size" value={compact(qty)} />
            <Stat label="Buy fills / h" value={compact(buyRate, 1)} />
            <Stat label="Sell fills / h" value={compact(sellRate, 1)} />
            <Stat
              label="Buy: 50% / 90%"
              value={`${duration(hoursToFill(qty, buyRate, 0.5))} / ${duration(hoursToFill(qty, buyRate, 0.9))}`}
            />
            <Stat
              label="Sell: 50% / 90%"
              value={`${duration(hoursToFill(qty, sellRate, 0.5))} / ${duration(hoursToFill(qty, sellRate, 0.9))}`}
            />
          </div>
          <LineChart
            label="Probability your order is fully filled over time"
            series={[
              { name: 'Buy order', color: UP, points: fillCurve(qty, buyRate, fillHorizon) },
              { name: 'Sell offer', color: DOWN, points: fillCurve(qty, sellRate, fillHorizon) },
            ]}
            formatX={(h) => duration(h)}
            formatY={(y) => pct(y, 0)}
            yInclude={[0, 1]}
          />
        </Card>

        <Card
          title="Optimal quotes (Avellaneda–Stoikov)"
          note="k is calibrated so that with no inventory the model matches today's spread. What's informative is the edge left after tax and inventory risk, and how far you should shade your quotes once you're holding stock."
        >
          <div className="quant-controls">
            <Select
              label="Risk aversion γ"
              value={gamma}
              options={[0.25, 0.5, 1, 2, 5].map((v) => ({ value: v, label: String(v) }))}
              onChange={setGamma}
            />
            <Select
              label="Horizon"
              value={tau}
              options={[1, 4, 12, 24].map((v) => ({ value: v, label: `${v}h` }))}
              onChange={setTau}
            />
            <label className="inline-field">
              Inventory
              <input
                type="range"
                min={-5}
                max={5}
                step={1}
                value={q}
                onChange={(e) => setQ(Number(e.target.value))}
                aria-label="Inventory in lots"
              />
              <span className="num">{q > 0 ? `+${q}` : q} lots</span>
            </label>
          </div>
          {sigma !== null && edge !== null ? (
            <>
              <div className="qstats">
                <Stat label="Market spread" value={pct(marketSpread)} />
                <Stat label="Tax" value={pct(settings.tax)} />
                <Stat label="Inventory risk" value={pct(inventoryRisk(gamma, sigma, tau))} hint="γ σ² τ" />
                <Stat label="Risk-adjusted edge" value={pct(edge)} className={edge > 0 ? 'up' : 'down'} />
                {as && <Stat label="Model bid" value={price(as.bid)} className="up" />}
                {as && <Stat label="Model ask" value={price(as.ask)} className="down" />}
                {as && <Stat label="Reservation" value={price(as.reservation)} />}
              </div>
              {ladder.length ? (
                <LineChart
                  label="Model quotes by inventory"
                  series={[
                    { name: 'Ask', color: DOWN, points: ladder.map((r) => ({ x: r.q, y: r.ask })) },
                    {
                      name: 'Reservation',
                      color: ACCENT,
                      points: ladder.map((r) => ({ x: r.q, y: r.reservation })),
                      dashed: true,
                    },
                    { name: 'Bid', color: UP, points: ladder.map((r) => ({ x: r.q, y: r.bid })) },
                  ]}
                  formatX={(x) => `${x > 0 ? '+' : ''}${x} lots`}
                  formatY={(y) => compact(y, 2)}
                  marker={{ y: mid, label: 'market mid' }}
                />
              ) : (
                <p className="calc-warn">
                  The market spread doesn't cover inventory risk at this γ and horizon, so the model wouldn't quote this
                  item.
                </p>
              )}
            </>
          ) : (
            <div className="empty">Needs volatility from history</div>
          )}
        </Card>

        <Card
          title="Monte Carlo flip"
          note="1,000 paths: GBM mid with today's spread, Poisson fills, optional relisting when you get beaten, leftovers dumped at the bid at the end. Tax included."
        >
          <div className="quant-controls">
            <Select
              label="Horizon"
              value={mcHours}
              options={[1, 4, 12, 24].map((v) => ({ value: v, label: `${v}h` }))}
              onChange={setMcHours}
            />
            <label className="check">
              <input type="checkbox" checked={relist} onChange={(e) => setRelist(e.target.checked)} />
              Relist when beaten
            </label>
            <button className="btn" onClick={() => setSeed((s) => s + 1)}>
              Resample
            </button>
          </div>
          {sim ? (
            <>
              <div className="qstats">
                <Stat label="Expected P&L" value={compact(sim.mean)} className={sim.mean > 0 ? 'up' : 'down'} />
                <Stat label="Median" value={compact(sim.median)} />
                <Stat label="P(loss)" value={pct(sim.pLoss, 1)} className={sim.pLoss > 0.25 ? 'down' : ''} />
                <Stat label="VaR 95%" value={compact(sim.var95)} hint="The loss you'd exceed in 5% of outcomes" />
                <Stat label="CVaR 95%" value={compact(sim.cvar95)} hint="Average loss in the worst 5% of outcomes" />
                <Stat
                  label="Fully closed"
                  value={pct(sim.pComplete, 0)}
                  hint="Paths that bought and sold everything in time"
                />
                <Stat
                  label="vs calculator"
                  value={compact(plan.profit)}
                  hint="The single-number estimate from the flip calculator"
                />
              </div>
              <Histogram
                label="Distribution of flip P&L"
                bins={histogram(sim.pnl, 40)}
                total={sim.pnl.length}
                format={(x) => compact(x, 1)}
                markers={[{ x: sim.mean, label: 'mean' }]}
              />
            </>
          ) : (
            <div className="empty">Needs volatility from history</div>
          )}
        </Card>
      </div>
    </div>
  )
}
