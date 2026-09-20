import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { PriceChart } from './PriceChart'
import { fromSkyBlock } from '../lib/calendar/time'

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

test('event mode is a three-way toggle, all by default', () => {
  render(<PriceChart itemId={null} bid={0} ask={0} />)
  const group = screen.getByRole('group', { name: 'Calendar events' })
  expect(within(group).getByText('All')).toHaveClass('active')
  fireEvent.click(within(group).getByText('This item'))
  expect(within(group).getByText('This item')).toHaveClass('active')
  expect(localStorage.getItem('skyspread:chart-events')).toBe('"item"')
})

describe('event bands', () => {
  // a sample every 2 hours across one whole SkyBlock year, so every event is in view
  const yearStart = fromSkyBlock(527, 0, 1)
  const year = Array.from({ length: 64 }, (_, i) => ({
    timestamp: new Date(yearStart + i * 7_200_000).toISOString().slice(0, 19),
    buy: 120,
    sell: 100,
  }))
  const shownEvents = (c: HTMLElement) =>
    [...c.querySelectorAll<HTMLElement>('.event-band')].map((b) => b.dataset.event)

  beforeEach(() => {
    localStorage.clear()
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(year)))
  })

  it('shades every yearly event behind the chart in all mode', async () => {
    const { container } = render(<PriceChart itemId="RED_GIFT" bid={100} ask={120} />)
    await waitFor(() => expect(shownEvents(container)).toContain('jerry'))
    expect(shownEvents(container)).toContain('spooky')
    const label = within(container.querySelector<HTMLElement>('[data-event="jerry"]')!).getByText('Jerry')
    expect(label).toBeInTheDocument()
  })

  it('narrows to related events and hides them when off', async () => {
    const { container } = render(<PriceChart itemId="RED_GIFT" bid={100} ask={120} />)
    await waitFor(() => expect(shownEvents(container).length).toBeGreaterThan(1))
    const group = screen.getByRole('group', { name: 'Calendar events' })
    fireEvent.click(within(group).getByText('This item'))
    await waitFor(() => expect(shownEvents(container)).toEqual(['jerry']))
    fireEvent.click(within(group).getByText('Off'))
    await waitFor(() => expect(shownEvents(container)).toEqual([]))
  })

  it('says which event is next', async () => {
    render(<PriceChart itemId="RED_GIFT" bid={100} ask={120} />)
    expect(await screen.findByText(/^Next:/)).toBeInTheDocument()
  })
})
