import { fillCurve, fillProbability, hoursToFill, queueAhead } from './fills'
import { level } from '../../test/fixtures'

describe('fillProbability', () => {
  it('is P(N >= units) for a Poisson flow', () => {
    // one unit at rate 1/h within 1h: 1 - e^-1
    expect(fillProbability(1, 1, 1)).toBeCloseTo(1 - Math.exp(-1), 8)
  })

  it('goes up with time and down with size', () => {
    expect(fillProbability(100, 100, 2)).toBeGreaterThan(fillProbability(100, 100, 1))
    expect(fillProbability(200, 100, 1)).toBeLessThan(fillProbability(100, 100, 1))
  })

  it('accounts for the queue ahead of you', () => {
    expect(fillProbability(10, 100, 0.2, 50)).toBeLessThan(fillProbability(10, 100, 0.2))
  })

  it('edge cases', () => {
    expect(fillProbability(0, 0, 0)).toBe(1)
    expect(fillProbability(5, 0, 10)).toBe(0)
    expect(fillProbability(5, 10, 0)).toBe(0)
  })
})

describe('hoursToFill', () => {
  it('median fill time is about units / rate for big orders', () => {
    expect(hoursToFill(1000, 100)).toBeCloseTo(10, 0)
  })

  it('a higher confidence takes longer', () => {
    expect(hoursToFill(100, 50, 0.9)).toBeGreaterThan(hoursToFill(100, 50, 0.5))
  })

  it('never fills with no flow', () => {
    expect(hoursToFill(5, 0)).toBe(Infinity)
    expect(hoursToFill(0, 0)).toBe(0)
  })

  it('round-trips with fillProbability', () => {
    const h = hoursToFill(64, 30, 0.8)
    expect(fillProbability(64, 30, h)).toBeCloseTo(0.8, 2)
  })
})

describe('queueAhead', () => {
  const bids = [level(101, 10), level(100, 20), level(99, 30)]
  const asks = [level(110, 5), level(111, 7)]

  it('counts better and equal prices on the bid side', () => {
    expect(queueAhead(bids, 101.1, 'bid')).toBe(0)
    expect(queueAhead(bids, 100, 'bid')).toBe(30)
  })

  it('works the other way round for asks', () => {
    expect(queueAhead(asks, 109.9, 'ask')).toBe(0)
    expect(queueAhead(asks, 111, 'ask')).toBe(12)
  })
})

describe('fillCurve', () => {
  it('starts at 0, ends near 1 and never decreases', () => {
    const c = fillCurve(10, 10, 5, 20)
    expect(c[0]).toEqual({ x: 0, y: 0 })
    expect(c.at(-1)!.y).toBeGreaterThan(0.99)
    expect(c.every((p, i) => i === 0 || p.y >= c[i - 1].y)).toBe(true)
  })
})
