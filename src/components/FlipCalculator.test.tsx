import { act, fireEvent, render, screen } from '@testing-library/react'
import { FlipCalculator } from './FlipCalculator'
import { DEFAULT_SETTINGS, scoreProduct } from '../lib/score'
import { product } from '../test/fixtures'

// throughput is 1000/h and share is 10%, so volume allows 100 units per hour
const row = scoreProduct(product({ bid: 100, ask: 120 }))

test('shows undercut prices', () => {
  render(<FlipCalculator row={row} settings={DEFAULT_SETTINGS} />)
  expect(screen.getByText('100.1')).toBeInTheDocument()
  expect(screen.getByText('119.9')).toBeInTheDocument()
})

test('sizes by volume and horizon', () => {
  render(<FlipCalculator row={row} settings={DEFAULT_SETTINGS} />)
  expect(screen.getByTestId('qty')).toHaveTextContent('100')
  fireEvent.change(screen.getByLabelText('Fill within'), { target: { value: '4' } })
  expect(screen.getByTestId('qty')).toHaveTextContent('400')
})

test('sizes by budget', () => {
  render(<FlipCalculator row={row} settings={DEFAULT_SETTINGS} />)
  fireEvent.change(screen.getByLabelText('Flip budget'), { target: { value: '2k' } })
  expect(screen.getByTestId('qty')).toHaveTextContent('19')
})

test('copies the price without separators', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined)
  Object.assign(navigator, { clipboard: { writeText } })
  render(<FlipCalculator row={scoreProduct(product({ bid: 1279, ask: 1418.8 }))} settings={DEFAULT_SETTINGS} />)
  await act(async () => fireEvent.click(screen.getByText('Buy order').closest('button')!))
  expect(writeText).toHaveBeenCalledWith('1279.1')
  expect(screen.getByText('Copied')).toBeInTheDocument()
})

test('warns when the flip loses money', () => {
  render(<FlipCalculator row={scoreProduct(product({ bid: 100, ask: 100.5 }))} settings={DEFAULT_SETTINGS} />)
  expect(screen.getByText(/doesn't cover tax/)).toBeInTheDocument()
})

test('logs the planned order to the journal', () => {
  const onLog = vi.fn()
  render(<FlipCalculator row={row} settings={DEFAULT_SETTINGS} onLog={onLog} />)
  fireEvent.click(screen.getByText('Log buy order to journal'))
  expect(onLog).toHaveBeenCalledWith({ qty: 100, buyPrice: 100.1 })
  expect(screen.getByText('Logged ✓')).toBeInTheDocument()
})

test('hides the log button when there is no journal to log to', () => {
  render(<FlipCalculator row={row} settings={DEFAULT_SETTINGS} />)
  expect(screen.queryByText(/Log buy order/)).not.toBeInTheDocument()
})
