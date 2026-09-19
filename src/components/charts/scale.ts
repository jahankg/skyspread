/** Linear map from a data domain to a pixel range. */
export function linear(d0: number, d1: number, r0: number, r1: number) {
  const span = d1 - d0 || 1
  return (v: number) => r0 + ((v - d0) / span) * (r1 - r0)
}

/**
 * About `count` round tick values covering [lo, hi], stepping by 1, 2 or 5
 * times a power of ten so the labels read nicely.
 */
export function niceTicks(lo: number, hi: number, count = 4): number[] {
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return []
  if (lo === hi) return [lo]
  const raw = (hi - lo) / count
  const pow = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 5, 10].map((m) => m * pow).find((s) => s >= raw)!
  const out: number[] = []
  for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-9; v += step) out.push(+v.toPrecision(12))
  return out
}

/** Index of the item in a sorted array whose x is closest to `x`. */
export function nearestIndex(xs: number[], x: number): number {
  let best = 0
  for (let i = 1; i < xs.length; i++) if (Math.abs(xs[i] - x) < Math.abs(xs[best] - x)) best = i
  return best
}

/**
 * Nudges label positions apart so none are closer than `gap` pixels, keeping
 * their order and staying within [lo, hi]. Lines that end near each other
 * (the screener with and without the pump guard, say) would otherwise print
 * their labels on top of one another.
 */
export function spreadLabels(ys: number[], gap: number, lo: number, hi: number): number[] {
  const order = ys.map((_, i) => i).sort((a, b) => ys[a] - ys[b])
  const out = [...ys]
  let prev = -Infinity
  for (const i of order) {
    out[i] = Math.max(out[i], prev + gap, lo)
    prev = out[i]
  }
  // if the stack ran off the bottom, push it back up from there
  let next = Infinity
  for (const i of [...order].reverse()) {
    out[i] = Math.min(out[i], next - gap, hi)
    next = out[i]
  }
  return out
}
