import { fireEvent, render, screen } from '@testing-library/react'
import { BuyoutCalculator } from './BuyoutCalculator'
import { DEFAULT_SETTINGS, scoreProduct } from '../lib/score'
import { product } from '../test/fixtures'

const lv = (pricePerUnit: number, amount: number) => ({ pricePerUnit, amount, orders: 1 })

// 10 units cheap, then a gap up to 150; 100 insta-buys an hour
const item = product({
  bid: 95,
  ask: 100,
  asks: [lv(100, 2), lv(101, 3), lv(102, 5), lv(150, 10)],
  bids: [lv(95, 4), lv(90, 6), lv(80, 100)],
  askDepth: 20,
  instaBuysWeek: 100 * 168,
})
const settings = { ...DEFAULT_SETTINGS, budget: 1013 }

function setup(fair?: number) {
  const row = scoreProduct(item, settings, undefined, { bid: 0, ask: 0, bidJump: 0, askJump: 0 })
  render(<BuyoutCalculator row={row} settings={settings} fair={fair} />)
}

test('starts by buying what the budget covers and relisting under the next offer', () => {
  setup()
  expect(screen.getByTestId('buyout-units')).toHaveTextContent('10')
  expect(screen.getByLabelText('Relist price')).toHaveValue('149.9')
  expect(screen.getByTestId('buyout-profit').textContent).toMatch(/^[0-9.]+/)
  // dumping 10 units into 95/90 bids loses money
  expect(screen.getByTestId('buyout-dump')).toHaveClass('down')
})

test('the slider changes how far up it buys', () => {
  setup()
  fireEvent.change(screen.getByLabelText('Levels to buy'), { target: { value: '1' } })
  expect(screen.getByTestId('buyout-units')).toHaveTextContent('2')
  expect(screen.getByLabelText('Relist price')).toHaveValue('100.9')
})

test('a custom relist price sticks until you reset it', () => {
  setup()
  fireEvent.change(screen.getByLabelText('Relist price'), { target: { value: '90' } })
  expect(screen.getByText(/loses money after tax/)).toBeInTheDocument()
  fireEvent.click(screen.getByText(/Use 149.9/))
  expect(screen.getByLabelText('Relist price')).toHaveValue('149.9')
})

test('warns when the relist is well above the 24h median', () => {
  setup(100)
  expect(screen.getByText(/above the 24h median/)).toBeInTheDocument()
})

test('says so when nobody is selling', () => {
  const row = scoreProduct(product({ ask: 0, asks: [] }), settings)
  render(<BuyoutCalculator row={row} settings={settings} />)
  expect(screen.getByText(/Nobody is selling/)).toBeInTheDocument()
})
