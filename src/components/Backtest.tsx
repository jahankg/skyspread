import { useMemo, useState } from 'react'
import { pickUniverse, useBacktestData, type UniverseKind } from '../hooks/useBacktestData'
import { dayLabel, dayTicks } from '../lib/chartTime'
import { STRATEGIES, runBacktest, type BacktestResult, type Strategy } from '../lib/backtest'
import { compact, pct, price } from '../lib/format'
import type { ScoreSettings } from '../lib/score'
import type { Product } from '../lib/types'
import { LineChart } from './charts/LineChart'

// categorical, in fixed order; the screener gets the accent
const COLORS: Record<Strategy, string> = {
  screener: '#2962ff',
  'no-guard': '#f7a600',
  'top-margin': '#c58af9',
  random: '#787b86',
}

interface Props {
  products: Product[]
  settings: ScoreSettings
  watchlist: string[]
  onOpenItem: (id: string) => void
}

const when = (t: number) =>
  new Date(t * 1000).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' })

function Pick<T extends number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: T[]
  onChange: (v: T) => void
}) {
  return (
    <label className="inline-field">
      {label}
      <select
        className="input"
        aria-label={label}
        value={value}
        onChange={(e) => onChange(Number(e.target.value) as T)}
      >
        {options.map((o) => (
          <option key={o} value={o}>
            {o}
            {label === 'Horizon' ? 'h' : ''}
          </option>
        ))}
      </select>
    </label>
  )
}

/**
 * Replays the screener over past data and compares it with simpler
 * strategies, so "the score works" is something you can check instead of
 * something you have to believe.
 */
