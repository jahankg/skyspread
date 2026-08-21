import { render, screen } from '@testing-library/react'
import { Header } from './Header'

test('shows connecting before the first snapshot', () => {
  render(<Header updatedAt={null} error={null} />)
  expect(screen.getByText('Connecting…')).toBeInTheDocument()
})

test('shows how old the data is', () => {
  render(<Header updatedAt={Date.now() - 30_000} error={null} />)
  expect(screen.getByText(/30s ago/)).toBeInTheDocument()
})

test('shows an error state', () => {
  render(<Header updatedAt={Date.now()} error="boom" />)
  expect(screen.getByText('Connection issue')).toBeInTheDocument()
})

test('counts down to the next bazaar update', () => {
  render(<Header updatedAt={Date.now() - 2000} nextAt={Date.now() + 12_400} error={null} />)
  expect(screen.getByText(/next 13s/)).toBeInTheDocument()
})
