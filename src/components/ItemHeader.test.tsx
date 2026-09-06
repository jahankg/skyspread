import { render, screen } from '@testing-library/react'
import { ItemHeader } from './ItemHeader'
import { ItemStats } from './ItemStats'
import { DEFAULT_SETTINGS, scoreProduct } from '../lib/score'
import { product } from '../test/fixtures'

describe('ItemHeader', () => {
  it('shows name, mid price and bid/ask', () => {
    render(<ItemHeader row={scoreProduct(product({ name: 'Ench Diamond', bid: 100, ask: 120 }))} />)
    expect(screen.getByRole('heading', { name: 'Ench Diamond' })).toBeInTheDocument()
    expect(screen.getByText('110.0')).toBeInTheDocument()
    expect(screen.getByText('100.0')).toHaveClass('up')
    expect(screen.getByText('120.0')).toHaveClass('down')
  })

  it('lists flags with explanations', () => {
    render(<ItemHeader row={scoreProduct(product({ instaBuysWeek: 10, instaSellsWeek: 10 }))} />)
    expect(screen.getByText('thin')).toHaveAttribute('title', expect.stringMatching(/units\/hr/))
  })
})

describe('ItemStats', () => {
  it('shows hourly flow on each side', () => {
    render(<ItemStats row={scoreProduct(product({ instaBuysWeek: 168_000, instaSellsWeek: 336_000 }))} />)
    expect(screen.getByText('Insta-buys/h').nextSibling).toHaveTextContent('1k')
    expect(screen.getByText('Insta-sells/h').nextSibling).toHaveTextContent('2k')
    expect(screen.getByText('Balance').nextSibling).toHaveTextContent('50%')
  })
})

test('explains how far a pumped item is from its median', () => {
  render(<ItemHeader row={scoreProduct(product({ bid: 100, ask: 120 }), DEFAULT_SETTINGS, 55)} />)
  expect(screen.getByText('pumped')).toHaveAttribute('title', expect.stringContaining('+100% vs 24h median'))
})
