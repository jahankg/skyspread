import { act, renderHook } from '@testing-library/react'
import { useFlash } from './useFlash'

afterEach(() => vi.useRealTimers())

test('flashes up or down on change, then clears', () => {
  vi.useFakeTimers()
  const { result, rerender } = renderHook(({ v }) => useFlash(v), { initialProps: { v: 100 } })
  expect(result.current).toBe('')

  rerender({ v: 101 })
  expect(result.current).toBe('flash-up')
  act(() => vi.advanceTimersByTime(1000))
  expect(result.current).toBe('')

  rerender({ v: 99 })
  expect(result.current).toBe('flash-down')
})

test('no flash when the value is unchanged', () => {
  const { result, rerender } = renderHook(({ v }) => useFlash(v), { initialProps: { v: 5 } })
  rerender({ v: 5 })
  expect(result.current).toBe('')
})
