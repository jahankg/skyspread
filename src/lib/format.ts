const UNITS: [number, string][] = [
  [1e12, 'T'],
  [1e9, 'B'],
  [1e6, 'M'],
  [1e3, 'k'],
]

/** 1234567 -> "1.23M". Small numbers are left alone (rounded to 1 decimal). */
export function compact(n: number, digits = 2): string {
  if (!Number.isFinite(n)) return '—'
  const abs = Math.abs(n)
  for (const [size, suffix] of UNITS) {
    if (abs >= size) return `${(n / size).toFixed(digits).replace(/\.?0+$/, '')}${suffix}`
  }
  return String(Math.round(n * 10) / 10)
}

const priceFmt = new Intl.NumberFormat('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })

/** Bazaar prices always have one decimal, so show them that way: 1,279.1 */
export function price(n: number): string {
  if (!Number.isFinite(n)) return '—'
  return priceFmt.format(n)
}

/** 0.0523 -> "5.23%" */
export function pct(n: number, digits = 2): string {
  if (!Number.isFinite(n)) return '—'
  return `${(n * 100).toFixed(digits)}%`
}

/** Hours to something readable: "12m", "3.5h", "2.1d". */
export function duration(hours: number): string {
  if (!Number.isFinite(hours)) return 'never'
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))}m`
  if (hours < 48) return `${+hours.toFixed(1)}h`
  return `${+(hours / 24).toFixed(1)}d`
}

/** "just now", "15s ago", "3m ago" for the last-updated badge. */
export function ago(ts: number, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - ts) / 1000))
  if (s < 5) return 'just now'
  if (s < 60) return `${s}s ago`
  return `${Math.floor(s / 60)}m ago`
}

const SUFFIX: Record<string, number> = { k: 1e3, m: 1e6, b: 1e9 }

/**
 * Parses what people actually type for coin amounts: "10m", "2.5b", "750k",
 * "1,000,000". Returns null for anything it can't make sense of.
 */
export function parseCoins(input: string): number | null {
  const m = input
    .trim()
    .toLowerCase()
    .replace(/,/g, '')
    .match(/^(\d+(?:\.\d+)?)\s*([kmb])?$/)
  if (!m) return null
  return Number(m[1]) * (m[2] ? SUFFIX[m[2]] : 1)
}

/** Time until something, two units max: "2d 4h", "14h 20m", "5m 10s". */
export function countdown(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  const d = Math.floor(s / 86_400)
  const h = Math.floor((s % 86_400) / 3600)
  const m = Math.floor((s % 3600) / 60)
  if (d) return `${d}d ${h}h`
  if (h) return `${h}h ${m}m`
  return `${m}m ${s % 60}s`
}
