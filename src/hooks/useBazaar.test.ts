import { renderHook, waitFor } from '@testing-library/react'
import { nextPollDelay, useBazaar } from './useBazaar'
import { BAZAAR_URL } from '../lib/bazaar'
import { rawProduct } from '../test/fixtures'

function mockFetch(bazaar: () => Response) {
  return vi.fn(async (url: string | URL | Request) => {
    if (String(url) === BAZAAR_URL) return bazaar()
    return Response.json({ items: [{ id: 'ENCHANTED_DIAMOND', name: 'Enchanted Diamond' }] })
  })
}

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

test('loads a snapshot', async () => {
  const body = { success: true, lastUpdated: 5, products: { ENCHANTED_DIAMOND: rawProduct() } }
  vi.stubGlobal(
    'fetch',
    mockFetch(() => Response.json(body)),
  )

  const { result } = renderHook(() => useBazaar(60_000))
  expect(result.current.loading).toBe(true)
  await waitFor(() => expect(result.current.data).not.toBeNull())
  expect(result.current.data!.products[0].name).toBe('Enchanted Diamond')
  expect(result.current.error).toBeNull()
})

test('reports errors without throwing', async () => {
  vi.stubGlobal(
    'fetch',
    mockFetch(() => new Response('', { status: 500 })),
  )

  const { result } = renderHook(() => useBazaar(60_000))
  await waitFor(() => expect(result.current.error).toMatch('500'))
  expect(result.current.data).toBeNull()
  expect(result.current.loading).toBe(false)
})

describe('nextPollDelay', () => {
  const t = 1_000_000

  it('aims just after the next snapshot', () => {
    // snapshot made 5s ago, next one in 15s, plus CDN lag
    expect(nextPollDelay(t - 5_000, t, false)).toBe(16_500)
  })

  it('retries quickly when it got the old snapshot back', () => {
    expect(nextPollDelay(t - 20_000, t, true)).toBe(2_000)
  })

  it('never waits less than a second or more than one snapshot interval', () => {
    expect(nextPollDelay(t - 60_000, t, false)).toBe(1_000)
    expect(nextPollDelay(t + 60_000, t, false)).toBe(20_000)
  })

  it('retries quickly before the first snapshot', () => {
    expect(nextPollDelay(null, t, false)).toBe(2_000)
  })
})
