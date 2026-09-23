/**
 * Small numerical toolkit for the quant models. Everything takes an explicit
 * RNG so simulations are reproducible with a seed.
 */

export type Rng = () => number

/** mulberry32: tiny, fast, good enough for Monte Carlo. Returns floats in [0, 1). */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Standard normal via Box-Muller. Burns two uniforms per call, which is fine at our sizes. */
export function normal(rng: Rng): number {
  const u = 1 - rng() // (0, 1], keeps log() finite
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng())
}

/**
 * Poisson sample. Knuth's method for small means, a rounded normal
 * approximation above 30 where Knuth gets slow and the approximation is tight.
 */
export function poisson(rng: Rng, mean: number): number {
  if (mean <= 0) return 0
  if (mean > 30) return Math.max(0, Math.round(mean + Math.sqrt(mean) * normal(rng)))
  const limit = Math.exp(-mean)
  let k = 0
  let p = rng()
  while (p > limit) {
    k++
    p *= rng()
  }
  return k
}

export function mean(xs: number[]): number {
  return xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : NaN
}

/** Sample variance (n - 1). */
export function variance(xs: number[]): number {
  if (xs.length < 2) return NaN
  const m = mean(xs)
  return xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1)
}

export function std(xs: number[]): number {
  return Math.sqrt(variance(xs))
}

/** Linear-interpolated quantile of an already sorted array, p in [0, 1]. */
export function quantile(sorted: number[], p: number): number {
  if (!sorted.length) return NaN
  const i = (sorted.length - 1) * Math.min(1, Math.max(0, p))
  const lo = Math.floor(i)
  const hi = Math.ceil(i)
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo)
}

export function median(xs: number[]): number {
  return quantile(
    [...xs].sort((a, b) => a - b),
    0.5,
  )
}

/**
 * Median absolute deviation, scaled by 1.4826 so it estimates the standard
 * deviation for normal data. One manipulated spike barely moves it, which is
 * the whole point on the bazaar.
 */
export function robustStd(xs: number[]): number {
  const m = median(xs)
  return 1.4826 * median(xs.map((x) => Math.abs(x - m)))
}

/** Abramowitz & Stegun 7.1.26, max error ~1.5e-7. */
export function normalCdf(x: number): number {
  const t = 1 / (1 + 0.3275911 * (Math.abs(x) / Math.SQRT2))
  const y =
    1 -
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
      t *
      Math.exp(-(x * x) / 2)
  return x >= 0 ? (1 + y) / 2 : (1 - y) / 2
}

/** ln Γ(x) via the Lanczos approximation (g = 7). */
export function lgamma(x: number): number {
  const c = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
    12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
  ]
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lgamma(1 - x)
  x -= 1
  let a = c[0]
  const t = x + 7.5
  for (let i = 1; i < 9; i++) a += c[i] / (x + i)
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a)
}

/**
 * P(X <= k) for X ~ Poisson(mu). Sums in log space so big means don't
 * underflow; past mu = 1000 it switches to the normal approximation with a
 * continuity correction.
 */
export function poissonCdf(k: number, mu: number): number {
  if (k < 0) return 0
  if (mu <= 0) return 1
  if (mu > 1000) return normalCdf((Math.floor(k) + 0.5 - mu) / Math.sqrt(mu))
  let sum = 0
  for (let i = 0; i <= Math.floor(k); i++) {
    sum += Math.exp(i * Math.log(mu) - mu - lgamma(i + 1))
    // past the mode the terms only shrink, stop once they stop mattering
    if (i > mu && sum > 1 - 1e-12) break
  }
  return Math.min(1, sum)
}

/** Ordinary least squares y = a + b x. */
export function linearFit(x: number[], y: number[]): { a: number; b: number; residuals: number[] } {
  const mx = mean(x)
  const my = mean(y)
  let sxy = 0
  let sxx = 0
  for (let i = 0; i < x.length; i++) {
    sxy += (x[i] - mx) * (y[i] - my)
    sxx += (x[i] - mx) ** 2
  }
  const b = sxx > 0 ? sxy / sxx : 0
  const a = my - b * mx
  return { a, b, residuals: y.map((yi, i) => yi - a - b * x[i]) }
}

/** Ranks from 1, ties sharing the average of the ranks they span. */
export function ranks(xs: number[]): number[] {
  const order = xs.map((_, i) => i).sort((a, b) => xs[a] - xs[b])
  const out = new Array<number>(xs.length)
  for (let i = 0; i < order.length;) {
    let j = i
    while (j + 1 < order.length && xs[order[j + 1]] === xs[order[i]]) j++
    for (let k = i; k <= j; k++) out[order[k]] = (i + j) / 2 + 1
    i = j + 1
  }
  return out
}

/**
 * Spearman rank correlation: Pearson on the ranks, so it measures whether y
 * tends to rise with x without caring about the shape. Bazaar data spans
 * orders of magnitude, which would let a few huge items dominate Pearson.
 */
export function spearman(x: number[], y: number[]): number {
  const rx = ranks(x)
  const ry = ranks(y)
  const mx = mean(rx)
  const my = mean(ry)
  let num = 0
  let dx = 0
  let dy = 0
  for (let i = 0; i < rx.length; i++) {
    num += (rx[i] - mx) * (ry[i] - my)
    dx += (rx[i] - mx) ** 2
    dy += (ry[i] - my) ** 2
  }
  return dx && dy ? num / Math.sqrt(dx * dy) : 0
}
