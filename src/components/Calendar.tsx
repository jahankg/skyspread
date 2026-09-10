import { useEffect, useMemo, useState } from 'react'
import { useEventStudies, useItemEventStudies } from '../hooks/useEventStudies'
import { HOURLY, upcoming, isRelated, nextHourly, type Occurrence } from '../lib/calendar/events'
import { formatDate, toSkyBlock } from '../lib/calendar/time'
import { compact, countdown, duration, pct, price } from '../lib/format'
import { planFlip } from '../lib/flip'
import { scoreProduct, type ScoreSettings } from '../lib/score'
import type { Product } from '../lib/types'

const MAX_RELATED = 12

interface Props {
  products: Product[]
  settings: ScoreSettings
  selected: Product | null
  onOpenItem: (id: string) => void
  onPlan: (order: { itemId: string; itemName: string; qty: number; buyPrice: number; note: string }) => void
}

function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(id)
  }, [ms])
  return now
}

function when(o: { start: number; end: number }, now: number) {
  return now >= o.start ? `live · ends in ${countdown(o.end - now)}` : `in ${countdown(o.start - now)}`
}

const signed = (x: number) => `${x >= 0 ? '+' : ''}${pct(x, 1)}`

/**
 * SkyBlock calendar view: what's coming up, which bazaar items each event
 * tends to move (and how much it moved them last time), plus how the
 * selected item has reacted to every event in its history.
 */
