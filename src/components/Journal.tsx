import { useMemo, useRef, useState } from 'react'
import { AddFlipForm } from './AddFlipForm'
import { ChatLogPanel } from './ChatLogPanel'
import { useChatLog } from '../hooks/useChatLog'
import { ChartCredit } from './ChartCredit'
import { EquityChart } from './EquityChart'
import { compact, duration, pct, price } from '../lib/format'
import { orderPrices } from '../lib/flip'
import {
  byItem,
  capitalInUse,
  equityCurve,
  parseJournal,
  realizedProfit,
  summarize,
  toCSV,
  unrealizedProfit,
  type Flip,
} from '../lib/journal'
import type { Journal as JournalApi } from '../hooks/useJournal'
import type { Product } from '../lib/types'

interface Props {
  journal: JournalApi
  products: Product[]
  onOpenItem: (id: string) => void
  /** optional status per flip id, e.g. "outbid", filled in by the alerts system */
  status?: Record<string, string>
  tax?: number
}

function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = Object.assign(document.createElement('a'), { href: url, download: name })
  a.click()
  URL.revokeObjectURL(url)
}

const signClass = (n: number) => (n > 0 ? 'up' : n < 0 ? 'down' : '')

export function Journal({ journal, products, onOpenItem, status = {}, tax = 0.0125 }: Props) {
  const { flips } = journal
  const byId = useMemo(() => new Map(products.map((p) => [p.id, p])), [products])
  const open = flips.filter((f) => f.phase !== 'closed')
  const closed = flips.filter((f) => f.phase === 'closed').sort((a, b) => b.closedAt! - a.closedAt!)
  const summary = useMemo(() => summarize(flips), [flips])
  const curve = useMemo(() => equityCurve(flips), [flips])
  const items = useMemo(() => byItem(flips), [flips])
  const unrealized = open.reduce((s, f) => s + unrealizedProfit(f, byId.get(f.itemId)), 0)
  const [importErr, setImportErr] = useState<string | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const chat = useChatLog({ flips, replaceAll: journal.replaceAll, products, tax })

  const onImport = async (file: File) => {
    try {
      journal.importFlips(parseJournal(await file.text()))
      setImportErr(null)
    } catch (e) {
      setImportErr((e as Error).message)
    }
  }

  const cards: [string, string, string?][] = [
    ['Realized P&L', compact(summary.realized), signClass(summary.realized)],
    ['Unrealized (at bid)', compact(unrealized), signClass(unrealized)],
    // under an hour of history, coins/hour is just noise (one quick flip reads as hundreds of millions)
    ['Coins / hour', summary.spanHours >= 1 ? compact(summary.perHour) : '—', signClass(summary.perHour)],
    ['ROI', pct(summary.roi)],
    ['Win rate', summary.closed ? pct(summary.winRate, 0) : '—'],
    ['Avg hold', summary.closed ? duration(summary.avgHoldHours) : '—'],
    ['Capital in use', compact(capitalInUse(flips))],
    ['Flips', `${summary.closed} closed · ${summary.open} open`],
  ]

  return (
    <div className="journal">
      <div className="journal-cards">
        {cards.map(([label, value, cls]) => (
          <div key={label} className="card">
            <span className="muted">{label}</span>
            <span className={`num card-value ${cls ?? ''}`}>{value}</span>
          </div>
        ))}
      </div>

      <ChatLogPanel
        watching={chat.watching}
        activity={chat.activity}
        onWatch={chat.watch}
        onStop={chat.stop}
        onImport={chat.importFile}
      />

      <section className="panel">
        <div className="panel-title">
          Equity curve
          <ChartCredit />
        </div>
        <EquityChart points={curve} />
      </section>

      <section className="panel">
        <div className="panel-title">
          Open positions
          <span className="num">{open.length}</span>
        </div>
        <AddFlipForm products={products} onAdd={journal.add} />
        {open.length ? (
          <table className="table jtable">
            <thead>
              <tr>
                <th>Item</th>
                <th>Phase</th>
                <th>Qty</th>
                <th>Your price</th>
                <th>Best</th>
                <th>Unrealized</th>
                <th>Next price</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {open.map((f) => (
                <PositionRow
                  // remount when the live price or phase changes so "next price" resets to a fresh suggestion
                  key={`${f.id}:${f.phase}:${f.buyPrice}:${f.sellPrice}`}
                  flip={f}
                  product={byId.get(f.itemId)}
                  status={status[f.id]}
                  journal={journal}
                  onOpenItem={onOpenItem}
                />
              ))}
            </tbody>
          </table>
        ) : (
          <div className="empty">No open flips. Log one from the flip calculator or the form above.</div>
        )}
      </section>

      <div className="journal-split">
        <section className="panel">
          <div className="panel-title">History</div>
          {closed.length ? (
            <table className="table jtable">
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Qty</th>
                  <th>Buy</th>
                  <th>Sell</th>
                  <th>Profit</th>
                  <th>Held</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {closed.map((f) => {
                  const profit = realizedProfit(f)
                  return (
                    <tr key={f.id}>
                      <td className="item-cell">{f.itemName}</td>
                      <td className="num">{f.qty.toLocaleString('en-US')}</td>
                      <td className="num">{price(f.buyPrice)}</td>
                      <td className="num">{price(f.sellPrice!)}</td>
                      <td className={`num ${signClass(profit)}`}>{compact(profit)}</td>
                      <td className="num">{duration((f.closedAt! - f.openedAt) / 3_600_000)}</td>
                      <td>
                        <button
                          className="btn"
                          aria-label={`Delete ${f.itemName} flip`}
                          onClick={() => journal.remove(f.id)}
                        >
                          ✕
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          ) : (
            <div className="empty">Nothing closed yet.</div>
          )}
        </section>

        <section className="panel">
          <div className="panel-title">By item</div>
          {items.length ? (
            <table className="table jtable">
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Flips</th>
                  <th>Profit</th>
                  <th>ROI</th>
                </tr>
              </thead>
              <tbody>
                {items.map((r) => (
                  <tr key={r.itemId} onClick={() => onOpenItem(r.itemId)}>
                    <td className="item-cell">{r.itemName}</td>
                    <td className="num">{r.flips}</td>
                    <td className={`num ${signClass(r.profit)}`}>{compact(r.profit)}</td>
                    <td className="num">{pct(r.roi, 1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="empty">—</div>
          )}
          <div className="journal-io">
            <button className="btn" onClick={() => download('skyspread-journal.csv', toCSV(flips), 'text/csv')}>
              Export CSV
            </button>
            <button
              className="btn"
              onClick={() => download('skyspread-journal.json', JSON.stringify(flips, null, 2), 'application/json')}
            >
              Export JSON
            </button>
            <button className="btn" onClick={() => fileInput.current?.click()}>
              Import JSON
            </button>
            <input
              ref={fileInput}
              type="file"
              accept="application/json,.json"
              hidden
              aria-label="Import file"
              onChange={(e) => e.target.files?.[0] && onImport(e.target.files[0])}
            />
            {importErr && <span className="form-error">{importErr}</span>}
          </div>
        </section>
      </div>
    </div>
  )
}

function PositionRow({
  flip: f,
  product: p,
  status,
  journal,
  onOpenItem,
}: {
  flip: Flip
  product: Product | undefined
  status?: string
  journal: JournalApi
  onOpenItem: (id: string) => void
}) {
  const live = p ? orderPrices(p.bid, p.ask) : null
  // a selling flip can have no listing yet when it came from the chat log
  const yours = f.phase === 'buying' ? f.buyPrice : f.sellPrice
  const best = f.phase === 'buying' ? p?.bid : p?.ask
  // buying: next step is listing it, so suggest the current undercut ask. selling: you sold at your listing.
  const suggested = f.phase === 'buying' || f.sellPrice === null ? (live?.sellAt ?? f.buyPrice) : f.sellPrice
  const [next, setNext] = useState(suggested.toFixed(1))
  const n = Number(next)
  const unreal = unrealizedProfit(f, p)

  const relistTo = live ? (f.phase === 'buying' ? live.buyAt : live.sellAt) : null

  return (
    <tr>
      <td className="item-cell">
        <button className="link" onClick={() => onOpenItem(f.itemId)}>
          {f.itemName}
        </button>
        {status && <span className="chip warn">{status}</span>}
        {f.note && <div className="flip-note muted">{f.note}</div>}
      </td>
      <td>
        <span className={`chip ${f.phase}`}>{f.phase}</span>
      </td>
      <td className="num">{f.qty.toLocaleString('en-US')}</td>
      <td className="num">{yours === null ? 'not listed' : price(yours)}</td>
      <td className="num">{best ? price(best) : '—'}</td>
      <td className={`num ${signClass(unreal)}`}>{f.phase === 'selling' ? compact(unreal) : '—'}</td>
      <td>
        <input
          className="input num next-price"
          value={next}
          onChange={(e) => setNext(e.target.value)}
          aria-label={`Next price for ${f.itemName}`}
        />
      </td>
      <td className="row-actions">
        {f.phase === 'buying' ? (
          <button
            className="btn"
            disabled={!(n > 0)}
            onClick={() => journal.markBought(f.id, n)}
            title="Buy order filled, listed at next price"
          >
            Filled
          </button>
        ) : (
          <button className="btn" disabled={!(n > 0)} onClick={() => journal.close(f.id, n)} title="Sold at next price">
            Sold
          </button>
        )}
        {relistTo !== null && relistTo !== yours && (
          <button
            className="btn"
            onClick={() => journal.relist(f.id, relistTo)}
            title={`Move your order to ${price(relistTo)}`}
          >
            Relist
          </button>
        )}
        <button className="btn" aria-label={`Delete ${f.itemName} flip`} onClick={() => journal.remove(f.id)}>
          ✕
        </button>
      </td>
    </tr>
  )
}
