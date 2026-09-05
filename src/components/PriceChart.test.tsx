import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { PriceChart } from './PriceChart'

const sample = [
  { timestamp: '2026-08-17T19:00:00', buy: 120, sell: 100, maxBuy: 120, minBuy: 120, maxSell: 100, minSell: 100 },
  { timestamp: '2026-08-17T19:20:00', buy: 130, sell: 110, maxBuy: 130, minBuy: 130, maxSell: 110, minSell: 110 },
]

afterEach(() => vi.unstubAllGlobals())

test('asks you to pick an item when nothing is selected', () => {
  render(<PriceChart itemId={null} bid={0} ask={0} />)
  expect(screen.getByText(/Pick an item/)).toBeInTheDocument()
})

test('shows the latest candle in the legend', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(sample)))
  render(<PriceChart itemId="A" bid={110} ask={130} />)
  // default side is mid: (110 + 130) / 2
  await waitFor(() => expect(screen.getByTestId('legend')).toHaveTextContent('C 120.0'))
})

test('labels where the history came from', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(Response.json(sample, { headers: { 'x-history-source': 'recorder' } })),
  )
  render(<PriceChart itemId="A" bid={110} ask={130} />)
  expect(await screen.findByText('SkySpread recorder')).toBeInTheDocument()
})

test('switching to bid redraws from bid prices', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(sample)))
  render(<PriceChart itemId="A" bid={110} ask={130} />)
  await screen.findByTestId('legend')
  fireEvent.click(screen.getByRole('button', { name: 'Bid' }))
  expect(screen.getByTestId('legend')).toHaveTextContent('C 110.0')
})

test('timeframe buttons change the requested range', async () => {
  const f = vi.fn().mockImplementation(async () => Response.json(sample))
  vi.stubGlobal('fetch', f)
  render(<PriceChart itemId="A" bid={1} ask={2} />)
  fireEvent.click(screen.getByRole('button', { name: '1W' }))
  await waitFor(() => expect(f).toHaveBeenCalledWith('/api/history/A/week', expect.anything()))
})

test('shows an error when history fails', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 502 })))
  render(<PriceChart itemId="A" bid={1} ask={2} />)
  expect(await screen.findByText(/Couldn't load history/)).toBeInTheDocument()
})

test('event marker mode is a three-way toggle', () => {
  render(<PriceChart itemId={null} bid={0} ask={0} />)
  const group = screen.getByRole('group', { name: 'Calendar events' })
  expect(within(group).getByText('Item events')).toHaveClass('active')
  fireEvent.click(within(group).getByText('All events'))
  expect(within(group).getByText('All events')).toHaveClass('active')
  expect(localStorage.getItem('skyspread:chart-events')).toBe('"all"')
})

test('credits TradingView with a link instead of the logo', () => {
  render(<PriceChart itemId={null} bid={0} ask={0} />)
  expect(screen.getByRole('link', { name: /TradingView/ })).toHaveAttribute('href', 'https://www.tradingview.com/')
})
