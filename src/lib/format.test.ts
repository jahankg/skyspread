import { ago, compact, countdown, duration, parseCoins, pct, price } from './format'

describe('compact', () => {
  it.each([
    [999, '999'],
    [1500, '1.5k'],
    [1_234_567, '1.23M'],
    [2_000_000_000, '2B'],
    [-45_000, '-45k'],
    [12.34, '12.3'],
  ])('%d -> %s', (n, out) => {
    expect(compact(n)).toBe(out)
  })

  it('handles non-finite values', () => {
    expect(compact(Infinity)).toBe('—')
  })
})

describe('price', () => {
  it('always shows one decimal with separators', () => {
    expect(price(1279)).toBe('1,279.0')
    expect(price(1418.75)).toBe('1,418.8')
  })
})

describe('pct', () => {
  it('formats fractions', () => {
    expect(pct(0.0523)).toBe('5.23%')
    expect(pct(-0.1, 1)).toBe('-10.0%')
    expect(pct(NaN)).toBe('—')
  })
})

describe('duration', () => {
  it.each([
    [0.001, '1m'],
    [0.25, '15m'],
    [3.46, '3.5h'],
    [72, '3d'],
    [Infinity, 'never'],
  ])('%d h -> %s', (h, out) => {
    expect(duration(h)).toBe(out)
  })
})

describe('ago', () => {
  const now = 1_000_000
  it.each([
    [now - 1000, 'just now'],
    [now - 15_000, '15s ago'],
    [now - 185_000, '3m ago'],
    [now + 5000, 'just now'],
  ])('%d -> %s', (ts, out) => {
    expect(ago(ts, now)).toBe(out)
  })
})

describe('parseCoins', () => {
  it.each([
    ['10m', 10_000_000],
    ['2.5B', 2_500_000_000],
    ['750k', 750_000],
    ['1,000,000', 1_000_000],
    [' 42 ', 42],
  ])('%s -> %d', (s, n) => {
    expect(parseCoins(s)).toBe(n)
  })

  it.each(['', 'abc', '10x', '-5m', '1.2.3'])('rejects %j', (s) => {
    expect(parseCoins(s)).toBeNull()
  })
})

describe('countdown', () => {
  it.each([
    [(2 * 86_400 + 4 * 3600 + 59) * 1000, '2d 4h'],
    [(14 * 3600 + 20 * 60) * 1000, '14h 20m'],
    [(5 * 60 + 10) * 1000, '5m 10s'],
    [-5000, '0m 0s'],
  ])('%d ms -> %s', (ms, out) => {
    expect(countdown(ms)).toBe(out)
  })
})
