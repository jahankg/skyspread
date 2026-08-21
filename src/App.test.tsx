import { render, screen } from '@testing-library/react'
import App from './App'

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

test('renders the shell before data arrives', () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => new Promise(() => {})),
  )
  render(<App />)
  expect(screen.getByText('SkySpread')).toBeInTheDocument()
  expect(screen.getByText('Connecting…')).toBeInTheDocument()
})
