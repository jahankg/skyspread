import { Header } from './components/Header'
import { Screener } from './components/Screener'
import { SettingsBar } from './components/SettingsBar'
import { useBazaar } from './hooks/useBazaar'
import { useLocalStorage } from './hooks/useLocalStorage'
import { DEFAULT_SETTINGS, type ScoreSettings } from './lib/score'
import './styles.css'

export default function App() {
  const { data, error, nextAt } = useBazaar()
  const [selectedId, setSelectedId] = useLocalStorage<string | null>('skyspread:selected', 'ENCHANTED_DIAMOND')
  const [settings, setSettings] = useLocalStorage<ScoreSettings>('skyspread:settings', DEFAULT_SETTINGS)
  const [watchlist, setWatchlist] = useLocalStorage<string[]>('skyspread:watchlist', [])

  const products = data?.products ?? []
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
      </main>
    </div>
  )
}
