import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { Backtest } from './Backtest'
import { clearHistoryCache } from '../lib/historyCache'
import { DEFAULT_SETTINGS } from '../lib/score'
import { product } from '../test/fixtures'

/** A week of 2-hour bars, steady at 100/120, so every strategy has something to trade. */
function week() {
  const start = Date.UTC(2026, 7, 10)
  return Array.from({ length: 84 }, (_, i) => ({
    timestamp: new Date(start + i * 7_200_000).toISOString(),
    sell: 100,
    buy: 120,
    buyMovingWeek: 168_000,
    sellMovingWeek: 168_000,
  }))
}

beforeEach(() => {
  clearHistoryCache()
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => (url.endsWith('/month') ? Response.json([]) : Response.json(week()))),
  )
})
afterEach(() => vi.unstubAllGlobals())

const products = [product({ id: 'A', name: 'Apple' }), product({ id: 'B', name: 'Banana' })]

test('loads history on demand and compares every strategy', async () => {
  render(<Backtest products={products} settings={DEFAULT_SETTINGS} watchlist={[]} onOpenItem={vi.fn()} />)
  expect(screen.queryByText('Cumulative P&L')).not.toBeInTheDocument()
  fireEvent.click(screen.getByText('Run backtest'))
  await waitFor(() => expect(screen.getByText('Cumulative P&L')).toBeInTheDocument())
  expect(screen.getByText(/2 items · 6\.9 days of history/)).toBeInTheDocument()

  const table = screen.getByText('Strategy').closest('table')!
  for (const name of ['Screener', 'Screener, no pump guard', 'Biggest margin', 'Random']) {
    expect(within(table).getByText(name)).toBeInTheDocument()
  }
})

test('switching strategy shows its flips', async () => {
  render(<Backtest products={products} settings={DEFAULT_SETTINGS} watchlist={[]} onOpenItem={vi.fn()} />)
  fireEvent.click(screen.getByText('Run backtest'))
  await screen.findByText('Cumulative P&L')
  const table = screen.getByText('Strategy').closest('table')!
  fireEvent.click(within(table).getByText('Random'))
  expect(screen.getByText(/Random: flips/)).toBeInTheDocument()
  expect(screen.getAllByText('sold').length).toBeGreaterThan(0)
})

test('P&L can be shown as a share of capital', async () => {
  const settings = { ...DEFAULT_SETTINGS, budget: 1_000_000 }
  const { container } = render(<Backtest products={products} settings={settings} watchlist={[]} onOpenItem={vi.fn()} />)
  fireEvent.click(screen.getByText('Run backtest'))
  await screen.findByText('Cumulative P&L')
  const endLabels = () => [...container.querySelectorAll('.end-label')].map((t) => t.textContent ?? '')
  expect(endLabels().some((t) => t.endsWith('%'))).toBe(false)
  fireEvent.click(screen.getByText('% of capital'))
  expect(endLabels()).toHaveLength(4)
  expect(endLabels().every((t) => t.endsWith('%'))).toBe(true)
})
