import { act, renderHook } from '@testing-library/react'
import { useAlerts } from './useAlerts'
import { openFlip } from '../lib/journal'
import { DEFAULT_SETTINGS } from '../lib/score'
import { product } from '../test/fixtures'

afterEach(() => {
  localStorage.clear()
  vi.unstubAllGlobals()
})

const flip = openFlip({ itemId: 'A', itemName: 'Apple', qty: 1, buyPrice: 99 }, 0, 'f')
const base = { flips: [flip], watchlist: [], settings: DEFAULT_SETTINGS }

test('toasts a new alert once', () => {
  const { result, rerender } = renderHook((props) => useAlerts(props), {
    initialProps: { ...base, products: [product({ id: 'A', bid: 100 })] },
  })
  expect(result.current.active).toHaveLength(1)
  expect(result.current.toasts).toHaveLength(1)

  // same situation on the next poll: no new toast
  act(() => result.current.dismiss(result.current.toasts[0].key))
  rerender({ ...base, products: [product({ id: 'A', bid: 100 })] })
  expect(result.current.toasts).toHaveLength(0)

  // someone outbids again at a higher price: new toast
  rerender({ ...base, products: [product({ id: 'A', bid: 101 })] })
  expect(result.current.toasts).toHaveLength(1)
})

test('nothing fires before data loads', () => {
  const { result } = renderHook(() => useAlerts({ ...base, products: [] }))
  expect(result.current.active).toEqual([])
})

test('desktop notifications stay off if permission is denied', async () => {
  vi.stubGlobal(
    'Notification',
    Object.assign(vi.fn(), { permission: 'default', requestPermission: vi.fn().mockResolvedValue('denied') }),
  )
  const { result } = renderHook(() => useAlerts({ ...base, products: [] }))
  await act(() => result.current.enableDesktop(true))
  expect(result.current.alertSettings.desktop).toBe(false)
})

test('sends a desktop notification when enabled', async () => {
  const N = Object.assign(vi.fn(), { permission: 'granted', requestPermission: vi.fn() })
  vi.stubGlobal('Notification', N)
  const { result, rerender } = renderHook((props) => useAlerts(props), {
    initialProps: { ...base, products: [] as ReturnType<typeof product>[] },
  })
  await act(() => result.current.enableDesktop(true))
  rerender({ ...base, products: [product({ id: 'A', bid: 100 })] })
  expect(N).toHaveBeenCalledWith('SkySpread', expect.objectContaining({ body: expect.stringContaining('Outbid') }))
})
