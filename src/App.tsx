import { useMemo } from 'react'
import { AboutMenu } from './components/AboutMenu'
import { AlertsMenu, Toasts } from './components/Alerts'
import { ErrorBoundary } from './components/ErrorBoundary'
import { BuyoutCalculator } from './components/BuyoutCalculator'
import { FlipCalculator } from './components/FlipCalculator'
import { Header } from './components/Header'
import { Backtest } from './components/Backtest'
import { Calendar } from './components/Calendar'
import { Journal } from './components/Journal'
import { Quant } from './components/Quant'
import { ItemHeader } from './components/ItemHeader'
import { ItemStats } from './components/ItemStats'
import { OrderBook } from './components/OrderBook'
import { PriceChart } from './components/PriceChart'
import { Screener } from './components/Screener'
import { SettingsBar } from './components/SettingsBar'
import { useAlerts } from './hooks/useAlerts'
import { useFairValues } from './hooks/useFairValues'
import { useBazaar } from './hooks/useBazaar'
import { useBeatLog } from './hooks/useBeatLog'
import { useJournal } from './hooks/useJournal'
import { useLocalStorage } from './hooks/useLocalStorage'
import { statusByFlip } from './lib/alerts'
import { DEFAULT_SETTINGS, scoreProduct, type ScoreSettings } from './lib/score'
import { beatsPerHour } from './lib/undercuts'
import './styles.css'

const FAIR_VALUE_TOP = 25

type View = 'terminal' | 'quant' | 'calendar' | 'backtest' | 'journal'

const VIEWS: { id: View; label: string }[] = [
  { id: 'terminal', label: 'Terminal' },
  { id: 'quant', label: 'Quant' },
  { id: 'calendar', label: 'Calendar' },
  { id: 'backtest', label: 'Backtest' },
  { id: 'journal', label: 'Journal' },
]

export default function App() {
  const { data, error, nextAt } = useBazaar()
  const [selectedId, setSelectedId] = useLocalStorage<string | null>('skyspread:selected', 'ENCHANTED_DIAMOND')
  const [storedSettings, setSettings] = useLocalStorage<ScoreSettings>('skyspread:settings', DEFAULT_SETTINGS)
  // settings saved by an older version may be missing newer fields
  const settings = useMemo(() => ({ ...DEFAULT_SETTINGS, ...storedSettings }), [storedSettings])
  const [watchlist, setWatchlist] = useLocalStorage<string[]>('skyspread:watchlist', [])
  const [view, setView] = useLocalStorage<View>('skyspread:view', 'terminal')
  const [calc, setCalc] = useLocalStorage<'flip' | 'buyout'>('skyspread:calc', 'flip')
  const journal = useJournal()

  const products = data?.products ?? []
  const beatLog = useBeatLog(data)
  // the pump guard needs each item's recent history, so only fetch it for the
  // items that could end up near the top of the screener, plus the selected one
  const fairIds = useMemo(() => {
    const top = products
      .map((p) => scoreProduct(p, settings, undefined, beatsPerHour(beatLog[p.id])))
      .sort((a, b) => b.score - a.score)
      .slice(0, FAIR_VALUE_TOP)
      .map((r) => r.product.id)
    return selectedId && !top.includes(selectedId) ? [...top, selectedId] : top
  }, [products, settings, selectedId, beatLog])
  const fair = useFairValues(fairIds)

  const selected = useMemo(() => {
    const p = products.find((x) => x.id === selectedId)
    return p ? scoreProduct(p, settings, fair.get(p.id), beatsPerHour(beatLog[p.id])) : null
  }, [products, selectedId, settings, fair, beatLog])

  const alerts = useAlerts({ products, flips: journal.flips, watchlist, settings })
  const openItem = (id: string) => {
    setSelectedId(id)
    setView('terminal')
  }

  const toggleWatch = (id: string) => setWatchlist((w) => (w.includes(id) ? w.filter((x) => x !== id) : [...w, id]))

  return (
    <div className="app">
      <Header
        updatedAt={data?.updatedAt ?? null}
        nextAt={nextAt}
        error={error}
        actions={
          <>
            <AlertsMenu
              active={alerts.active}
              settings={alerts.alertSettings}
              onSettings={alerts.setAlertSettings}
              onDesktop={alerts.enableDesktop}
              onOpenItem={openItem}
            />
            <AboutMenu />
          </>
        }
      >
        <nav className="nav">
          {VIEWS.map((v) => (
            <button key={v.id} className={`btn ${view === v.id ? 'active' : ''}`} onClick={() => setView(v.id)}>
              {v.label}
            </button>
          ))}
        </nav>
        <SettingsBar settings={settings} onChange={setSettings} />
      </Header>
      {view === 'journal' ? (
        <Journal
          journal={journal}
          products={products}
          onOpenItem={openItem}
          status={statusByFlip(alerts.active)}
          tax={settings.tax}
        />
      ) : view === 'backtest' ? (
        <Backtest products={products} settings={settings} watchlist={watchlist} onOpenItem={openItem} />
      ) : view === 'calendar' ? (
        <Calendar
          products={products}
          settings={settings}
          selected={selected?.product ?? null}
          onOpenItem={openItem}
          onPlan={(order) => {
            journal.add({ ...order, tax: settings.tax })
            setView('journal')
          }}
        />
      ) : view === 'quant' ? (
        <main className="workspace quant-layout">
          <Screener
            products={products}
            settings={settings}
            fair={fair}
            beats={beatLog}
            selectedId={selectedId}
            onSelect={setSelectedId}
            watchlist={watchlist}
            onToggleWatch={toggleWatch}
          />
          <section className="center quant-center">
            {selected ? (
              <>
                <ItemHeader row={selected} />
                <Quant key={selected.product.id} row={selected} settings={settings} />
              </>
            ) : (
              <div className="empty">{data ? 'Pick an item from the screener' : 'Loading…'}</div>
            )}
          </section>
        </main>
      ) : (
        <main className="workspace">
          <Screener
            products={products}
            settings={settings}
            fair={fair}
            beats={beatLog}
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
                <div className="panel-title">
                  <div className="btn-group" role="group" aria-label="Calculator">
                    <button className={`btn ${calc === 'flip' ? 'active' : ''}`} onClick={() => setCalc('flip')}>
                      Flip
                    </button>
                    <button
                      className={`btn ${calc === 'buyout' ? 'active' : ''}`}
                      onClick={() => setCalc('buyout')}
                      title="Buy up the cheap sell offers and relist higher"
                    >
                      Buyout
                    </button>
                  </div>
                </div>
                {calc === 'buyout' ? (
                  <BuyoutCalculator
                    key={selected.product.id}
                    row={selected}
                    settings={settings}
                    fair={fair.get(selected.product.id)}
                  />
                ) : (
                  <FlipCalculator
                    row={selected}
                    settings={settings}
                    onLog={({ qty, buyPrice }) =>
                      journal.add({
                        itemId: selected.product.id,
                        itemName: selected.product.name,
                        qty,
                        buyPrice,
                        tax: settings.tax,
                      })
                    }
                  />
                )}
              </>
            )}
          </aside>
        </main>
      )}
      <Toasts toasts={alerts.toasts} onDismiss={alerts.dismiss} onOpenItem={openItem} />
    </div>
  )
}
