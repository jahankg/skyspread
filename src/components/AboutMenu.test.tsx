import { fireEvent, render, screen } from '@testing-library/react'
import { AboutMenu } from './AboutMenu'

test('opens to show credits, including the TradingView link the chart license asks for', () => {
  render(<AboutMenu />)
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  fireEvent.click(screen.getByLabelText('About'))
  expect(screen.getByRole('link', { name: /TradingView/ })).toHaveAttribute('href', 'https://www.tradingview.com/')
})

test('closes on outside click', () => {
  render(<AboutMenu />)
  fireEvent.click(screen.getByLabelText('About'))
  fireEvent.mouseDown(document.body)
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})
