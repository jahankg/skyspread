import { render, screen, within } from '@testing-library/react'
import { OrderBook, cumulative } from './OrderBook'
import { level } from '../test/fixtures'

describe('cumulative', () => {
  it('sums amounts down the book', () => {
    expect(cumulative([level(1, 5), level(2, 10), level(3, 1)])).toEqual([5, 15, 16])
  })
})

test('puts the best ask right above the spread and the best bid right below', () => {
  render(<OrderBook bids={[level(100), level(99)]} asks={[level(110), level(111)]} />)
  const asks = within(screen.getByLabelText('Sell offers')).getAllByText(/^\d/)
  const bids = within(screen.getByLabelText('Buy orders')).getAllByText(/^\d/)
  expect(asks.filter((e) => e.className === 'down').map((e) => e.textContent)).toEqual(['111.0', '110.0'])
  expect(bids.filter((e) => e.className === 'up').map((e) => e.textContent)).toEqual(['100.0', '99.0'])
  expect(screen.getByText('Spread 10.0')).toBeInTheDocument()
  expect(screen.getByText('10.00%')).toBeInTheDocument()
})

test('handles an empty side', () => {
  render(<OrderBook bids={[]} asks={[level(5)]} />)
  expect(screen.getByText('No buy orders')).toBeInTheDocument()
  expect(screen.getByText('No spread')).toBeInTheDocument()
})