export function Calendar({ products, settings, selected, onOpenItem, onPlan }: Props) {
  const now = useNow()
  // recompute the list once a minute, the countdowns tick separately
  const minute = Math.floor(now / 60_000)
  const events = useMemo(() => upcoming(minute * 60_000), [minute])
  const [pickedId, setPickedId] = useState<string | null>(null)
  const picked: Occurrence | null = events.find((o) => o.event.id === pickedId) ?? events[0] ?? null

  const related = useMemo(
    () =>
      picked
        ? products
            .filter((p) => isRelated(picked.event, p.id) && p.bid > 0 && p.ask > 0)
            .map((p) => scoreProduct(p, settings))
            .sort((a, b) => b.throughput - a.throughput)
            .slice(0, MAX_RELATED)
        : [],
    [products, picked, settings],
  )
  const studies = useEventStudies(
    related.map((r) => r.product.id),
    picked?.event ?? null,
  )
  const itemStudies = useItemEventStudies(selected?.id ?? null)

  return (
    <div className="calendar">
      <section className="panel">
        <div className="panel-title">Upcoming</div>
        <ul className="event-list">
          {events.map((o) => (
            <li key={`${o.event.id}:${o.start}`}>
              <button
                className={`event-row ${picked === o ? 'active' : ''}`}
                onClick={() => setPickedId(o.event.id)}
                aria-pressed={picked === o}
              >
                <span className="event-dot" style={{ background: o.event.color }} />
                <span className="event-name">{o.event.name}</span>
                <span className="muted event-date">{formatDate(toSkyBlock(o.start))}</span>
                <span className={`num event-when ${now >= o.start ? 'up' : ''}`}>{when(o, now)}</span>
              </button>
            </li>
          ))}
        </ul>
        <div className="panel-title">Every hour</div>
        <ul className="event-list">
          {HOURLY.map((h) => (
            <li key={h.id} className="event-row static">
              <span className="event-dot" style={{ background: '#50535e' }} />
              <span className="event-name">{h.name}</span>
              <span className="muted event-date">:{String(h.minute).padStart(2, '0')} past</span>
              <span className="num event-when">{when(nextHourly(h, now), now)}</span>
            </li>
          ))}
        </ul>
      </section>

      <div className="calendar-main">
        {picked && (
          <section className="panel">
            <div className="panel-title">
              {picked.event.name}
              <span className="num">{when(picked, now)}</span>
            </div>
            <p className="qnote event-note">{picked.event.note}</p>
            {related.length ? (
              <table className="table jtable">
                <thead>
                  <tr>
                    <th>Related item</th>
                    <th>Bid / Ask</th>
                    <th>Vol/h</th>
                    <th title="Median price during the event vs the 6 hours before, averaged over past occurrences">
                      Past move
                    </th>
                    <th title="Highest price during the event vs before">Past peak</th>
                    <th aria-label="Plan" />
                  </tr>
                </thead>
                <tbody>
                  {related.map((r) => {
                    const s = studies[r.product.id]
                    const plan = planFlip({
                      bid: r.product.bid,
                      ask: r.product.ask,
                      budget: settings.budget,
                      throughput: r.throughput,
                      share: settings.share,
                      targetHours: 4,
                      tax: settings.tax,
                    })
                    return (
                      <tr key={r.product.id}>
                        <td className="item-cell">
                          <button className="link" onClick={() => onOpenItem(r.product.id)}>
                            {r.product.name}
                          </button>
                        </td>
                        <td className="num">
                          {price(r.product.bid)} / {price(r.product.ask)}
                        </td>
                        <td className="num">{compact(r.throughput, 1)}</td>
                        <StudyCells s={s} />
                        <td>
                          <button
                            className="btn"
                            disabled={!plan.units}
                            title={`Log a ${compact(plan.units)}x buy order at ${price(plan.buyAt)} to the journal`}
                            onClick={() =>
                              onPlan({
                                itemId: r.product.id,
                                itemName: r.product.name,
                                qty: plan.units,
                                buyPrice: plan.buyAt,
                                note: `For ${picked.event.name}, ${formatDate(toSkyBlock(picked.start))}`,
                              })
                            }
                          >
                            Plan buy
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            ) : (
              <div className="empty">
                No bazaar items are tagged for this event. It can still move prices, check an item's history below.
              </div>
            )}
          </section>
        )}

        <section className="panel">
          <div className="panel-title">
            {selected ? `${selected.name} around past events` : 'Pick an item'}
            {itemStudies.span > 0 && <span className="muted">{duration(itemStudies.span)} of history</span>}
          </div>
          {!selected ? (
            <div className="empty">Select an item in the Terminal or Quant tab.</div>
          ) : itemStudies.loading ? (
            <div className="empty">Loading history…</div>
          ) : itemStudies.studies.length ? (
            <table className="table jtable">
              <thead>
                <tr>
                  <th>Event</th>
                  <th title="Occurrences with enough data around them">Seen</th>
                  <th>Avg move</th>
                  <th>Avg peak</th>
                  <th title="Share of occurrences that moved the same way as the average">Consistency</th>
                  <th title="Price just before vs a day earlier, averaged">Run-up</th>
                </tr>
              </thead>
              <tbody>
                {itemStudies.studies.map((s) => {
                  const runUps = s.impacts.map((i) => i.runUp).filter((x): x is number => x !== null)
                  const runUp = runUps.length ? runUps.reduce((a, b) => a + b, 0) / runUps.length : null
                  return (
                    <tr key={s.event.id}>
                      <td className="item-cell">
                        <span className="event-dot" style={{ background: s.event.color }} /> {s.event.name}
                      </td>
                      <td className="num">{s.n}×</td>
                      <td className={`num ${s.meanChange > 0 ? 'up' : s.meanChange < 0 ? 'down' : ''}`}>
                        {signed(s.meanChange)}
                      </td>
                      <td className="num">{signed(s.meanPeak)}</td>
                      <td className="num">{pct(s.consistency, 0)}</td>
                      <td className="num">{runUp === null ? '—' : signed(runUp)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          ) : (
            <div className="empty">Not enough history around any event yet.</div>
          )}
          <p className="qnote event-note">
            A SkyBlock year is 5 days 4 hours, so a week of history covers each yearly event once or twice and the
            30-day archive about six times. With one or two samples this is an anecdote, not a statistic.
          </p>
        </section>
      </div>
    </div>
  )
}

function StudyCells({ s }: { s: ReturnType<typeof useEventStudies>[string] | undefined }) {
  if (!s || s === 'loading')
    return (
      <>
        <td className="num muted">…</td>
        <td className="num muted">…</td>
      </>
    )
  if (s === 'error' || s.n === 0)
    return (
      <>
        <td className="num muted">—</td>
        <td className="num muted">—</td>
      </>
    )
  return (
    <>
      <td className={`num ${s.meanChange > 0 ? 'up' : s.meanChange < 0 ? 'down' : ''}`} title={`${s.n} occurrence(s)`}>
        {signed(s.meanChange)} <span className="muted">({s.n}×)</span>
      </td>
      <td className="num">{signed(s.meanPeak)}</td>
    </>
  )
}
