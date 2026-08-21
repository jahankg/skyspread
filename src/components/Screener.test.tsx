import { fireEvent, render, screen, within } from '@testing-library/react'
import { Screener } from './Screener'
import { DEFAULT_SETTINGS } from '../lib/score'
import { product } from '../test/fixtures'

const items = [
  product({ id: 'APPLE', name: 'Apple', bid: 100, ask: 130 }),
  product({ id: 'BANANA', name: 'Banana', bid: 100, ask: 110 }),
  product({ id: 'DEAD', name: 'Dead Item', bid: 0, bids: [] }),
]

function setup(overrides: Partial<React.ComponentProps<typeof Screener>> = {}) {
  const props = {
    products: items,
    settings: DEFAULT_SETTINGS,
    selectedId: null,
    onSelect: vi.fn(),
    watchlist: [],
    onToggleWatch: vi.fn(),
    ...overrides,
  }
  render(<Screener {...props} />)
  return props
}

const rowNames = () =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map((r) => within(r).getAllByRole('cell')[1].querySelector('.item-name')!.textContent)

test('lists healthy items best first', () => {
  setup()
  expect(rowNames()).toEqual(['Apple', 'Banana'])
})

test('shows risky items when the filter is off', () => {
  setup()
  fireEvent.click(screen.getByLabelText('Hide risky'))
  expect(rowNames()).toContain('Dead Item')
})

test('search narrows the list', () => {
  setup()
  fireEvent.change(screen.getByLabelText('Search items'), { target: { value: 'ban' } })
  expect(rowNames()).toEqual(['Banana'])
})

test('clicking a header re-sorts', () => {
  setup()
  fireEvent.click(screen.getByText('Item'))
  expect(rowNames()).toEqual(['Apple', 'Banana'])
  expect(screen.getByText('Item')).toHaveAttribute('aria-sort', 'ascending')
})

test('clicking a row selects it, clicking the star does not', () => {
  const props = setup()
  fireEvent.click(screen.getByText('Banana'))
  expect(props.onSelect).toHaveBeenCalledWith('BANANA')

  fireEvent.click(screen.getByLabelText('Watch Apple'))
  expect(props.onToggleWatch).toHaveBeenCalledWith('APPLE')
  expect(props.onSelect).toHaveBeenCalledTimes(1)
})

test('watchlist tab only shows starred items', () => {
  setup({ watchlist: ['DEAD'] })
  fireEvent.click(screen.getByRole('button', { name: /Watchlist/ }))
  expect(rowNames()).toEqual(['Dead Item'])
})

test('empty watchlist has a hint', () => {
  setup()
  fireEvent.click(screen.getByRole('button', { name: /Watchlist/ }))
  expect(screen.getByText(/Star items/)).toBeInTheDocument()
})
