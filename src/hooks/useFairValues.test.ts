import { renderHook, waitFor } from '@testing-library/react'
import { useFairValues } from './useFairValues'
import { clearHistoryCache } from '../lib/historyCache'

afterEach(() => {
  vi.unstubAllGlobals()
  clearHistoryCache()
})

function day(mid: number) {
  const now = Date.now()
  return Array.from({ length: 24 }, (_, i) => ({
    timestamp: new Date(now - (i + 1.5) * 3_600_000).toISOString(),
    sell: mid - 1,
    buy: mid + 1,
  }))
}

test('loads a fair value per item', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => Response.json(day(url.includes('/A/') ? 100 : 200))),
  )
  const { result } = renderHook(() => useFairValues(['A', 'B']))
  await waitFor(() => expect(result.current.size).toBe(2))
  expect(result.current.get('A')).toBe(100)
  expect(result.current.get('B')).toBe(200)
})

test('skips items whose history fails', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('', { status: 502 })),
  )
  const { result } = renderHook(() => useFairValues(['A']))
  await new Promise((r) => setTimeout(r, 20))
  expect(result.current.size).toBe(0)
})
