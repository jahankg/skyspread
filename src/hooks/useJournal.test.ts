import { act, renderHook } from '@testing-library/react'
import { JOURNAL_KEY, useJournal } from './useJournal'

afterEach(() => localStorage.clear())

const opts = { itemId: 'A', itemName: 'Apple', qty: 10, buyPrice: 100, tax: 0 }

test('runs a flip through its whole lifecycle', () => {
  const { result } = renderHook(() => useJournal())
  act(() => result.current.add(opts))
  const id = result.current.flips[0].id

  act(() => result.current.relist(id, 101))
  expect(result.current.flips[0].buyPrice).toBe(101)

  act(() => result.current.markBought(id, 120))
  expect(result.current.flips[0].phase).toBe('selling')

  act(() => result.current.close(id, 119))
  expect(result.current.flips[0]).toMatchObject({ phase: 'closed', sellPrice: 119 })
})

test('persists to localStorage', () => {
  const { result } = renderHook(() => useJournal())
  act(() => result.current.add(opts))
  expect(JSON.parse(localStorage.getItem(JOURNAL_KEY)!)).toHaveLength(1)
})

test('remove and import', () => {
  const { result } = renderHook(() => useJournal())
  act(() => result.current.add(opts))
  const f = result.current.flips[0]
  act(() => result.current.importFlips([{ ...f, id: 'other' }]))
  expect(result.current.flips).toHaveLength(2)
  act(() => result.current.remove(f.id))
  expect(result.current.flips.map((x) => x.id)).toEqual(['other'])
})
