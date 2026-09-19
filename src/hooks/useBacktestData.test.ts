import { act, renderHook } from '@testing-library/react'
import { pickUniverse, useBacktestData } from './useBacktestData'
import { clearHistoryCache } from '../lib/historyCache'
import { product } from '../test/fixtures'

afterEach(() => {
  vi.unstubAllGlobals()
  clearHistoryCache()
})

describe('pickUniverse', () => {
  const items = [
    product({ id: 'THIN', instaBuysWeek: 10, instaSellsWeek: 10 }),
    product({ id: 'BUSY', instaBuysWeek: 1e6, instaSellsWeek: 1e6 }),
    product({ id: 'MID', instaBuysWeek: 1e4, instaSellsWeek: 1e4 }),
    product({ id: 'DEAD', bid: 0 }),
  ]

  it('takes the most traded items, skipping empty books', () => {
    expect(pickUniverse(items, 2).map((p) => p.id)).toEqual(['BUSY', 'MID'])
  })

  it('thin universe takes slower items by coin volume', () => {
    const thin = [
      ...items,
      product({ id: 'PRICEY', bid: 3_000_000, ask: 3_100_000, instaBuysWeek: 168 * 300, instaSellsWeek: 168 * 300 }),
      product({ id: 'CHEAP', bid: 10, ask: 11, instaBuysWeek: 168 * 400, instaSellsWeek: 168 * 400 }),
    ]
    // BUSY trades too much, THIN (10/week) too little to flip
    expect(pickUniverse(thin, 5, [], 'thin').map((p) => p.id)).toEqual(['PRICEY', 'MID', 'CHEAP'])
  })

  it('adds watchlist items on top', () => {
    expect(pickUniverse(items, 1, ['THIN']).map((p) => p.id)).toEqual(['BUSY', 'THIN'])
  })
})

test('loads history for every item and reports progress', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      url.includes('/BAD/')
        ? new Response('', { status: 502 })
        : url.endsWith('/month')
          ? Response.json([])
          : Response.json([{ timestamp: '2026-08-17T10:00:00', sell: 1, buy: 2 }]),
    ),
  )
  const { result } = renderHook(() => useBacktestData())
  await act(() => result.current.load([product({ id: 'A' }), product({ id: 'BAD' })]))
  expect(result.current.series.map((s) => s.product.id)).toEqual(['A'])
  expect(result.current.progress).toEqual({ done: 2, total: 2, failed: 1 })
  expect(result.current.loading).toBe(false)
})
