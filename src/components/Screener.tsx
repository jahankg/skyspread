import { useMemo, useState } from 'react'
import { compact, pct, price } from '../lib/format'
import {
  DEFAULT_FILTERS,
  FLAG_LABELS,
  screen,
  totalBeats,
  type ScoreSettings,
  type ScreenFilters,
  type SortKey,
} from '../lib/score'
import type { BeatLog } from '../lib/undercuts'
import type { Product } from '../lib/types'

/** Rendering all ~2k rows makes typing in the search box laggy, and nobody scrolls that far. */
const MAX_ROWS = 150

interface Props {
  products: Product[]
  settings: ScoreSettings
  /** recent median mid per item, for the pump guard */
  fair?: ReadonlyMap<string, number>
  /** live beat log, see useBeatLog */
  beats?: BeatLog
  selectedId: string | null
  onSelect: (id: string) => void
  watchlist: string[]
  onToggleWatch: (id: string) => void
}

const COLUMNS: { key: SortKey; label: string; title: string }[] = [
  { key: 'name', label: 'Item', title: 'Item name' },
  { key: 'margin', label: 'Margin', title: 'Profit per flip after tax, as % of buy price' },
  { key: 'throughput', label: 'Vol/h', title: 'Units per hour on the slower side of the book' },
  {
    key: 'beaten',
    label: 'Beaten/h',
    title:
      'How often per hour someone outbids the best buy order or undercuts the best sell offer, both sides added. ~ means estimated from the order book; it becomes a measured rate after watching the item for 10 minutes. Sorts least beaten first.',
  },
  {
    key: 'coinsPerHour',
    label: 'Coins/h',
    title: 'Expected profit per hour at your volume share and budget, after time lost to being beaten',
  },
  { key: 'score', label: 'Score', title: 'Coins/h adjusted for balance, competition and manipulation risk' },
]

export function Screener({ products, settings, fair, beats, selectedId, onSelect, watchlist, onToggleWatch }: Props) {
  const [filters, setFilters] = useState<ScreenFilters>(DEFAULT_FILTERS)
  const [sortBy, setSortBy] = useState<SortKey>('score')
  const [tab, setTab] = useState<'all' | 'watch'>('all')

  const rows = useMemo(() => {
    const pool = tab === 'watch' ? products.filter((p) => watchlist.includes(p.id)) : products
    const f = tab === 'watch' ? { ...filters, hideFlagged: false, minThroughput: 0, maxPrice: Infinity } : filters
    return screen(pool, settings, f, sortBy, fair, beats)
  }, [products, settings, filters, sortBy, tab, watchlist, fair, beats])

  const topScore = rows.reduce((m, r) => Math.max(m, r.score), 0)
  const set = <K extends keyof ScreenFilters>(k: K, v: ScreenFilters[K]) => setFilters((f) => ({ ...f, [k]: v }))

  return (
    <section className="panel screener">
      <div className="panel-title">
        <div className="btn-group">
          <button className={`btn ${tab === 'all' ? 'active' : ''}`} onClick={() => setTab('all')}>
            Screener
          </button>
          <button className={`btn ${tab === 'watch' ? 'active' : ''}`} onClick={() => setTab('watch')}>
            Watchlist {watchlist.length > 0 && <span className="muted">{watchlist.length}</span>}
          </button>
        </div>
        <span className="num">{rows.length}</span>
      </div>

      <div className="screener-filters">
        <input
          className="input"
          placeholder="Search items…"
          value={filters.query}
          onChange={(e) => set('query', e.target.value)}
          aria-label="Search items"
        />
        {tab === 'all' && (
          <div className="screener-filter-row">
            <label className="field">
              Min vol/h
              <input
                className="input num"
                type="number"
                min={0}
                value={filters.minThroughput || ''}
                placeholder="0"
                onChange={(e) => set('minThroughput', Number(e.target.value) || 0)}
              />
            </label>
            <label className="field">
              Max price
              <input
                className="input num"
                type="number"
                min={0}
                value={Number.isFinite(filters.maxPrice) ? filters.maxPrice : ''}
                placeholder="any"
                onChange={(e) => set('maxPrice', Number(e.target.value) || Infinity)}
              />
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={filters.hideFlagged}
                onChange={(e) => set('hideFlagged', e.target.checked)}
              />
              Hide risky
            </label>
          </div>
        )}
      </div>

      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th aria-label="Watch" />
              {COLUMNS.map((c) => (
                <th
                  key={c.key}
                  title={c.title}
                  className={sortBy === c.key ? 'sorted' : ''}
                  onClick={() => setSortBy(c.key)}
                  aria-sort={sortBy === c.key ? (c.key === 'name' ? 'ascending' : 'descending') : 'none'}
                >
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, MAX_ROWS).map((r) => {
              const p = r.product
              const watched = watchlist.includes(p.id)
              return (
                <tr
                  key={p.id}
                  className={p.id === selectedId ? 'selected' : ''}
                  onClick={() => onSelect(p.id)}
                  title={r.flags.map((f) => FLAG_LABELS[f]).join('\n') || undefined}
                >
                  <td>
                    <button
                      className={`star ${watched ? 'on' : ''}`}
                      aria-label={watched ? `Unwatch ${p.name}` : `Watch ${p.name}`}
                      onClick={(e) => {
                        e.stopPropagation()
                        onToggleWatch(p.id)
                      }}
                    >
                      {watched ? '★' : '☆'}
                    </button>
                  </td>
                  <td className="item-cell">
                    <div className="item-name">
                      <span className="item-name-text">{p.name}</span>
                      {r.flags.length > 0 && <span className="flag-dot" aria-label="has warnings" />}
                    </div>
                    <div className="item-sub num muted">
                      {price(p.bid)} / {price(p.ask)}
                    </div>
                  </td>
                  <td className={`num ${r.margin > 0 ? 'up' : 'down'}`}>{pct(r.margin, 1)}</td>
                  <td className="num">{compact(r.throughput, 1)}</td>
                  <td
                    className={`num ${r.beats.measured ? '' : 'muted'}`}
                    title={`Outbid ${r.beats.bid.toFixed(1)}/h, undercut ${r.beats.ask.toFixed(1)}/h, ${r.beats.measured ? 'measured' : 'estimated from the order book'}. ${
                      r.netFill
                        ? `Competitors put ${compact(r.beats.bidJump, 1)} / ${compact(r.beats.askJump, 1)} units an hour ahead of you, leaving ${compact(r.netFill.bid, 1)} / ${compact(r.netFill.ask, 1)} an hour for an order you never relist.`
                        : `Your orders stay on top about ${pct(r.onTop, 0)} of the time.`
                    }`}
                  >
                    {r.beats.measured ? '' : '~'}
                    {compact(totalBeats(r), 1)}
                  </td>
                  <td className="num">{compact(r.coinsPerHour, 1)}</td>
                  <td>
                    <div className="score-bar" title={compact(r.score, 1)}>
                      <span style={{ width: `${topScore > 0 ? (r.score / topScore) * 100 : 0}%` }} />
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {rows.length === 0 && (
          <div className="empty">
            {tab === 'watch' ? 'Star items in the screener to watch them here.' : 'Nothing matches these filters.'}
          </div>
        )}
      </div>
    </section>
  )
}