export function Backtest({ products, settings, watchlist, onOpenItem }: Props) {
  const [kind, setKind] = useState<UniverseKind>('liquid')
  const [size, setSize] = useState(40)
  const [picks, setPicks] = useState(5)
  const [horizon, setHorizon] = useState(4)
  const [shown, setShown] = useState<Strategy>('screener')
  const [unit, setUnit] = useState<'coins' | 'capital'>('coins')
  const data = useBacktestData()

  const results = useMemo(() => {
    if (!data.series.length) return null
    return Object.fromEntries(
      STRATEGIES.map((s) => [
        s.id,
        runBacktest(data.series, { settings, horizonHours: horizon, picks, strategy: s.id }),
      ]),
    ) as Record<Strategy, BacktestResult>
  }, [data.series, settings, horizon, picks])

  // trades the unguarded screener took that the guarded one skipped, i.e. what the pump guard filtered out
  const skippedByGuard = useMemo(() => {
    if (!results) return null
    const taken = new Set(results.screener.trades.map((t) => `${t.time}:${t.itemId}`))
    const skipped = results['no-guard'].trades.filter(
      (t) => !taken.has(`${t.time}:${t.itemId}`) && t.outcome !== 'unfilled',
    )
    return { n: skipped.length, pnl: skipped.reduce((a, t) => a + t.pnl, 0) }
  }, [results])

  // what every strategy could have had tied up at once: a full budget in each pick
  const capital = settings.budget * picks
  const toUnit = (v: number) => (unit === 'coins' ? v : v / capital)
  const formatPnl = (v: number) => (unit === 'coins' ? compact(v, 1) : pct(v, 1))
  const equityTimes = results ? results.screener.equity.map((e) => e.time) : []

  const span = data.series.length
    ? (Math.max(...data.series.flatMap((s) => s.points.map((p) => p.time))) -
        Math.min(...data.series.flatMap((s) => s.points.map((p) => p.time)))) /
      86_400
    : 0

  return (
    <div className="backtest">
      <section className="panel">
        <div className="panel-title">Backtest</div>
        <div className="quant-controls bt-controls">
          <label className="inline-field">
            Items
            <select
              className="input"
              aria-label="Items"
              value={kind}
              onChange={(e) => setKind(e.target.value as UniverseKind)}
            >
              <option value="liquid">Most traded</option>
              <option value="thin">Thin &amp; pricey</option>
            </select>
          </label>
          <Pick label="Universe" value={size} options={[20, 40, 80]} onChange={setSize} />
          <Pick label="Picks" value={picks} options={[3, 5, 10]} onChange={setPicks} />
          <Pick label="Horizon" value={horizon} options={[2, 4, 8]} onChange={setHorizon} />
          <button
            className="btn btn-primary"
            disabled={data.loading || !products.length}
            onClick={() => data.load(pickUniverse(products, size, watchlist, kind))}
          >
            {data.series.length ? 'Reload history' : 'Run backtest'}
          </button>
          {data.loading && (
            <span className="muted num">
              Loading history {data.progress.done}/{data.progress.total}
            </span>
          )}
          {!data.loading && data.series.length > 0 && (
            <span className="muted">
              {data.series.length} items · {span.toFixed(1)} days of history
              {data.progress.failed > 0 && ` · ${data.progress.failed} failed to load`}
            </span>
          )}
        </div>
        <p className="qnote event-note">
          Every {horizon} hours it scores the {size}{' '}
          {kind === 'liquid'
            ? 'most-traded items'
            : 'biggest items by coin volume that trade 20–500 units an hour (where pumps happen)'}{' '}
          using only what was known at that moment, takes the top {picks}, and plays each as one flip: buy order at bid
          + 0.1, sell offer at ask − 0.1, anything unsold after {horizon}h dumped at the bid. Sizes follow your budget
          and {pct(settings.share, 0)} volume share. Tax included.
        </p>
      </section>

      {results && (
        <>
          <section className="panel">
            <div className="panel-title">
              Cumulative P&L
              <div className="btn-group" role="group" aria-label="P&L unit">
                <button className={`btn ${unit === 'coins' ? 'active' : ''}`} onClick={() => setUnit('coins')}>
                  Coins
                </button>
                <button
                  className={`btn ${unit === 'capital' ? 'active' : ''}`}
                  title={`Profit as a share of the ${compact(capital)} a strategy can tie up at once (budget × ${picks} picks)`}
                  onClick={() => setUnit('capital')}
                >
                  % of capital
                </button>
              </div>
            </div>
            <div className="qcard-body">
              <LineChart
                label="Cumulative profit by strategy"
                height={260}
                series={STRATEGIES.map((s) => ({
                  name: s.name,
                  color: COLORS[s.id],
                  points: results[s.id].equity.map((e) => ({ x: e.time, y: toUnit(e.value) })),
                }))}
                formatX={when}
                xTicks={dayTicks(equityTimes[0], equityTimes[equityTimes.length - 1])}
                formatXTick={(t) => dayLabel(t)}
                formatY={formatPnl}
                marker={{ y: 0, label: '' }}
                endLabels
              />
            </div>
          </section>

          <section className="panel">
            <table className="table jtable">
              <thead>
                <tr>
                  <th>Strategy</th>
                  <th>Total P&L</th>
                  <th title="Flips where the buy order filled">Flips</th>
                  <th>Win rate</th>
                  <th title="Total P&L over total coins spent">Return</th>
                  <th title="Share of flips that sold at the planned price instead of being dumped">Sold at target</th>
                  <th title="Largest drop from a previous high in cumulative P&L">Max drawdown</th>
                </tr>
              </thead>
              <tbody>
                {STRATEGIES.map((s) => {
                  const st = results[s.id].stats
                  return (
                    <tr
                      key={s.id}
                      className={shown === s.id ? 'selected' : ''}
                      onClick={() => setShown(s.id)}
                      title={s.note}
                      style={{ cursor: 'pointer' }}
                    >
                      <td className="item-cell">
                        <span className="event-dot" style={{ background: COLORS[s.id] }} /> {s.name}
                      </td>
                      <td className={`num ${st.totalPnl > 0 ? 'up' : st.totalPnl < 0 ? 'down' : ''}`}>
                        {compact(st.totalPnl)}
                      </td>
                      <td className="num">{st.filled}</td>
                      <td className="num">{pct(st.winRate, 0)}</td>
                      <td className="num">{pct(st.avgReturn, 1)}</td>
                      <td className="num">{pct(st.hitTarget, 0)}</td>
                      <td className="num">{compact(st.maxDrawdown)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            {skippedByGuard && (
              <p className="qnote event-note">
                The pump guard skipped {skippedByGuard.n} flips the unguarded screener took. Together they{' '}
                {skippedByGuard.pnl < 0 ? 'lost' : 'made'}{' '}
                <span className={skippedByGuard.pnl < 0 ? 'down' : 'up'}>{compact(Math.abs(skippedByGuard.pnl))}</span>.
              </p>
            )}
          </section>

          <section className="panel">
            <div className="panel-title">
              {STRATEGIES.find((s) => s.id === shown)!.name}: flips
              <span className="muted">click a strategy above to switch</span>
            </div>
            <TradeTable result={results[shown]} onOpenItem={onOpenItem} />
          </section>
        </>
      )}

      <section className="panel">
        <p className="qnote event-note">
          Limits: there's no history of the order book, so how often items get beaten and the thin-top check are left
          out here. Fills are judged on sample closes (Coflnet's week view is 2-hour bars), and assume you get your
          volume share whenever you're at the top of the book. The universe is picked by today's volume, which slightly
          flatters every strategy. Treat the comparison between strategies as the signal, not the absolute coins.
        </p>
      </section>
    </div>
  )
}

function TradeTable({ result, onOpenItem }: { result: BacktestResult; onOpenItem: (id: string) => void }) {
  const [sort, setSort] = useState<'time' | 'worst' | 'best'>('worst')
  const rows = useMemo(() => {
    const filled = result.trades.filter((t) => t.outcome !== 'unfilled')
    if (sort === 'time') return [...filled].sort((a, b) => b.time - a.time)
    return [...filled].sort((a, b) => (sort === 'worst' ? a.pnl - b.pnl : b.pnl - a.pnl))
  }, [result, sort])

  return (
    <>
      <div className="btn-group bt-sort" role="group" aria-label="Sort flips">
        {(['worst', 'best', 'time'] as const).map((s) => (
          <button key={s} className={`btn ${sort === s ? 'active' : ''}`} onClick={() => setSort(s)}>
            {s === 'time' ? 'Latest' : s === 'worst' ? 'Worst' : 'Best'}
          </button>
        ))}
      </div>
      {rows.length ? (
        <table className="table jtable">
          <thead>
            <tr>
              <th>Item</th>
              <th>Opened</th>
              <th>Qty</th>
              <th>Buy</th>
              <th>Exit</th>
              <th>Outcome</th>
              <th>P&L</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, 25).map((t) => (
              <tr key={`${t.time}:${t.itemId}`}>
                <td className="item-cell">
                  <button className="link" onClick={() => onOpenItem(t.itemId)}>
                    {t.itemName}
                  </button>
                </td>
                <td className="num">{when(t.time)}</td>
                <td className="num">{compact(t.units)}</td>
                <td className="num">{price(t.entry)}</td>
                <td className="num">{t.exit === null ? '—' : price(t.exit)}</td>
                <td>
                  <span className={`chip ${t.outcome === 'target' ? 'buying' : 'selling'}`}>
                    {t.outcome === 'target' ? 'sold' : 'dumped'}
                  </span>
                </td>
                <td className={`num ${t.pnl > 0 ? 'up' : t.pnl < 0 ? 'down' : ''}`}>{compact(t.pnl)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="empty">No filled flips.</div>
      )}
    </>
  )
}
