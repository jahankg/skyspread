import { act, renderHook } from '@testing-library/react'
import { useLocalStorage } from './useLocalStorage'

afterEach(() => localStorage.clear())

test('starts from the initial value', () => {
  const { result } = renderHook(() => useLocalStorage('k', 5))
  expect(result.current[0]).toBe(5)
})

test('persists updates', () => {
  const { result } = renderHook(() => useLocalStorage('k', [] as string[]))
  act(() => result.current[1](['A']))
  expect(JSON.parse(localStorage.getItem('k')!)).toEqual(['A'])

  const { result: again } = renderHook(() => useLocalStorage('k', [] as string[]))
  expect(again.current[0]).toEqual(['A'])
})

test('ignores garbage in storage', () => {
  localStorage.setItem('k', '{not json')
  const { result } = renderHook(() => useLocalStorage('k', 1))
  expect(result.current[0]).toBe(1)
})
