import {
  lgamma,
  linearFit,
  mean,
  median,
  mulberry32,
  normal,
  normalCdf,
  poisson,
  poissonCdf,
  quantile,
  ranks,
  robustStd,
  spearman,
  std,
  variance,
} from './stats'

describe('mulberry32', () => {
  it('is deterministic for a seed and stays in [0, 1)', () => {
    const a = mulberry32(42)
    const b = mulberry32(42)
    const xs = Array.from({ length: 1000 }, () => a())
    expect(xs).toEqual(Array.from({ length: 1000 }, () => b()))
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(0)
    expect(Math.max(...xs)).toBeLessThan(1)
    expect(mean(xs)).toBeCloseTo(0.5, 1)
  })
})

describe('samplers', () => {
  const rng = mulberry32(7)

  it('normal has mean 0 and sd 1', () => {
    const xs = Array.from({ length: 20000 }, () => normal(rng))
    expect(mean(xs)).toBeCloseTo(0, 1)
    expect(std(xs)).toBeCloseTo(1, 1)
  })

  it.each([0.5, 4, 25, 200])('poisson(%d) has mean and variance equal to the rate', (mu) => {
    const xs = Array.from({ length: 20000 }, () => poisson(rng, mu))
    expect(mean(xs) / mu).toBeCloseTo(1, 1)
    expect(variance(xs) / mu).toBeCloseTo(1, 0)
    expect(xs.every((x) => Number.isInteger(x) && x >= 0)).toBe(true)
  })

  it('poisson with no rate is 0', () => {
    expect(poisson(rng, 0)).toBe(0)
  })
})

describe('descriptive stats', () => {
  it('mean / variance / std', () => {
    expect(mean([1, 2, 3, 4])).toBe(2.5)
    expect(variance([1, 2, 3, 4])).toBeCloseTo(1.6667, 4)
    expect(std([2, 2, 2])).toBe(0)
    expect(variance([1])).toBeNaN()
  })

  it('quantile interpolates', () => {
    expect(quantile([0, 10], 0.25)).toBe(2.5)
    expect(quantile([1, 2, 3], 0)).toBe(1)
    expect(quantile([1, 2, 3], 1)).toBe(3)
    expect(quantile([], 0.5)).toBeNaN()
  })

  it('median does not mutate its input', () => {
    const xs = [3, 1, 2]
    expect(median(xs)).toBe(2)
    expect(xs).toEqual([3, 1, 2])
  })

  it('robustStd ignores a huge outlier that wrecks std', () => {
    const rng = mulberry32(1)
    const xs = Array.from({ length: 500 }, () => normal(rng))
    const spiked = [...xs, 1000]
    expect(robustStd(spiked)).toBeCloseTo(1, 0)
    expect(std(spiked)).toBeGreaterThan(10)
  })
})

describe('normalCdf', () => {
  it.each([
    [0, 0.5],
    [1.96, 0.975],
    [-1.96, 0.025],
    [3, 0.99865],
  ])('Φ(%d) ≈ %d', (x, p) => {
    expect(normalCdf(x)).toBeCloseTo(p, 4)
  })
})

describe('lgamma', () => {
  it('matches log factorials', () => {
    expect(lgamma(1)).toBeCloseTo(0, 10)
    expect(lgamma(5)).toBeCloseTo(Math.log(24), 10)
    expect(lgamma(0.5)).toBeCloseTo(Math.log(Math.sqrt(Math.PI)), 10)
  })
})

describe('poissonCdf', () => {
  it('matches hand-computed values', () => {
    // P(X <= 0) = e^-2, P(X <= 1) = 3e^-2
    expect(poissonCdf(0, 2)).toBeCloseTo(Math.exp(-2), 10)
    expect(poissonCdf(1, 2)).toBeCloseTo(3 * Math.exp(-2), 10)
  })

  it('handles the edges', () => {
    expect(poissonCdf(-1, 5)).toBe(0)
    expect(poissonCdf(3, 0)).toBe(1)
  })

  it('agrees across the exact/normal switch', () => {
    expect(poissonCdf(1000, 999)).toBeCloseTo(poissonCdf(1000, 1001), 1)
    expect(poissonCdf(5000, 5000)).toBeCloseTo(0.5, 1)
  })
})

describe('linearFit', () => {
  it('recovers a line', () => {
    const { a, b, residuals } = linearFit([0, 1, 2, 3], [1, 3, 5, 7])
    expect(a).toBeCloseTo(1)
    expect(b).toBeCloseTo(2)
    expect(residuals.every((r) => Math.abs(r) < 1e-12)).toBe(true)
  })
})

describe('ranks', () => {
  it('ranks from 1 and averages ties', () => {
    expect(ranks([10, 30, 20, 20])).toEqual([1, 4, 2.5, 2.5])
  })
})

describe('spearman', () => {
  it('is 1 for any increasing relationship, -1 for decreasing', () => {
    const x = [1, 2, 3, 4, 5]
    expect(
      spearman(
        x,
        x.map((v) => v ** 3),
      ),
    ).toBeCloseTo(1)
    expect(
      spearman(
        x,
        x.map((v) => -Math.exp(v)),
      ),
    ).toBeCloseTo(-1)
  })

  it('is near 0 for unrelated data', () => {
    const rng = mulberry32(3)
    const x = Array.from({ length: 2000 }, () => rng())
    const y = Array.from({ length: 2000 }, () => rng())
    expect(Math.abs(spearman(x, y))).toBeLessThan(0.05)
  })

  it('is 0 when one side is constant', () => {
    expect(spearman([1, 2, 3], [5, 5, 5])).toBe(0)
  })
})
