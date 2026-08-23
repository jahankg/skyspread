import { useMemo } from 'react'
import { ErrorBoundary } from './components/ErrorBoundary'
import { FlipCalculator } from './components/FlipCalculator'
import { Header } from './components/Header'
import { ItemHeader } from './components/ItemHeader'
import { ItemStats } from './components/ItemStats'
import { OrderBook } from './components/OrderBook'
import { PriceChart } from './components/PriceChart'
import { Screener } from './components/Screener'
import { SettingsBar } from './components/SettingsBar'
import { useBazaar } from './hooks/useBazaar'
import { useLocalStorage } from './hooks/useLocalStorage'
import { DEFAULT_SETTINGS, scoreProduct, type ScoreSettings } from './lib/score'
import './styles.css'

export default function App() {
  const { data, error, nextAt } = useBazaar()
  const [selectedId, setSelectedId] = useLocalStorage<string | null>('skyspread:selected', 'ENCHANTED_DIAMOND')
  const [settings, setSettings] = useLocalStorage<ScoreSettings>('skyspread:settings', DEFAULT_SETTINGS)
  const [watchlist, setWatchlist] = useLocalStorage<string[]>('skyspread:watchlist', [])

  const products = data?.products ?? []

  const selected = useMemo(() => {
    const p = products.find((x) => x.id === selectedId)
    return p ? scoreProduct(p, settings) : null
  }, [products, selectedId, settings])

  const toggleWatch = (id: string) => setWatchlist((w) => (w.includes(id) ? w.filter((x) => x !== id) : [...w, id]))

  return (
    <div className="app">
      <Header updatedAt={data?.updatedAt ?? null} nextAt={nextAt} error={error}>
        <SettingsBar settings={settings} onChange={setSettings} />
      </Header>
      <main className="workspace">
        <Screener
          products={products}
          settings={settings}
          selectedId={selectedId}
          onSelect={setSelectedId}
          watchlist={watchlist}
          onToggleWatch={toggleWatch}
        />

        <section className="center">
          {selected ? <ItemHeader row={selected} /> : <div />}
          <ErrorBoundary
            resetKey={selectedId}
            fallback={(e, reset) => (
              <div className="empty">
                Chart crashed: {e.message}{' '}
                <button className="btn" onClick={reset}>
                  Retry
                </button>
              </div>
            )}
          >
            <PriceChart itemId={selectedId} bid={selected?.product.bid ?? 0} ask={selected?.product.ask ?? 0} />
          </ErrorBoundary>
          {selected && <ItemStats row={selected} />}
        </section>

        <aside className="panel side">
          <div className="panel-title">Order book</div>
          {selected ? (
            <OrderBook bids={selected.product.bids} asks={selected.product.asks} />
          ) : (
            <div className="empty">{data ? 'No item selected' : 'Loading…'}</div>
          )}
          {selected && (
            <>
              <div className="panel-title">Flip calculator</div>
              <FlipCalculator row={selected} settings={settings} />
            </>
          )}
        </aside>
      </main>
    </div>
  )
}
