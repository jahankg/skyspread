import { renderHook, waitFor } from '@testing-library/react'
import { useHistory } from './useHistory'

afterEach(() => vi.unstubAllGlobals())

const sample = [
  { timestamp: '2026-08-17T19:00:00', buy: 12, sell: 10, maxBuy: 12, minBuy: 12, maxSell: 10, minSell: 10 },
]

test('does nothing without an item', () => {
  const f = vi.fn()
  vi.stubGlobal('fetch', f)
  const { result } = renderHook(() => useHistory(null, 'day'))
  expect(result.current.points).toEqual([])
  expect(f).not.toHaveBeenCalled()
})

test('loads points for the item', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(sample)))
  const { result } = renderHook(() => useHistory('A', 'day'))
  await waitFor(() => expect(result.current.points).toHaveLength(1))
  expect(result.current.loading).toBe(false)
  expect(result.current.source).toBe('coflnet')
})

test('refetches when the range changes', async () => {
  const f = vi.fn().mockImplementation(async () => Response.json(sample))
  vi.stubGlobal('fetch', f)
  const { rerender } = renderHook(({ r }) => useHistory('A', r), { initialProps: { r: 'day' as 'day' | 'week' } })
  rerender({ r: 'week' })
  await waitFor(() => expect(f).toHaveBeenCalledWith('/api/history/A/week', expect.anything()))
})

test('surfaces errors', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 502 })))
  const { result } = renderHook(() => useHistory('A', 'hour'))
  await waitFor(() => expect(result.current.error).toMatch('502'))
})
