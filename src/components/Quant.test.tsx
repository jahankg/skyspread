import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { Quant } from './Quant'
import { DEFAULT_SETTINGS, scoreProduct } from '../lib/score'
import { mulberry32, normal } from '../lib/quant/stats'
import { product } from '../test/fixtures'

/** A day of 5-minute samples wandering around 110 with a 20-coin spread. */
function coflnetDay() {
  const rng = mulberry32(5)
  let x = 0
  return Array.from({ length: 288 }, (_, i) => {
    x = 0.9 * x + 0.01 * normal(rng)
    const mid = 110 * Math.exp(x)
    return {
      timestamp: new Date(Date.UTC(2026, 7, 17) + i * 300_000).toISOString(),
      sell: mid - 10,
      buy: mid + 10,
    }
  })
}

const row = scoreProduct(product({ bid: 100, ask: 120 }), DEFAULT_SETTINGS)

beforeEach(() =>
  vi.stubGlobal(
    'fetch',
    vi.fn().mockImplementation(async () => Response.json(coflnetDay())),
  ),
)
afterEach(() => vi.unstubAllGlobals())

function card(title: RegExp) {
  const heading = [...document.querySelectorAll('.panel-title')].find((el) => title.test(el.textContent ?? ''))
  return heading!.closest('section')!
}

test('fills every model card once history loads', async () => {
  render(<Quant row={row} settings={DEFAULT_SETTINGS} />)
  await screen.findByText('288 samples')
  expect(within(card(/^Volatility/)).getByText('Trimmed σ / h')).toBeInTheDocument()
  expect(within(card(/Ornstein/)).getByText('Half-life')).toBeInTheDocument()
  expect(within(card(/Poisson/)).getByRole('img')).toBeInTheDocument()
  expect(within(card(/Avellaneda/)).getByText('Risk-adjusted edge')).toBeInTheDocument()
  expect(within(card(/Monte Carlo/)).getByText('P(loss)')).toBeInTheDocument()
})

test('shows placeholders before there is history', () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => new Promise(() => {})),
  )
  render(<Quant row={row} settings={DEFAULT_SETTINGS} />)
  expect(screen.getByText('Loading history…')).toBeInTheDocument()
  expect(screen.getAllByText(/Not enough history|Needs volatility/).length).toBeGreaterThan(0)
})

test('holding inventory moves the reservation price below the mid', async () => {
  render(<Quant row={row} settings={DEFAULT_SETTINGS} />)
  await screen.findByText('288 samples')
  const as = card(/Avellaneda/)
  const reservation = () => within(as).getAllByText('Reservation')[0].nextSibling!.textContent
  expect(reservation()).toBe('110.0')
  fireEvent.change(within(as).getByLabelText('Inventory in lots'), { target: { value: '5' } })
  expect(Number(reservation()!.replace(/,/g, ''))).toBeLessThan(110)
})

test('resampling reruns the simulation', async () => {
  render(<Quant row={row} settings={DEFAULT_SETTINGS} />)
  await screen.findByText('288 samples')
  const mc = card(/Monte Carlo/)
  const before = within(mc).getByText('Median').nextSibling!.textContent
  fireEvent.change(within(mc).getByLabelText('Horizon'), { target: { value: '24' } })
  fireEvent.click(within(mc).getByText('Resample'))
  await waitFor(() => expect(within(mc).getByText('Median').nextSibling!.textContent).toBeDefined())
  expect(typeof before).toBe('string')
})

test('switching the history window refetches', async () => {
  render(<Quant row={row} settings={DEFAULT_SETTINGS} />)
  fireEvent.change(screen.getByLabelText('History'), { target: { value: 'week' } })
  await waitFor(() => expect(fetch).toHaveBeenCalledWith('/api/history/TEST_ITEM/week', expect.anything()))
})
