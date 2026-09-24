import { renderHook } from '@testing-library/react'
import { restore, useBeatLog } from './useBeatLog'
import { BEAT_MEMORY_S } from '../lib/undercuts'
import { product } from '../test/fixtures'

const snap = (t: number, bid: number) => ({ updatedAt: t * 1000, products: [product({ id: 'A', bid, ask: 120 })] })

beforeEach(() => localStorage.clear())

test('counts a beat when the next snapshot has a higher bid', () => {
  const { result, rerender } = renderHook(({ s }) => useBeatLog(s), { initialProps: { s: snap(0, 100) } })
  expect(result.current).toEqual({})
  rerender({ s: snap(20, 100.1) })
  expect(result.current.A.bidBeats).toBe(1)
  expect(result.current.A.seconds).toBe(20)
})

test('ignores the same snapshot arriving twice', () => {
  const { result, rerender } = renderHook(({ s }) => useBeatLog(s), { initialProps: { s: snap(0, 100) } })
  rerender({ s: snap(0, 100) })
  expect(result.current).toEqual({})
})

test('saves the log and restores it faded by the time away', () => {
  const { rerender } = renderHook(({ s }) => useBeatLog(s), { initialProps: { s: snap(0, 100) } })
  rerender({ s: snap(20, 100.1) })
  const raw = localStorage.getItem('skyspread:beats:v1')
  expect(raw).not.toBeNull()
  const savedAt = JSON.parse(raw!).savedAt
  const back = restore(raw, savedAt + BEAT_MEMORY_S * 1000)
  expect(back.A.bidBeats).toBeCloseTo(Math.exp(-1))
})

test('restore survives garbage', () => {
  expect(restore('not json', 0)).toEqual({})
  expect(restore(null, 0)).toEqual({})
})
