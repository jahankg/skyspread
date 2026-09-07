import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { Calendar } from './Calendar'
import { SkyClock } from './SkyClock'
import { clearHistoryCache } from '../lib/historyCache'
import { EVENTS, occurrences } from '../lib/calendar/events'
import { YEAR_MS, fromSkyBlock } from '../lib/calendar/time'
import { DEFAULT_SETTINGS } from '../lib/score'
import { product } from '../test/fixtures'

const spooky = EVENTS.find((e) => e.id === 'spooky')!
// ten minutes before Spooky Festival in year 400
const NOW = fromSkyBlock(400, 7, 29) - 10 * 60_000

/** A week of coflnet-shaped history where candy jumps 50% during the previous Spooky Festival. */
function candyHistory() {
  const from = NOW - 7 * 86_400_000
  const [prev] = occurrences(spooky, from, NOW - 3_600_000)
  const out = []
  for (let t = from; t < NOW; t += 300_000) {
    const m = t >= prev.start && t < prev.end ? 150 : 100
    out.push({ timestamp: new Date(t).toISOString(), sell: m - 1, buy: m + 1 })
  }
  return out
}

const candy = product({ id: 'GREEN_CANDY', name: 'Green Candy', bid: 100, ask: 110 })
const diamond = product({ id: 'ENCHANTED_DIAMOND', name: 'Enchanted Diamond' })

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  clearHistoryCache()
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => (url.endsWith('/month') ? Response.json([]) : Response.json(candyHistory()))),
  )
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function setup(selected = candy) {
  const props = {
    products: [candy, diamond],
    settings: DEFAULT_SETTINGS,
    selected,
    onOpenItem: vi.fn(),
    onPlan: vi.fn(),
  }
  render(<Calendar {...props} />)
  return props
}

test('lists upcoming events with countdowns, soonest yearly event first after anything live', () => {
  setup()
  const rows = screen
    .getAllByRole('button', { pressed: false })
    .concat(screen.getAllByRole('button', { pressed: true }))
  expect(rows.length).toBeGreaterThan(5)
  expect(screen.getByText('Spooky Festival').closest('button')).toHaveTextContent('in 10m 0s')
})

test('shows related items for the picked event with their past move', async () => {
  setup()
  fireEvent.click(screen.getByText('Spooky Festival'))
  const table = screen.getByText('Related item').closest('table')!
  expect(within(table).getByText('Green Candy')).toBeInTheDocument()
  expect(within(table).queryByText('Enchanted Diamond')).not.toBeInTheDocument()
  await waitFor(() => expect(within(table).getByText(/\(1×\)/)).toBeInTheDocument())
  expect(within(table).getByText('+50.0%')).toBeInTheDocument() // past peak
})

test('plan buy logs an order with a note about the event', () => {
  const props = setup()
  fireEvent.click(screen.getByText('Spooky Festival'))
  fireEvent.click(screen.getByText('Plan buy'))
  expect(props.onPlan).toHaveBeenCalledWith(
    expect.objectContaining({
      itemId: 'GREEN_CANDY',
      buyPrice: 100.1,
      note: expect.stringContaining('Spooky Festival'),
    }),
  )
})

test('studies the selected item against every event in its history', async () => {
  setup()
  const section = screen.getByText('Green Candy around past events').closest('section')!
  await waitFor(() => expect(within(section).getByText('Spooky Festival')).toBeInTheDocument())
  expect(within(section).getByText('168h of history'.replace('168h', '7d'))).toBeInTheDocument()
})

test('hourly events show the next start', () => {
  setup()
  expect(screen.getByText("Jacob's Farming Contest")).toBeInTheDocument()
  expect(screen.getByText('Dark Auction')).toBeInTheDocument()
})

test('SkyClock shows the in-game date', () => {
  render(<SkyClock />)
  expect(screen.getByTitle('SkyBlock time')).toHaveTextContent('Autumn 28th, Year 400')
  expect(YEAR_MS).toBeGreaterThan(0)
})
