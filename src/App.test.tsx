import { fireEvent, render, screen } from '@testing-library/react'
import App from './App'
import { BAZAAR_URL } from './lib/bazaar'
import { rawProduct } from './test/fixtures'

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

test('loads the bazaar and lets you switch items', async () => {
  const products = {
    ENCHANTED_DIAMOND: rawProduct(),
    ENCHANTED_GOLD: rawProduct({ product_id: 'ENCHANTED_GOLD' }),
  }
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url === BAZAAR_URL) return Response.json({ success: true, lastUpdated: Date.now(), products })
      if (url.startsWith('/api/history')) return Response.json([])
      return Response.json({ items: [] })
    }),
  )

  render(<App />)
  expect(await screen.findByRole('heading', { name: 'Enchanted Diamond' })).toBeInTheDocument()

  fireEvent.click(screen.getAllByText('Enchanted Gold')[0])
  expect(await screen.findByRole('heading', { name: 'Enchanted Gold' })).toBeInTheDocument()
})

test('logging from the calculator shows up in the journal', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url === BAZAAR_URL)
        return Response.json({
          success: true,
          lastUpdated: Date.now(),
          products: { ENCHANTED_DIAMOND: rawProduct() },
        })
      if (url.startsWith('/api/history')) return Response.json([])
      return Response.json({ items: [] })
    }),
  )
  render(<App />)
  fireEvent.click(await screen.findByText('Log buy order to journal'))
  fireEvent.click(screen.getByRole('button', { name: 'Journal' }))
  expect(screen.getByText('buying')).toBeInTheDocument()
  expect(screen.getByText('Enchanted Diamond')).toBeInTheDocument()
})
